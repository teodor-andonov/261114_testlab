import { addObject, blankProject, manifestPath, objectTypes, parseProject, removeObject, sourcePath, stackId } from './project.js';
import { download, equalFiles, openExample, packProject, readFolder, readSource, unpackProject,
  withManifest, writeFolder, writeOutput } from './files.js';
import { browserModules } from './modules.js';
import { getRhino } from './cad.js';
import { createCad } from './cad-core.js';
import { evaluateStages, loadComputes } from './evaluate.js';
import { applyStacks, bindObject, createCompute, editConfig, reconcileProject, removeParticipation, reorderParticipation } from './relationships.js';
import { byId, button, field, node, select } from './dom.js';
import { createViewport } from './viewport.js';
import { propertyLabel, propertyType, referenceState } from './dataset.js';
import { renderControls } from './controls.js';
import { composeCanvas } from './canvas.js';
import { encodeRhino } from './rhino-export.js';

const ui = Object.fromEntries(['project-name','browse','details','editor','elements','status','palette','query','actions',
  'commands','project-file','source-files','viewport','canvas','display-name'].map(id => [id, byId(id)]));
const template = `export const controls = [
  { type: 'object', key: 'model', label: 'Target model', objectType: 'Model', intent: 'write', required: true },
  { type: 'number', key: 'width', label: 'Width', min: 0.01, default: 4 },
];

export function run({ config, cad }) {
  const id = config.model;
  if (!id) return {};
  const width = Number(config.width ?? 4);
  return { [id]: {
    schema: { shape: 'geometry', width: 'number' },
    elements: [{ id: 'solid', values: { shape: [cad.box([0, 0, 0], [width, 2, 1])], width } }],
  } };
}
`;

let project = blankProject();
let files = new Map();
let contents = new Map();
let projectRoot, selected, path, preview, activeView, activeCanvas, canvasItem;
let baseline = new Map();
let observer;
let saving = false;
const drafts = new Map();
let authoredRevision = 0;
let evaluatedRevision = -1;
let statusRevision = 0;
let lifetime, activeRun, activeResolver;
let interfaces = new Map();
let rememberedSelection = [];
let stages = new Map();
let order = [];
const expanded = new Set();
const forced = new Set();
const selection = new Set();
const hidden = new Set();
let isolated;
let sortKey = '';
let sortDirection = 1;
let filter = '';
let perspective = 'Project';
let dirty = false;
let trusted = true;
let revision = 0;
let frameOnResult = true;
let viewport;
try { viewport = createViewport(ui.viewport, (hit, extend) => pick(hit.objectId, hit.elementId, extend)); }
catch { ui.viewport.textContent = 'WebGL is unavailable. Project files and evaluated data are still accessible.'; }

const objectFor = id => project.objects.find(object => object.id === id);
const status = text => { statusRevision++; ui.status.textContent = text; };
const report = error => status(error.message);
const unsaved = () => dirty || drafts.size > 0;
window.addEventListener('beforeunload', event => { if (unsaved()) event.preventDefault(); });

function title() { ui['project-name'].textContent = project.name + (unsaved() ? ' •' : ''); }
function changed() {
  authoredRevision++;
  dirty = true;
  render();
  schedule();
}

let requested = 0;
function schedule(id) {
  if (id) forced.add(id);
  const ticket = ++revision;
  const atRequest = statusRevision;
  window.clearTimeout(requested);
  if (trusted) requested = window.setTimeout(() => run(ticket, atRequest), 100);
}

async function run(ticket = ++revision, atRequest = statusRevision) {
  if (activeRun) {
    await activeRun;
    if (ticket !== revision) return;
  }
  if (ticket !== revision) return;
  if (!trusted) {
    if (!window.confirm('Run JavaScript from this project? Only run source you trust.')) return;
    trusted = true;
  }
  activeRun = evaluateTicket(ticket, atRequest);
  try { await activeRun; }
  finally { activeRun = undefined; }
}

async function evaluateTicket(ticket, atRequest) {
  const authored = structuredClone(project);
  const source = withManifest(authored, files);
  const resolver = browserModules(source);
  const force = new Set(forced);
  try {
    const definitions = await loadComputes(authored, filename => resolver.load(filename));
    if (ticket !== revision) return;
    lifetime ??= createCad(await getRhino());
    const result = await evaluateStages(authored, {
      prior: stages, force, files: source, cad: lifetime.api, definitions,
      dependencies: path => resolver.dependencies(path),
    });
    if (ticket !== revision) return;
    applyStacks(project, result.relationships);
    for (const id of force) forced.delete(id);
    ({ contents, stages, ordered: order } = result);
    evaluatedRevision = ticket;
    interfaces = definitions.modules;
    activeResolver?.dispose();
    activeResolver = resolver;
    const errors = [...stages.values()].filter(stage => ['error', 'stale', 'blocked', 'incomplete'].includes(stage.state));
    if (errors.length) status(errors.length + ' stale, blocked or failed stages. ' + errors[0].message);
    else if (atRequest === statusRevision) status('Evaluated');
    render();
    if (frameOnResult) {
      frameOnResult = !viewport?.frame();
    }
  } catch (error) {
    if (ticket === revision) status('Evaluation failed. Showing prior results. ' + error.message);
  } finally {
    if (activeResolver !== resolver) resolver.dispose();
    lifetime?.prune([contents, stages]);
  }
}

function replace(nextFiles, root, allowRun) {
  const next = nextFiles.size ? parseProject(nextFiles) : blankProject();
  ++revision;
  authoredRevision++;
  project = next;
  files = nextFiles;
  bindFolder(root, nextFiles);
  selected = path = preview = isolated = activeView = activeCanvas = canvasItem = undefined;
  selection.clear();
  hidden.clear();
  filter = sortKey = '';
  contents = new Map();
  stages = new Map();
  order = [];
  interfaces = new Map();
  activeResolver?.dispose();
  activeResolver = undefined;
  rememberedSelection = [];
  drafts.clear();
  expanded.clear();
  forced.clear();
  if (!activeRun) lifetime?.prune([]);
  dirty = false;
  trusted = allowRun;
  frameOnResult = true;
  perspective = 'Project';
  status(allowRun ? 'Project ready' : 'Project opened. Use Run project to evaluate its source.');
  render();
  if (trusted && project.objects.length) schedule();
}

function mayReplace() {
  if (saving) { status('A folder save is in progress.'); return false; }
  return !unsaved() || window.confirm('Discard unsaved project changes?');
}

function bindFolder(root, disk) {
  observer?.disconnect();
  observer = undefined;
  projectRoot = root;
  baseline = new Map(disk);
  if (root && window.FileSystemObserver) {
    const next = new FileSystemObserver(records => {
      if (root === projectRoot && !saving && records.some(record => record.relativePathComponents[0] === 'src')) {
        void checkFolder();
      }
    });
    observer = next;
    void next.observe(root, { recursive: true }).catch(() => {});
  }
}

async function checkFolder() {
  if (!projectRoot || saving) return;
  const root = projectRoot;
  const previous = baseline;
  try {
    const latest = await readFolder(root, true);
    if (root === projectRoot && previous === baseline && !equalFiles(latest, previous)) {
      status('Folder source changed. Reload project folder to review the disk version.');
    }
  } catch (error) { if (root === projectRoot) report(error); }
}

window.addEventListener('focus', () => { void checkFolder(); });

async function reloadFolder() {
  if (!projectRoot || saving) return;
  const root = projectRoot;
  const latest = await readFolder(root);
  if (root !== projectRoot) return;
  if (equalFiles(latest, baseline)) return status('Folder source matches the last opened or saved version.');
  if (unsaved() && !confirm('Reload disk source and discard unsaved changes?')) return;
  const candidate = parseProject(latest);
  if (!trusted || !confirm('Run the updated project source from this folder?')) {
    return status('Folder reload deferred. Run trusted source to check updated compute relationships.');
  }
  await validateSource(candidate, latest);
  project = candidate;
  files = latest;
  drafts.clear();
  bindFolder(root, latest);
  dirty = false;
  authoredRevision++;
  render();
  schedule();
}

function pick(id, element, extend = false) {
  if (id !== selected) {
    filter = sortKey = '';
    sortDirection = 1;
  }
  if (id !== selected || !extend || !element) selection.clear();
  selected = id;
  if (objectFor(id)?.type === 'View') {
    activeView = id;
    activeCanvas = undefined;
  }
  if (objectFor(id)?.type === 'Canvas') {
    activeCanvas = id;
    canvasItem = undefined;
  }
  if (objectFor(id)?.type === 'Model') activeCanvas = undefined;
  if (element !== undefined) {
    if (selection.has(element)) selection.delete(element);
    else selection.add(element);
  }
  if (objectFor(id)?.type === 'Model') {
    rememberedSelection = [...selection].map(elementId => ({ objectId: id, elementId }));
  }
  render();
}

function explorer() {
  ui.browse.replaceChildren(select(['Project', ...objectTypes, 'Files'].map(name => [name, name]), perspective, value => {
    perspective = value;
    explorer();
  }));
  if (perspective === 'Files') {
    for (const name of [...withManifest(project, files).keys()].sort()) {
      const item = button(name, () => { path = name; explorer(); editor(); });
      item.setAttribute('aria-pressed', String(name === path));
      ui.browse.append(item);
    }
  } else {
    for (const object of project.objects.filter(object => perspective === 'Project' || perspective === object.type)) {
      const item = button(object.name, () => pick(object.id));
      item.title = object.type;
      item.setAttribute('aria-pressed', String(selected === object.id));
      ui.browse.append(item);
    }
  }
}

function configPanel(object) {
  const config = node('textarea', undefined, { value: JSON.stringify(object.config, null, 2), rows: 4 });
  config.setAttribute('aria-label', 'Authored configuration');
  const enabled = node('input', undefined, { type: 'checkbox', checked: object.enabled !== false });
  const paused = node('input', undefined, { type: 'checkbox', checked: !!object.paused });
  const editSource = button(object.source, () => { path = object.source; editor(); });
  const stage = stages.get(object.id);
  const commit = value => {
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('Enter a JSON object.');
    try {
      project = editConfig(project, interfaces, files, object.id, value);
      changed();
    } catch (error) { report(error); }
  };
  const workingSelection = () => rememberedSelection.filter(ref =>
    contents.get(ref.objectId)?.elements?.some(element => element.id === ref.elementId));
  const action = async execute => {
    try {
      if (typeof execute !== 'function') throw new Error('Action is missing from the compute source.');
      const start = revision;
      const current = stage?.good?.inputs;
      const context = {
        config: structuredClone(order.find(entry => entry.object.id === object.id)?.config ?? object.config), selection: workingSelection(),
        input: Object.freeze(Object.fromEntries(current ?? [])),
      };
      const value = await execute(context);
      if (start !== revision || objectFor(object.id) !== object) throw new Error('Project changed before the action finished.');
      commit(value);
    } catch (error) { report(error); }
  };
  let controls;
  try {
    controls = renderControls(interfaces.get(object.id), object, {
      objects: project.objects, files, commit, action, stage: stage?.state, selection: workingSelection,
    });
  } catch (error) { controls = [node('p', 'Invalid compute controls · ' + error.message)]; }
  const raw = node('details', undefined, { open: !controls.length || expanded.has(object.id + '/configuration') });
  raw.ontoggle = () => raw.open ? expanded.add(object.id + '/configuration') : expanded.delete(object.id + '/configuration');
  raw.append(node('summary', 'Configuration JSON'), field('Authored configuration', config),
    button('Apply configuration', () => {
      try { commit(JSON.parse(config.value)); }
      catch (error) { report(error); }
    }));
  return [node('p', stage ? stage.state + (stage.message ? ' · ' + stage.message : '') : 'Pending evaluation'),
    editSource, field('Enabled', enabled, input => { object.enabled = input.checked; changed(); }),
    field('Paused', paused, input => { object.paused = input.checked; changed(); }),
    button('Recompute', () => { if (trusted) schedule(object.id); else run(); }),
    ...controls, raw];
}

function inspector() {
  const object = objectFor(selected);
  ui.details.replaceChildren();
  if (!object) return ui.details.append(node('p', 'Select an object in Explorer.'));
  ui.details.append(node('p', object.name + ' · ' + object.type), node('p'));
  ui.details.lastChild.append(node('code', object.id));
  if (object.type === 'Compute') {
    ui.details.append(...configPanel(object));
    for (const target of project.objects.filter(item => item.stack?.some(entry => stackId(entry) === object.id))) {
      const role = stages.get(object.id)?.roles.get(target.id) ?? 'pending';
      ui.details.append(button(target.name + ' · ' + role, () => pick(target.id)));
    }
    return;
  }
  const data = visibleContents(object.id);
  if (object.type === 'View' && data?.models) {
    ui.details.append(node('p', data.projection + ' · ' + (data.style ?? 'shaded') + ' · ' +
      (data.scale ?? 25) + ' model units high'));
    for (const model of data.models) {
      const target = objectFor(model);
      ui.details.append(target?.type === 'Model' ? button(target.name, () => pick(model)) : node('p', 'Missing Model · ' + model));
    }
  }
  if (object.type === 'Canvas' && data?.items) {
    const composition = getComposition(object.id);
    ui.details.append(node('p', data.width + ' × ' + data.height + ' · ' + data.items.length + ' items'));
    for (const issue of composition.issues) ui.details.append(node('p', issue));
    for (const item of data.items) {
      const control = button(item.id + ' · ' + item.type, () => {
        canvasItem = item.id;
        render();
      });
      control.setAttribute('aria-pressed', String(item.id === canvasItem));
      ui.details.append(control);
    }
    const item = data.items.find(item => item.id === canvasItem);
    if (item) {
      ui.details.append(node('p', 'Position ' + item.x + ', ' + item.y +
        (item.width ? ' · ' + item.width + ' × ' + item.height : '')));
      const target = objectFor(item.ref);
      if (target) ui.details.append(button('Open ' + target.name, () => pick(target.id)));
    }
  }
  if (data?.elements) ui.details.append(node('p', data.elements.length + ' elements · ' + selection.size + ' selected'));
  const objects = new Map(project.objects.map(item => [item.id, item]));
  for (const element of data?.elements?.filter(item => selection.has(item.id)) ?? []) {
    const section = node('details', undefined, { open: selection.size <= 3 });
    section.append(node('summary', element.id));
    for (const [key, value] of Object.entries(element.values)) {
      const definition = data.schema[key];
      const type = propertyType(definition);
      const label = propertyLabel(key, definition);
      if (type === 'object' || type === 'element') {
        const problem = referenceState(value, objects, contents);
        section.append(node('p', label + ' · ' + (problem || '')),
          ...(problem ? [] : [button(objects.get(value.objectId).name + (value.elementId ? ' / ' + value.elementId : ''),
            () => pick(value.objectId, value.elementId))]));
      } else section.append(node('p', label + ' · ' + cell(definition, value)));
    }
    ui.details.append(section);
  }
  ui.details.append(node('h3', 'Compute stack'));
  for (const [index, entryId] of object.stack.entries()) {
    const computeId = stackId(entryId);
    const role = stages.get(computeId)?.roles.get(object.id) ?? 'pending';
    const compute = objectFor(computeId);
    const key = object.id + '/' + computeId;
    const entry = node('details', undefined, { open: expanded.has(key) });
    entry.ontoggle = () => entry.open ? expanded.add(key) : expanded.delete(key);
    const isPreview = preview?.objectId === object.id && preview.computeId === computeId;
    const controls = node('div');
    controls.className = 'stack-actions';
    controls.append(button('Up', () => move(object, index, -1)), button('Down', () => move(object, index, 1)),
      button(isPreview ? 'Hide preview' : 'Preview stage', () => {
        preview = isPreview ? undefined : { objectId: object.id, computeId };
        render();
      }),
      button('Remove', () => {
        detach(object.id, computeId);
        if (isPreview) preview = undefined;
      }),
      button('Open compute', () => pick(computeId)));
    controls.children[0].disabled = index === 0;
    controls.children[1].disabled = index === object.stack.length - 1;
    entry.append(node('summary', compute.name + ' · ' + role + ' · ' + (stages.get(computeId)?.state ?? 'pending')),
      controls, ...configPanel(compute));
    ui.details.append(entry);
  }
}

function move(object, index, offset) {
  try {
    project = reorderParticipation(project, interfaces, files, object.id, index, offset);
    changed();
  } catch (error) { report(error); }
}

function detach(objectId, computeId) {
  try {
    project = removeParticipation(project, interfaces, files, computeId, objectId);
    changed();
  } catch (error) { report(error); }
}

function visibleContents(id) {
  return preview && preview.objectId === id ?
    stages.get(preview.computeId)?.values.get(id) ?? contents.get(id) : contents.get(id);
}

function cell(definition, value) {
  const type = propertyType(definition);
  if (value === undefined) return '—';
  if (type === 'geometry') return value.length + (value.length === 1 ? ' body' : ' bodies');
  if (type === 'object' || type === 'element') return value.objectId + (value.elementId ? '/' + value.elementId : '');
  return typeof value === 'string' ? value : JSON.stringify(value) ?? '—';
}

function table() {
  const data = visibleContents(selected);
  ui.elements.replaceChildren();
  if (!data?.elements?.length) return ui.elements.append(node('p', 'No evaluated elements.'));
  const grid = node('table');
  const search = node('input', undefined, { type: 'search', value: filter, placeholder: 'Filter elements' });
  search.setAttribute('aria-label', 'Filter elements');
  const columns = Object.keys(data.schema);
  const labels = grid.createTHead().insertRow();
  const body = grid.createTBody();
  function rows() {
    body.replaceChildren();
    const query = filter.toLowerCase();
    const items = data.elements.filter(element => !query || [element.id,
      ...columns.map(key => cell(data.schema[key], element.values[key]))].some(value => value.toLowerCase().includes(query)));
    items.sort((a, b) => {
      const left = sortKey ? a.values[sortKey] : a.id;
      const right = sortKey ? b.values[sortKey] : b.id;
      return sortDirection * (typeof left === 'number' && typeof right === 'number' ?
        left - right : String(left ?? '').localeCompare(String(right ?? ''), undefined, { numeric: true }));
    });
    for (const element of items) {
      const row = body.insertRow();
      row.setAttribute('aria-selected', String(selection.has(element.id)));
      row.insertCell().append(button(element.id, event => pick(selected, element.id, event.shiftKey || event.ctrlKey || event.metaKey)));
      for (const key of columns) row.insertCell().textContent = cell(data.schema[key], element.values[key]);
    }
  }
  for (const key of ['', ...columns]) {
    const label = key ? propertyLabel(key, data.schema[key]) + ' · ' + propertyType(data.schema[key]) : 'Element';
    const head = node('th');
    head.append(button(label, () => {
      sortDirection = sortKey === key ? -sortDirection : 1;
      for (const column of labels.cells) column.removeAttribute('aria-sort');
      head.setAttribute('aria-sort', sortDirection === 1 ? 'ascending' : 'descending');
      sortKey = key;
      rows();
    }));
    if (sortKey === key) head.setAttribute('aria-sort', sortDirection === 1 ? 'ascending' : 'descending');
    labels.append(head);
  }
  search.oninput = () => { filter = search.value; rows(); };
  rows();
  ui.elements.append(search, grid);
}

function editor() {
  ui.editor.replaceChildren();
  if (!path) return ui.editor.append(node('p', 'Select a source file to open it.'));
  const filename = path;
  const value = drafts.get(filename) ?? withManifest(project, files).get(filename);
  ui.editor.append(node('code', path));
  if (typeof value !== 'string') return ui.editor.append(node('p', 'Binary reference'));
  const input = node('textarea', undefined, { value, spellcheck: false });
  input.setAttribute('aria-label', 'Source text');
  input.oninput = () => {
    if (input.value === withManifest(project, files).get(filename)) drafts.delete(filename);
    else drafts.set(filename, input.value);
    title();
  };
  ui.editor.append(input, button('Apply source', async () => {
    try {
      const updated = new Map(files).set(filename, input.value);
      if (filename === manifestPath) {
        const parsed = parseProject(updated);

        project = parsed;
      }
      files = updated;
      drafts.delete(filename);
      changed();
    } catch (error) { report(error); }
  }));
}

async function applyDrafts() {
  if (!drafts.size) return;
  const updated = new Map([...withManifest(project, files), ...drafts]);
  const parsed = parseProject(updated);

  files = updated;
  project = parsed;
  drafts.clear();
  changed();
}

async function validateSource(candidate, source) {
  if (!trusted && candidate.objects.some(object => object.type === 'Compute')) {
    throw new Error('Run the project before validating compute source.');
  }
  const start = revision;
  const resolver = browserModules(source);
  try {
    const { modules, errors } = await loadComputes(candidate, filename => resolver.load(filename));
    if (start !== revision) throw new Error('Project changed during source validation.');
    applyStacks(candidate, reconcileProject(candidate, modules, source, errors, stages));
  } finally { resolver.dispose(); }
}

function render() {
  const scroll = ui.elements.scrollTop;
  title(); explorer(); inspector(); table();
  ui.elements.scrollTop = scroll;
  if (!ui.editor.contains(document.activeElement)) editor();
  const canvas = objectFor(activeCanvas);
  const view = objectFor(activeView);
  const viewData = view && visibleContents(view.id);
  ui.viewport.hidden = !!canvas;
  ui.canvas.hidden = !canvas;
  ui['display-name'].textContent = canvas?.name ?? view?.name ?? 'Model';
  if (canvas) {
    const drawing = getComposition(canvas.id);
    if (drawing.svg) {
      ui.canvas.innerHTML = drawing.svg;
      for (const item of ui.canvas.querySelectorAll('[data-item]')) {
        if (item.dataset.item === canvasItem) item.setAttribute('data-selected', '');
        item.onclick = () => { selected = canvas.id; canvasItem = item.dataset.item; inspector(); markCanvas(); };
      }
    } else ui.canvas.replaceChildren(node('p', drawing.issues[0]));
    return;
  }
  const models = project.objects.filter(object => object.type === 'Model' && contents.has(object.id))
    .map(({ id }) => [id, visibleContents(id)]);
  viewport?.update(models, ({ objectId, elementId }) =>
    selected === objectId && (!selection.size || selection.has(elementId)), ({ objectId, elementId }) =>
    !hidden.has(visibilityKey(objectId)) && !hidden.has(visibilityKey(objectId, elementId)) &&
    (!isolated || isolated.id === objectId && (!isolated.elements.size || isolated.elements.has(elementId))),
    viewData?.models ? viewData : undefined);
}

function getComposition(id) {
  const current = new Map([...contents.keys()].map(key => [key, visibleContents(key)]));
  return composeCanvas(id, project.objects, current, files);
}

function markCanvas() {
  for (const item of ui.canvas.querySelectorAll('[data-item]')) {
    item.toggleAttribute('data-selected', item.dataset.item === canvasItem);
  }
}

const visibilityKey = (id, element) => JSON.stringify([id, element]);

async function create(type, target) {
  const name = prompt(type + ' name', type);
  if (!name?.trim()) return;
  let source;
  if (type === 'Compute') {
    source = prompt('Compute source path', 'src/' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.js');
    if (!source) return;
    sourcePath(source);
    if (!source.endsWith('.js')) throw new Error('Use a .js source file.');
    const nextFiles = new Map(files);
    if (!nextFiles.has(source)) nextFiles.set(source, template);
    const start = revision;
    const resolver = browserModules(nextFiles);
    try {
      if (!trusted) throw new Error('Run the project before registering a compute.');
      const module = await resolver.load(source);
      if (start !== revision) throw new Error('Project changed while loading the source.');
      const created = createCompute(project, interfaces, nextFiles, { name: name.trim(), source, module, target });
      project = created.project;
      files = nextFiles;
      interfaces = created.definitions;
      selected = target && objectFor(target).stack.includes(created.computeId) ? target : created.computeId;
      if (selected === target) expanded.add(target + '/' + created.computeId);
      path = source;
    } finally { resolver.dispose(); }
  } else selected = addObject(project, type, name.trim(), source).id;
  perspective = 'Project';
  selection.clear();
  changed();
}

function attach(target, compute) {
  const next = bindObject(project, interfaces, files, compute.id, target.id);
  if (!next) {
    pick(compute.id);
    status('Choose a compatible reference in ' + compute.name + '.');
  } else if (next !== project) {
    project = next;
    changed();
  }
}

async function saveFolder(copy = false) {
  if (!window.showDirectoryPicker) throw new Error('Folder access is unavailable in this browser. Download project instead.');
  if (saving) throw new Error('A folder save is already in progress.');
  saving = true;
  try {
    const root = !copy && projectRoot ? projectRoot : await window.showDirectoryPicker({ mode: 'readwrite' });
    await allowFolderWrite(root);
    const same = projectRoot && await projectRoot.isSameEntry(root);
    const disk = await readFolder(root, true);
    if (same && !equalFiles(disk, baseline)) {
      throw new Error('Folder source changed on disk. Reload project folder or save to another folder.');
    }
    if (!same && disk.size && !confirm('This folder already has source files. Replace files with matching paths?')) return;
    await applyDrafts();
    const savedRevision = authoredRevision;
    const authored = structuredClone(project);
    const source = new Map(files);
    if (dirty) await validateSource(authored, source);
    await writeFolder(root, authored, source);
    bindFolder(root, new Map([...disk, ...withManifest(authored, source)]));
    dirty = authoredRevision !== savedRevision;
    title();
    status('Source saved to ' + root.name);
  } finally { saving = false; }
}

async function allowFolderWrite(root) {
  const mode = { mode: 'readwrite' };
  if (root.queryPermission && await root.queryPermission(mode) !== 'granted' &&
      await root.requestPermission(mode) !== 'granted') throw new Error('Folder write permission was denied.');
}

async function deliver(name, value, type) {
  if (!projectRoot) {
    download(name, value, type);
    return status('Downloaded ' + name);
  }
  await allowFolderWrite(projectRoot);
  const output = await writeOutput(projectRoot, name, value);
  status('Saved output/' + output);
}

const outputName = name => name.trim().replace(/[/\\:*?"<>|\x00-\x1f]/g, '-') || 'archbook';

async function requireEvaluation() {
  if (evaluatedRevision !== revision) await run();
  if (evaluatedRevision !== revision) throw new Error('Evaluate the current project before export.');
}

function hasStale(ids) {
  return [...stages.values()].some(stage => [...stage.stale].some(id => ids.has(id)));
}

async function exportRhino() {
  await requireEvaluation();
  const models = new Set(project.objects.filter(object => object.type === 'Model').map(object => object.id));
  if (hasStale(models)) {
    throw new Error('Recompute stale Model Objects before Rhino export.');
  }
  const output = encodeRhino(await getRhino(), project.objects, contents);
  await deliver(outputName(project.name) + '.3dm', output.bytes, 'application/octet-stream');
}

function commands() {
  const object = objectFor(selected);
  return [
    ['Open example project', async () => { if (mayReplace()) replace(await openExample('study'), undefined, true); }],
    ['Open facade example', async () => { if (mayReplace()) replace(await openExample('facade'), undefined, true); }],
    ['New blank project', () => { if (mayReplace()) replace(new Map(), undefined, true); }],
    ['Open project file', () => { if (mayReplace()) ui['project-file'].click(); }],
    ['Open project folder', async () => {
      if (!window.showDirectoryPicker) throw new Error('Folder access is unavailable in this browser. Open a project file instead.');
      if (mayReplace()) {
        const root = await window.showDirectoryPicker();
        replace(await readFolder(root), root, false);
      }
    }],
    ['Save source folder', () => saveFolder()],
    ['Save source to another folder', () => saveFolder(true)],
    ...(projectRoot ? [['Reload project folder', reloadFolder]] : []),
    ['Download project', async () => {
      await applyDrafts();
      const authored = structuredClone(project);
      if (dirty) await validateSource(authored, files);
      download(outputName(project.name) + '.archbook', packProject(authored, files));
      if (!projectRoot) dirty = false;
      title();
      status('Project downloaded');
    }],
    ['Rename project', () => { const name = prompt('Project name', project.name); if (name?.trim()) { project.name = name.trim(); changed(); } }],
    ...objectTypes.map(type => ['Create ' + type + ' Object', () => create(type)]),
    ...(object ? [
      ['Rename selected object', () => { const name = prompt('Object name', object.name); if (name?.trim()) { object.name = name.trim(); changed(); } }],
      ['Delete selected object', () => {
        if (confirm('Delete ' + object.name + '?')) { removeObject(project, object.id); selected = undefined; selection.clear(); changed(); }
      }],
    ] : []),
    ...(object?.type === 'Model' ? [
      ['Hide selection', () => {
        for (const id of selection.size ? selection : [undefined]) hidden.add(visibilityKey(object.id, id));
        render();
      }],
      ['Isolate selection', () => { isolated = { id: object.id, elements: new Set(selection) }; render(); viewport?.frame(); }],
    ] : []),
    ['Show all geometry', () => { hidden.clear(); isolated = undefined; render(); viewport?.frame(); }],
    ['Open free model viewport', () => { activeCanvas = activeView = undefined; render(); }],
    ...(activeCanvas ? [['Export canvas SVG', async () => {
      await requireEvaluation();
      const drawing = getComposition(activeCanvas);
      if (!drawing.svg) throw new Error(drawing.issues[0]);
      if (drawing.issues.length) throw new Error('Resolve canvas references before export. ' + drawing.issues[0]);
      if (hasStale(drawing.references)) throw new Error('Recompute stale sheet references before SVG export.');
      await deliver(outputName(objectFor(activeCanvas).name) + '.svg', drawing.svg, 'image/svg+xml');
    }]] : []),
    ['Export Rhino 3DM', exportRhino],
    ['Import source files', () => ui['source-files'].click()],
    ...(object?.stack ? [
      ['Create compute for ' + object.name, () => create('Compute', object.id)],
      ...project.objects.filter(item => item.type === 'Compute' && !object.stack.some(entry => stackId(entry) === item.id))
        .map(compute => ['Attach compute ? ' + compute.name, () => attach(object, compute)]),
      ...object.stack.map(entry => ['Remove participation ? ' + objectFor(stackId(entry)).name,
        () => detach(object.id, stackId(entry))]),
    ] : []),
    ['Create source file', () => {
      const name = prompt('Source path', 'src/helper.js');
      if (!name) return;
      sourcePath(name);
      if (withManifest(project, files).has(name)) throw new Error('That source file already exists.');
      files.set(name, '');
      path = name;
      perspective = 'Files';
      changed();
    }],
    ['Run project', () => run()],
    ['Inspect compute dependencies', () => {
      ui.details.replaceChildren(node('h3', 'Compute dependencies'));
      for (const { object, participants, before } of order) {
        ui.details.append(button(object.name, () => pick(object.id)), node('p',
          [...participants.values()].map(part => part.object.name + ' (' + part.role + ')').join(', ') || 'Unattached'));
        if (before.size) ui.details.append(node('p', 'After ' + [...before].map(id => objectFor(id)?.name).join(', ')));
      }
    }],
    ['Frame geometry', () => viewport?.frame()],
  ];
}

function filterCommands() {
  const query = ui.query.value.trim().toLowerCase();
  ui.actions.replaceChildren(...commands().filter(([label]) => label.toLowerCase().includes(query)).map(([label, execute]) =>
    button(label, async () => {
      ui.palette.close();
      try { await execute(); }
      catch (error) { if (error.name !== 'AbortError') report(error); }
    })));
}
function openCommands() {
  if (ui.palette.open) return;
  ui.query.value = '';
  filterCommands();
  ui.palette.showModal();
  ui.query.focus();
}
ui.commands.onclick = openCommands;
ui.query.oninput = filterCommands;
ui.query.onkeydown = event => {
  if (event.key === 'Enter') ui.actions.firstElementChild?.click();
  if (event.key === 'ArrowDown') ui.actions.firstElementChild?.focus();
};
document.addEventListener('keydown', event => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    openCommands();
  }
});
ui['project-file'].onchange = async event => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  try { replace(unpackProject(await file.text()), undefined, false); }
  catch (error) { report(error); }
};
ui['source-files'].onchange = async event => {
  const chosen = [...event.target.files];
  event.target.value = '';
  const current = project;
  try {
    const updates = new Map();
    for (const file of chosen) {
      const name = sourcePath('src/' + file.name);
      if (name === manifestPath) throw new Error('Open the project to replace its manifest.');
      if ((files.has(name) || drafts.has(name)) && !confirm('Replace ' + name + '?')) continue;
      updates.set(name, await readSource(file));
    }
    if (!updates.size || current !== project) return;
    const updated = new Map([...files, ...updates]);
    const candidate = structuredClone(project);
    await validateSource(candidate, updated);
    project = candidate;
    files = updated;
    for (const name of updates.keys()) {
      drafts.delete(name);
      path = name;
    }
    perspective = 'Files';
    changed();
    editor();
  } catch (error) { report(error); }
};
replace(new Map(), undefined, true);
status('Use Commands to create objects or open the example project.');
