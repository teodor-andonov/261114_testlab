export function run({ input, config, cad }) {
  const { cells, panels, framing } = config;
  const panelElements = [];
  const frameElements = [];
  for (const element of input[cells].elements) {
    const points = element.values.corners;
    const id = element.id;
    const cell = { objectId: cells, elementId: id };
    const frame = { objectId: framing, elementId: id };
    const panel = { objectId: panels, elementId: id };
    const boundary = points.map((point, index) => cad.curve([point, points[(index + 1) % points.length]]));
    frameElements.push({ id, values: { members: boundary, cell, panel } });
    panelElements.push({ id, values: {
      surface: [cad.ruled(boundary[0], cad.curve([points[3], points[2]]), 1)],
      cell, frame, classification: element.values.classification ?? 'Unclassified',
    } });
  }
  return {
    [panels]: {
      schema: { surface: 'geometry', cell: 'element', frame: 'element', classification: 'text' },
      elements: panelElements,
    },
    [framing]: {
      schema: { members: 'geometry', cell: 'element', panel: 'element' },
      elements: frameElements,
    },
  };
}
