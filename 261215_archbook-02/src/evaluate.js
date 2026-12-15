import { validateProject } from './project.js';

export const emptyModel = () => ({ schema: {}, elements: [] });
export const emptyObject = object => object.type === 'Model' ? emptyModel() : {};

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

export async function evaluate(project, load, cad, files) {
  const ordered = planProject(project);
  const contents = new Map(project.objects.filter(object => object.stack).map(object => [object.id, emptyObject(object)]));
  for (const { object, participants } of ordered) {
    if (object.enabled === false || !participants.size) continue;
    const module = await load(object.source);
    if (typeof module.run !== 'function') throw new Error('Missing run() in ' + object.source);
    const input = Object.fromEntries([...participants].map(([id]) => [id, contents.get(id)]));
    const result = await module.run({ input, config: structuredClone(object.config), cad, files });
    for (const [id, data] of Object.entries(result ?? {})) {
      if (participants.get(id)?.role !== 'write') throw new Error('Write role required for ' + id);
      contents.set(id, data);
    }
  }
  return contents;
}
