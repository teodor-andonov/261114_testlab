import { button, field, node, select } from './dom.js';

function typedInput(definition, value, context, commit) {
  const { type, label, key } = definition;
  if (type === 'options' || type === 'object' || type === 'file') {
    const entries = type === 'options' ? definition.options.map(option =>
      typeof option === 'string' ? [option, option] : [option.value, option.label]) :
      type === 'object' ? context.objects.filter(object => !definition.objectType || object.type === definition.objectType)
        .map(object => [object.id, object.name]) :
        [...context.files.keys()].filter(path => !definition.suffix || path.endsWith(definition.suffix))
          .map(path => [path, path]);
    const current = value ?? '';
    if (current && !entries.some(([id]) => id === current)) entries.unshift([current, 'Missing · ' + current]);
    return field(label ?? key, select([['', 'Choose…'], ...entries], current, commit));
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
  const rows = structuredClone(config[definition.key] ?? []);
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
    const value = config[key] ?? definition.default;
    const commit = next => context.commit({ ...config, [key]: next });
    switch (type) {
      case 'group': {
        const group = node('fieldset');
        group.append(node('legend', label), ...definition.controls.map(render));
        return group;
      }
      case 'feedback': {
        let text;
        try {
          text = module.feedback?.[key]?.({ config: structuredClone(config), stage: context.stage }) ?? '';
        } catch (error) { text = error.message; }
        return node('p', String(text), { role: 'status' });
      }
      case 'action':
        return button(label ?? key, () => context.action(module.actions?.[key]));
      case 'selection': {
        const group = node('div');
        group.append(node('p', (label ?? key) + ' · ' + (value?.length ?? 0) + ' captured'),
          button('Capture selection', () => commit(context.selection().map(({objectId, elementId}) => ({objectId, elementId})))),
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

