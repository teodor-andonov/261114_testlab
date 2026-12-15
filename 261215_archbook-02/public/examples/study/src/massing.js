export function run({ input, config, cad }) {
  const target = Object.keys(input)[0];
  const { width = 7, height = 3 } = config;
  return {
    [target]: {
      schema: { shape: 'geometry', width: 'number', height: 'number' },
      elements: [
        { id: 'mass', values: { shape: [cad.box([0, 0, 0], [width, 3, height])], width, height } },
        { id: 'boundary', values: { shape: [cad.curve([[0,-2,0], [width,-2,0], [width,0,0]])] } },
      ],
    },
  };
}
