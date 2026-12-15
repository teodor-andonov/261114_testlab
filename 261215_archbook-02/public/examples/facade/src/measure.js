export function run({ input, config }) {
  const data = input[config.cells];
  return { [config.analysis]: {
    schema: { value: 'number' },
    elements: [{ id: 'unclassified-cells', values: { value: data.elements.filter(e => e.values.classification === undefined).length } }],
  } };
}
