export const controls = [
  { type: 'object', key: 'canvas', label: 'Sheet canvas', objectType: 'Canvas', intent: 'write', required: true },
  { type: 'object', key: 'elevation', label: 'Elevation view', objectType: 'View', intent: 'read', required: true },
  { type: 'object', key: 'analysis', label: 'Analysis view', objectType: 'View', intent: 'read', required: true },
  { type: 'object', key: 'schedule', label: 'Schedule canvas', objectType: 'Canvas', intent: 'read', required: true },

  { type: 'text', key: 'title', label: 'Sheet title' },
  { type: 'number', key: 'margin', label: 'Page margin', min: 10, max: 80, default: 26 },
];

export function run({ input, config, targets }) {
  const { elevation, analysis, schedule, title = 'Facade study', margin = 26 } = config;
  if ([elevation,analysis,schedule].some(id => !input[id])) throw new Error('Sheet representations must participate in a compute stack.');
  if (!Number.isFinite(margin) || margin < 10 || margin > 80) throw new Error('Use a page margin of 10–80.');
  const width = 1120;
  const height = 790;
  const side = (width - margin*3) / 2;
  const right = width - side - margin;
  return { [targets[0]]: {
    width,height,
    items: [
      { id:'border', type:'rect', x:10, y:10, width:width-20, height:height-20, color:'#555555' },
      { id:'title', type:'text', x:margin, y:19, size:28, text:title },
      { id:'rule', type:'line', x:margin, y:60, x2:width-margin, y2:60, color:'#555555' },
      { id:'technical-title', type:'text', x:margin, y:80, size:17, text:'Technical elevation' },
      { id:'elevation', type:'view', x:margin, y:106, width:width-2*margin, height:300, ref:elevation },
      { id:'analysis-title', type:'text', x:margin, y:422, size:17, text:'Classification' },
      { id:'analysis', type:'view', x:margin, y:445, width:side, height:280, ref:analysis },
      { id:'schedule', type:'canvas', x:right, y:430, width:side, height:280, ref:schedule },
      { id:'legend', type:'text', x:margin, y:731, size:13, text:'Base (brown)  ·  Typical (blue)  ·  Warped (red)' },
      { id:'precision', type:'text', x:margin, y:752, size:11, text:'Vector wire projection of display edges. Hidden edges are visible.' },
    ],
  } };
}
