import assert from 'node:assert/strict';
import test from 'node:test';
import { composeCanvas, validateCanvas } from '../src/canvas.js';

test('nested canvas placement, text escaping and reference diagnostics', () => {
  const objects = [{ id:'sheet', type:'Canvas' }, { id:'detail', type:'Canvas' }];
  const detail = { width:60,height:40, items:[{ id:'legend',type:'text',x:0,y:0,text:'<Dimension> & notes' }] };
  const sheet = { width:400,height:300,items:[{ id:'detail',type:'canvas',x:30,y:15,width:200,height:160,ref:'detail' }] };
  const contents = new Map([['sheet',sheet],['detail',detail]]);
  validateCanvas(sheet);
  const result = composeCanvas('sheet', objects, contents, new Map());
  assert.deepEqual(result.issues, []);
  assert.match(result.svg, /translate\(30 15\)/);
  assert.match(result.svg, /viewBox="0 0 60 40"/);
  assert.match(result.svg, /&lt;Dimension&gt; &amp; notes/);
  detail.items[0] = { ...sheet.items[0], ref:'sheet' };
  assert.match(composeCanvas('sheet', objects, contents, new Map()).issues[0], /cycle/);
  detail.items[0] = { ...sheet.items[0], ref:'missing' };
  assert.match(composeCanvas('sheet', objects, contents, new Map()).issues[0], /Missing Canvas/);
  assert.throws(() => validateCanvas({ ...sheet, items:[sheet.items[0],sheet.items[0]] }), /Invalid canvas item/);
});
