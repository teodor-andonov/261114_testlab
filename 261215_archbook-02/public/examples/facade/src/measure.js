export const controls = [
  { type: 'object', key: 'cells', label: 'Cells', objectType: 'Model', intent: 'read', required: true },
  { type: 'object', key: 'analysis', label: 'Analysis', objectType: 'Model', intent: 'write', required: true },
];

export function run({ input, config }) {
  const data = input[config.cells];
  return { [config.analysis]: {
    schema: { value: 'number' },
    elements: [{ id: 'unclassified-cells', values: { value: data.elements.filter(e => e.values.classification === undefined).length } }],
  } };
}
