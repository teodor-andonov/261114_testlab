export const controls = [
  { type: 'object', key: 'cells', label: 'Cells', objectType: 'Model', intent: 'write', required: true },

  { type: 'options', key: 'mapping', label: 'Assignment mapping', default: 'id', options: [
    { value: 'id', label: 'Element ID' }, { value: 'uv', label: 'Nearest host UV' },
  ] },
  { type: 'number', key: 'value', label: 'Manual opening', default: .75, min: 0, max: .9, step: .01 },
  { type: 'selection', key: 'capture', label: 'Cells selected' },
  { type: 'action', key: 'apply', label: 'Apply captured overrides' },
  { type: 'table', key: 'assignments', label: 'Assignments', columns: [
    { key: 'elementId', type: 'text', label: 'Element ID' },
    { key: 'u', type: 'number', label: 'Host U', min: 0, max: 1 },
    { key: 'v', type: 'number', label: 'Host V', min: 0, max: 1 },
    { key: 'value', type: 'number', label: 'Opening', min: 0, max: .9 },
  ] },
  { type: 'feedback', key: 'count' },
];

export const feedback = {
  count: ({ config }) => (config.assignments?.length ?? 0) + ' authored overrides',
};

export const actions = {
  apply({ config, input }) {
    const data = input[config.cells];
    const updated = new Map((config.assignments ?? []).map(row => [row.elementId, row]));
    let matched = 0;
    for (const reference of config.capture ?? []) {
      if (reference.objectId !== config.cells) continue;
      const element = data?.elements.find(item => item.id === reference.elementId);
      if (!element) continue;
      const [u,v] = element.values.uv;
      updated.set(element.id, { elementId: element.id, u, v, value: config.value ?? .75 });
      matched++;
    }
    if (!matched) throw new Error('Capture at least one evaluated cell from the chosen Cells Object.');
    return { ...config, assignments: [...updated.values()] };
  },
};

export function run({ input, config, targets }) {
  const id = targets[0];
  if (config.cells !== id) throw new Error('The selected Cells Object must be a write participant.');
  const data = input[id];
  const changes = new Map();
  for (const row of config.assignments ?? []) {
    if (!Number.isFinite(row.value) || row.value < 0 || row.value > .9) throw new Error('An opening must be between 0 and 0.9.');
    let elementId = row.elementId;
    if (config.mapping === 'uv') {
      if (![row.u,row.v].every(value => Number.isFinite(value) && value >= 0 && value <= 1)) {
        throw new Error('Select host UV between 0 and 1.');
      }
      let distance = Infinity;
      elementId = undefined;
      for (const item of data.elements) {
        const [u,v] = item.values.uv;
        const error = (u-row.u)**2 + (v-row.v)**2;
        if (error < distance) { elementId = item.id; distance = error; }
      }
    }
    if (elementId) changes.set(elementId, row.value);
  }
  if (!changes.size) return {};
  return { [id]: {
    schema: { ...data.schema, opening: { type: 'number', label: 'Opening ratio' } },
    elements: data.elements.map(e => changes.has(e.id) ? { ...e, values: {
      ...e.values, opening: changes.get(e.id),
    } } : e),
  } };
}
