import { validateProject } from './project.js';
import { validateDataset } from './dataset.js';
import { validateView } from './view.js';
import { validateCanvas } from './canvas.js';

const EMPTY_MODEL = Object.freeze({ schema: Object.freeze({}), elements: Object.freeze([]) });
const EMPTY = Object.freeze({});
export const emptyObject = object => object.type === 'Model' ? EMPTY_MODEL : EMPTY;

export function planProject(project) {
  const byId = validateProject(project);
  const plan = new Map();
  for (const object of byId.values()) {
    if (object.type === 'Compute') plan.set(object.id, { object, participants: new Map(), before: new Set() });
  }
  for (const object of byId.values()) {
    let previous;
    for (const { computeId, role } of object.stack ?? []) {
      const stage = plan.get(computeId);
      stage.participants.set(object.id, { object, role, previous });
      if (previous) stage.before.add(previous);
      previous = computeId;
    }
  }
  const ordered = [];
  const seen = new Set();
  const visiting = new Set();
  function visit(id) {
    if (visiting.has(id)) throw new Error('Compute stack cycle at ' + plan.get(id).object.name);
    if (seen.has(id)) return;
    visiting.add(id);
    const stage = plan.get(id);
    for (const predecessor of stage.before) visit(predecessor);
    visiting.delete(id);
    seen.add(id);
    ordered.push(stage);
  }
  for (const id of plan.keys()) visit(id);
  return ordered;
}

function equalMap(left, right) {
  return left.size === right.size && [...left].every(([key, value]) => right.has(key) && right.get(key) === value);
}

function freezeData(value, seen = new WeakSet()) {
  if (!value || typeof value !== 'object' || seen.has(value)) return value;
  seen.add(value);
  for (const child of Object.values(value)) freezeData(child, seen);
  return Object.freeze(value);
}

function passThrough(values, participants, good) {
  const result = new Map(values);
  for (const [id, data] of good?.outputs ?? []) {
    if (participants.get(id)?.role === 'write') result.set(id, data);
  }
  return result;
}

export async function evaluateStages(project, { load, dependencies, cad, files, prior = new Map(), force = new Set() }) {
  const ordered = planProject(project);
  const stages = new Map();
  const contents = new Map(project.objects.filter(object => object.stack).map(object => [object.id, emptyObject(object)]));
  for (const { object, participants } of ordered) {
    const { id, config, source } = object;
    const key = JSON.stringify([source, config, [...participants].map(([id, part]) => [id, part.role])]);
    const inputs = new Map([...participants].map(([target, part]) =>
      [target, stages.get(part.previous)?.values.get(target) ?? emptyObject(part.object)]));
    const staleInput = new Set([...participants].filter(([target, part]) =>
      stages.get(part.previous)?.stale.has(target)).map(([id]) => id));
    const old = prior.get(id)?.good;
    let good = old;
    let state = 'current';
    let message = '';
    let values = inputs;
    let stale = staleInput;
    if (object.enabled === false) {
      state = 'disabled';
      good = undefined;
    } else if (!files.has(source)) {
      state = 'error';
      message = 'Missing source ' + source;
    } else if (!participants.size) {
      state = 'unattached';
      good = undefined;
    } else {
      const current = prior.get(id)?.state !== 'error' && old?.key === key && equalMap(old.inputs, inputs) &&
        [...old.files].every(([path, value]) => files.get(path) === value);
      if (staleInput.size) {
        state = 'blocked';
        message = 'A preceding stage is stale.';
      } else if (object.paused && !force.has(id)) {
        state = current ? 'paused' : 'stale';
        message = current ? '' : 'Paused with changed inputs.';
      } else if (!current || force.has(id)) {
        try {
          const module = await load(source);
          if (typeof module.run !== 'function') throw new Error('Missing run() in ' + source);
          const used = new Map([[source, files.get(source)]]);
          for (const path of dependencies?.(source) ?? []) used.set(path, files.get(path));
          const get = path => {
            const value = files.get(path);
            used.set(path, value);
            return typeof value === 'string' ? value : value?.slice();
          };
          const data = await module.run({
            input: Object.freeze(Object.fromEntries(inputs)),
            config: structuredClone(config), cad,
            targets: Object.freeze([...participants].filter(([, p]) => p.role === 'write').map(([target]) => target)),
            files: Object.freeze({ get, has: path => get(path) !== undefined }),
          });
          if (data != null && (typeof data !== 'object' || Array.isArray(data))) {
            throw new Error('Compute must return object contents keyed by target ID.');
          }
          const outputs = new Map();
          for (const [target, result] of Object.entries(data ?? {})) {
            if (participants.get(target)?.role !== 'write') throw new Error('Write role required for ' + target);
            if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('Invalid contents for ' + target);
            const type = participants.get(target).object.type;
            if (type === 'Model') validateDataset(result);
            if (type === 'View') validateView(result);
            if (type === 'Canvas') validateCanvas(result);
            outputs.set(target, freezeData(result));
          }
          good = { key, inputs, outputs, files: used };
          if (object.paused) state = 'paused';
        } catch (error) {
          state = 'error';
          message = error.message ?? String(error);
        }
      }
    }
    values = passThrough(inputs, participants, good);
    if (['error', 'stale', 'blocked'].includes(state)) {
      stale = new Set([...staleInput, ...[...participants].filter(([, p]) => p.role === 'write').map(([target]) => target)]);
    }
    for (const [target, value] of values) contents.set(target, value);
    stages.set(id, { values, stale, state, message, good });
  }
  return { contents, stages, ordered };
}

export async function evaluate(project, load, cad, files) {
  return (await evaluateStages(project, { load, cad, files })).contents;
}
