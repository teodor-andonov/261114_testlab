export function run({ input, config, targets }) {
  const id = targets[0];
  const data = input[id];
  return { [id]: {
    schema: { ...data.schema, classification: 'text' },
    elements: data.elements.map(e => ({ ...e, values: { ...e.values,
      classification: e.values.row === 1 ? 'Base' : 'Typical',
    } })),
  } };
}
