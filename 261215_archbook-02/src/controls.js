import { ExternalLink } from 'lucide';
import { button, field, iconButton, node, select } from './dom.js';

function referenceCollection(definition, value, context, commit) {
  const group = node('fieldset');
  const list = definition.collection === 'list';
  const entries = list ? (Array.isArray(value) ? [...value.entries()] : []) : Object.entries(value ?? {});
  const update = items => commit(list ? items.map(([, id]) => id) : Object.fromEntries(items));
  const single = { ...definition, collection: undefined };
  group.append(node('legend', definition.label ?? definition.key));
  for (const [index, [key, id]] of entries.entries()) {
    const row = node('div');
    row.append(typedInput({ ...single, label: String(list ? index + 1 : key) }, id, context, next => {
      entries[index][1] = next;
      update(entries);
    }), button('Remove ' + (list ? index + 1 : key), () => {
      entries.splice(index, 1);
      update(entries);
    }));
    group.append(row);
  }
  const key = node('input', undefined, { placeholder: 'Reference name', ariaLabel: 'Reference name' });
  const picker = typedInput({ ...single, label: 'Add reference' }, '', context, id => {
    if (!id) return;
    const name = list ? entries.length : key.value.trim();
    if (!list && (!name || entries.some(([existing]) => existing === name))) {
      key.setCustomValidity('Enter a unique reference name.');
      key.reportValidity();
      picker.querySelector('select').value = '';
      return;
    }
    update([...entries, [name, id]]);
  });
  key.oninput = () => key.setCustomValidity('');
  if (!list) group.append(key);
  group.append(picker);
  return group;
}

function typedInput(definition, value, context, commit) {
  const { type, label, key } = definition;
  if (type === 'object' && definition.collection) return referenceCollection(definition, value, context, commit);
  if (['options', 'object', 'element', 'file'].includes(type)) {
    let entries;
    if (type === 'options') entries = definition.options.map(option =>
      typeof option === 'string' ? [option, option] : [option.value, option.label]);
    if (type === 'file') entries = [...context.files.keys()]
      .filter(path => !definition.suffix || path.endsWith(definition.suffix)).map(path => [path, path]);
    if (type === 'object') entries = context.objects.filter(object => !definition.objectType || object.type === definition.objectType)
      .map(object => [object.id, object.name + ' · ' + object.type]);
    if (type === 'element') entries = context.objects.filter(object => object.type === 'Model').flatMap(object =>
      (context.contents.get(object.id)?.elements ?? []).map(element =>
        [JSON.stringify({ objectId: object.id, elementId: element.id }), object.name + ' / ' + element.id]));
    const current = type === 'element' && value ? JSON.stringify({ objectId: value.objectId, elementId: value.elementId }) : value ?? '';
    if (current && !entries.some(([id]) => id === current)) {
      const identity = type === 'element' ? value.objectId + '/' + value.elementId : current;
      entries.unshift([current, 'Missing · ' + identity]);
    }
    const row = field(label ?? key, select([['', 'Choose…'], ...entries], current, next => {
      if (type === 'element') commit(next ? JSON.parse(next) : null);
      else if (type === 'options') commit(entries.find(([option]) => String(option) === next)?.[0] ?? '');
      else commit(next || (type === 'object' ? null : ''));
    }));
    if (definition.intent) row.firstChild.textContent += definition.intent === 'read' ? ' · reads' : ' · writes';
    const objectId = type === 'object' ? current : type === 'element' ? value?.objectId : undefined;
    const target = context.objects.find(object => object.id === objectId);
    if (!target || !context.navigate) return row;
    const controls = node('div', undefined, { className: 'reference-control' });
    controls.append(row, iconButton(ExternalLink, 'Inspect ' + target.name + (value?.elementId ? ' / ' + value.elementId : ''),
      () => context.navigate(target.id, type === 'element' ? value.elementId : undefined)));
    return controls;
  }
  const input = node('input', undefined, {
    type: type === 'boolean' ? 'checkbox' : type === 'number' ? 'number' : 'text',
    checked: !!value, value: value ?? '',
  });
  if (type === 'number') {
    input.step = definition.step ?? 'any';
    if (definition.min !== undefined) input.min = definition.min;
    if (definition.max !== undefined) input.max = definition.max;
  }
  const read = control => type === 'boolean' ? control.checked : type === 'number' ? control.valueAsNumber : control.value;
  input.onkeydown = event => { if (event.key === 'Enter') input.blur(); };
  return field(label ?? key, input, control => {
    if (!control.checkValidity() || (type === 'number' && !Number.isFinite(control.valueAsNumber))) {
      control.reportValidity();
      return;
    }
    commit(read(control));
  });
}

function inputTable(definition, config, context, commit) {
  const form = node('form');
  form.className = 'input-table';
  const rows = structuredClone(config[definition.key] ?? definition.default ?? []);
  const grid = node('table');
  const head = grid.createTHead().insertRow();
  for (const column of definition.columns) head.append(node('th', column.label ?? column.key));
  const body = grid.createTBody();
  function update() {
    body.replaceChildren();
    for (const [i, item] of rows.entries()) {
      const row = body.insertRow();
      for (const column of definition.columns) {
        const itemField = typedInput(column, item[column.key], context, value => { item[column.key] = value; });
        const input = itemField.querySelector('input,select');
        input.setAttribute('aria-label', (column.label ?? column.key) + ' row ' + (i + 1));
        row.insertCell().append(input);
      }
      row.insertCell().append(button('Remove row ' + (i + 1), () => { rows.splice(i, 1); update(); }));
    }
  }
  update();
  form.onsubmit = event => { event.preventDefault(); commit(rows); };
  form.append(node('p', definition.label ?? definition.key), grid, button('Add row', () => {
    rows.push(Object.fromEntries(definition.columns.map(column =>
      [column.key, column.default ?? (column.type === 'number' ? 0 : column.type === 'boolean' ? false : '')])));
    update();
  }), node('button', 'Apply ' + (definition.label ?? definition.key), { type: 'submit' }));
  return form;
}

export function renderControls(module, object, context) {
  const config = object.config;
  function render(definition) {
    const { key, type, label } = definition;
    const value = Object.hasOwn(config, key) ? config[key] : definition.default;
    const commit = next => context.commitParameter(key, next, definition);
    switch (type) {
      case 'group': {
        const group = node('fieldset');
        group.append(node('legend', label), ...definition.controls.map(render));
        return group;
      }
      case 'feedback': {
        let text;
        try {
          text = module.feedback?.[key]?.({ config: structuredClone(config), stage: context.stage?.state,
            input: Object.freeze(Object.fromEntries(context.stage?.good?.inputs ?? [])) }) ?? '';
        } catch (error) { text = error.message; }
        return node('p', String(text), { role: 'status' });
      }
      case 'action':
        return button(label ?? key, () => context.action(key));
      case 'selection': {
        const group = node('div');
        group.append(node('p', (label ?? key) + ' · ' + (value?.length ?? 0) + ' captured'),
          button('Use Element mode', context.requestElementMode),
          button('Capture selection', () => {
            const references = context.selection(definition);
            if (references.length) commit(references);
            else context.report('Select relevant elements in the viewport or table before capturing.');
          }),
          button('Clear capture', () => commit([])));
        return group;
      }
      case 'table':
        return inputTable(definition, config, context, commit);
      default:
        return typedInput(definition, value, context, commit);
    }
  }
  if (!Array.isArray(module?.controls)) return [];
  return module.controls.map(render);
}

