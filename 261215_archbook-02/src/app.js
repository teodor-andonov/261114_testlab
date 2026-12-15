import { addObject, blankProject, manifestPath, objectTypes, parseProject, removeObject, sourcePath } from './project.js';
import { download, openExample, packProject, readFolder, unpackProject, withManifest, writeFolder } from './files.js';
import { browserModules } from './modules.js';
import { getRhino } from './cad.js';
import { createCad } from './cad-core.js';
import { evaluate, planProject } from './evaluate.js';
import { byId, button, field, node, select } from './dom.js';
import { createViewport } from './viewport.js';

const ui = Object.fromEntries(['project-name','browse','details','editor','elements','status','palette','query','actions',
  'commands','project-file','viewport'].map(id => [id, byId(id)]));
const template = `export function run({ input, config, cad }) {
  const id = Object.keys(input)[0];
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
let projectRoot, selected, path, lifetime, modules;
let selectedElement;
let perspective = 'Project';
let dirty = false;
let trusted = true;
let revision = 0;
let frameOnResult = true;
let viewport;
try { viewport = createViewport(ui.viewport, hit => pick(hit.objectId, hit.elementId)); }
catch { ui.viewport.textContent = 'WebGL is unavailable. Project files and evaluated data are still accessible.'; }

const objectFor = id => project.objects.find(object => object.id === id);
const status = text => { ui.status.textContent = text; };
const report = error => status(error.message);
window.addEventListener('beforeunload', event => { if (dirty) event.preventDefault(); });

function title() { ui['project-name'].textContent = project.name + (dirty ? ' •' : ''); }
function changed() {
  dirty = true;
  render();
  schedule();
}

let requested = 0;
function schedule() {
  const ticket = ++revision;
  window.clearTimeout(requested);
  if (trusted) requested = window.setTimeout(() => run(ticket), 100);
}

async function run(ticket = ++revision) {
  if (!trusted) {
    if (!window.confirm('Run JavaScript from this project? Only run source you trust.')) return;
    trusted = true;
  }
  const authored = structuredClone(project);
  const source = withManifest(authored, files);
  const resolver = browserModules(source);
  let next;
  try {
    planProject(authored);
    next = createCad(await getRhino());
    const result = await evaluate(authored, path => resolver.load(path), next.api, source);
    if (ticket !== revision) return;
    lifetime?.dispose();
    modules?.dispose();
    lifetime = next;
    modules = resolver;
    next = undefined;
    contents = result;
    status('Evaluated');
    render();
    if (frameOnResult) {
      frameOnResult = !viewport?.frame();
    }
  } catch (error) {
    if (ticket === revision) status('Evaluation failed. Showing prior results. ' + error.message);
  } finally {
    next?.dispose();
    if (modules !== resolver) resolver.dispose();
  }
}

function replace(nextFiles, root, allowRun) {
  const next = nextFiles.size ? parseProject(nextFiles) : blankProject();
  ++revision;
  lifetime?.dispose();
  modules?.dispose();
  lifetime = modules = undefined;
  project = next;
  files = nextFiles;
  projectRoot = root;
  selected = path = selectedElement = undefined;
  contents = new Map();
  dirty = false;
  trusted = allowRun;
  frameOnResult = true;
  perspective = 'Project';
  status(allowRun ? 'Project ready' : 'Project opened. Use Run project to evaluate its source.');
  render();
  if (trusted && project.objects.length) schedule();
}

function mayReplace() {
  return !dirty || window.confirm('Discard unsaved project changes?');
}

function pick(id, element) {
  selected = id;
  selectedElement = element;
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
  const editSource = button(object.source, () => { path = object.source; editor(); });
  return [editSource, field('Enabled', enabled, input => { object.enabled = input.checked; changed(); }),
    field('Authored configuration', config), button('Apply configuration', () => {
      try {
        const value = JSON.parse(config.value);
        if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error('Enter a JSON object.');
        object.config = value;
        changed();
      } catch (error) { report(error); }
    })];
}

function inspector() {
  const object = objectFor(selected);
  ui.details.replaceChildren();
  if (!object) return ui.details.append(node('p', 'Select an object in Explorer.'));
  ui.details.append(node('p', object.name + ' · ' + object.type), node('p'));
  ui.details.lastChild.append(node('code', object.id));
  if (object.type === 'Compute') {
    ui.details.append(...configPanel(object));
    return;
  }
  const element = contents.get(object.id)?.elements?.find(item => item.id === selectedElement);
  if (element) {
    ui.details.append(node('h3', element.id));
    for (const [key, value] of Object.entries(element.values)) {
      ui.details.append(node('p', key + ' · ' + cell(contents.get(object.id).schema[key], value)));
    }
  }
  ui.details.append(node('h3', 'Compute stack'));
  for (const { computeId, role } of object.stack) {
    const compute = objectFor(computeId);
    const entry = node('details');
    entry.append(node('summary', compute.name + ' · ' + role), ...configPanel(compute));
    ui.details.append(entry);
  }
}

function cell(type, value) {
  if (type === 'geometry') return value.length + (value.length === 1 ? ' body' : ' bodies');
  return typeof value === 'string' ? value : JSON.stringify(value) ?? '—';
}

function table() {
  const data = contents.get(selected);
  ui.elements.replaceChildren();
  if (!data?.elements?.length) return ui.elements.append(node('p', 'No evaluated elements.'));
  const grid = node('table');
  const labels = grid.createTHead().insertRow();
  const columns = Object.keys(data.schema);
  labels.append(node('th', 'Element'));
  for (const key of columns) labels.append(node('th', key + ' · ' + data.schema[key]));
  const body = grid.createTBody();
  for (const element of data.elements) {
    const row = body.insertRow();
    row.setAttribute('aria-selected', String(element.id === selectedElement));
    row.insertCell().append(button(element.id, () => pick(selected, element.id)));
    for (const key of columns) row.insertCell().textContent = cell(data.schema[key], element.values[key]);
  }
  ui.elements.append(grid);
}

function editor() {
  ui.editor.replaceChildren();
  if (!path) return ui.editor.append(node('p', 'Select a source file to open it.'));
  const value = withManifest(project, files).get(path);
  ui.editor.append(node('code', path));
  if (typeof value !== 'string') return ui.editor.append(node('p', 'Binary reference'));
  const input = node('textarea', undefined, { value, spellcheck: false });
  input.setAttribute('aria-label', 'Source text');
  ui.editor.append(input, button('Apply source', () => {
    try {
      const updated = new Map(files).set(path, input.value);
      if (path === manifestPath) project = parseProject(updated);
      files = updated;
      changed();
    } catch (error) { report(error); }
  }));
}

function render() {
  title(); explorer(); inspector(); table();
  if (!ui.editor.contains(document.activeElement)) editor();
  viewport?.update(contents, ({ objectId, elementId }) =>
    selected === objectId && (!selectedElement || selectedElement === elementId));
}

function create(type) {
  const name = prompt(type + ' name', type);
  if (!name?.trim()) return;
  let source;
  if (type === 'Compute') {
    source = prompt('Compute source path', 'src/' + name.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '.js');
    if (!source) return;
    sourcePath(source);
    if (!source.endsWith('.js')) throw new Error('Use a .js source file.');
    if (!files.has(source)) files.set(source, template);
    path = source;
  }
  selected = addObject(project, type, name.trim(), source).id;
  perspective = 'Project';
  selectedElement = undefined;
  changed();
}

function participation() {
  const object = objectFor(selected);
  const computes = project.objects.filter(item => item.type === 'Compute' &&
    !object.stack.some(entry => entry.computeId === item.id));
  if (!computes.length) throw new Error('Create an independent Compute Object first.');
  const labels = computes.map((item, i) => (i + 1) + '. ' + item.name);
  const answer = prompt('Add a write participation\n' + labels.join('\n'), '1');
  if (answer === null) return;
  const compute = computes[Number(answer) - 1];
  if (!compute) throw new Error('Choose a compute from the list.');
  object.stack.push({ computeId: compute.id, role: 'write' });
  changed();
}

async function saveFolder(copy = false) {
  if (!window.showDirectoryPicker) throw new Error('Folder access is unavailable in this browser. Download project instead.');
  const root = !copy && projectRoot ? projectRoot : await window.showDirectoryPicker({ mode: 'readwrite' });
  await writeFolder(root, project, files);
  projectRoot = root;
  dirty = false;
  title();
  status('Source saved to ' + root.name);
}

function commands() {
  const object = objectFor(selected);
  return [
    ['Open example project', async () => { if (mayReplace()) replace(await openExample('study'), undefined, true); }],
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
    ['Download project', () => {
      download((project.name.trim() || 'project') + '.archbook', packProject(project, files));
      dirty = false; title(); status('Project downloaded');
    }],
    ['Rename project', () => { const name = prompt('Project name', project.name); if (name?.trim()) { project.name = name.trim(); changed(); } }],
    ...objectTypes.map(type => ['Create ' + type + ' Object', () => create(type)]),
    ...(object ? [
      ['Rename selected object', () => { const name = prompt('Object name', object.name); if (name?.trim()) { object.name = name.trim(); changed(); } }],
      ['Delete selected object', () => {
        if (confirm('Delete ' + object.name + '?')) { removeObject(project, object.id); selected = undefined; changed(); }
      }],
    ] : []),
    ...(object?.stack ? [
      ['Add compute participation', participation],
      ...object.stack.map(({ computeId }) => ['Remove participation · ' + objectFor(computeId).name, () => {
        object.stack = object.stack.filter(entry => entry.computeId !== computeId);
        changed();
      }]),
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
replace(new Map(), undefined, true);
status('Use Commands to create objects or open the example project.');
