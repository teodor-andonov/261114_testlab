import test from 'node:test';
import assert from 'node:assert/strict';
import { read,write,formats,equal,metrics } from '../formats.js';
import { demo } from '../demos.js';
for(const name of ['note','board','view','panels','assignments'])for(const key of Object.keys(formats))test(name+' '+key+' round trip',()=>{const original=demo(name,120);const encoded=write(key,original);assert.ok(equal(read(key,encoded),original));assert.ok(metrics(encoded).tokens>0)});
test('large table',()=>{const v=demo('panels',500);assert.ok(equal(read('toon',write('toon',v)),v));assert.ok(metrics(write('toon',v)).tokens<metrics(write('json',v)).tokens)});
test('source edge cases',()=>{const v={empty:[],map:{},text:'a\nb\n\n',str:'001',bool:false,nil:null,quote:'a: b, # c',unicode:'±2 m²'};for(const k of Object.keys(formats))assert.ok(equal(read(k,write(k,v)),v),k)});
test('YAML aliases and duplicates rejected',()=>{assert.throws(()=>read('yaml','a: &x [1]\nb: *x'));assert.throws(()=>read('yaml','a: 1\na: 2'))});
test('edits survive conversion',()=>{const v=demo('note');v.root.children[0].data.markdown='## Revised\n\nNew text.';for(const k of Object.keys(formats))assert.ok(equal(read(k,write(k,v)),v))});

for(const mode of ['compact','tabular'])for(const name of ['note','board','view','panels','assignments'])test(name+' YAML '+mode+' round trip',()=>{const v=demo(name,120),s=write('yaml',v,false,mode);assert.ok(equal(read('yaml',s),v),s)});
test('native flow formatting',()=>{const v={camera:{position:[1,2,3],target:[0,0,0]},placement:{x:12,y:24},text:'line one\nline two'};const s=write('yaml',v,false,'compact');assert.match(s,/position: \[ ?1, 2, 3 ?\]/);assert.match(s,/placement: \{ ?x: 12, y: 24 ?\}/);assert.ok(equal(read('yaml',s),v));});
test('table uses explicit tag and scalar lists',()=>{const v=demo('assignments',10);const s=write('yaml',v,false,'tabular');assert.match(s,/!table/);assert.match(s,/columns: \[/);assert.ok(equal(read('yaml',s),v));assert.ok(metrics(s).tokens<metrics(write('yaml',v)).tokens);});
test('ordinary columns and rows stay a mapping',()=>{const v={columns:['a','b'],rows:[[1,2],[3,4]]};assert.ok(equal(read('yaml',write('yaml',v,false,'tabular')),v))});
test('table rejects invalid rows and column duplicates',()=>{assert.throws(()=>read('yaml','records: !table\n  columns: [a, b]\n  rows:\n    - [1]'));assert.throws(()=>read('yaml','records: !table\n  columns: [a, a]\n  rows:\n    - [1, 2]'))});
test('heterogeneous arrays never become tables',()=>{const v=[{id:1,a:2},{id:2,b:3},{id:3,a:4}];const s=write('yaml',v,false,'tabular');assert.doesNotMatch(s,/!table/);assert.ok(equal(read('yaml',s),v))});
test('quoted scalar keys and values survive table',()=>{const v=[{'001':'true',id:'a',tags:['null','x,y']},{'001':'null',id:'b',tags:[]},{'001':'false',id:'c',tags:['#hash']}];assert.ok(equal(read('yaml',write('yaml',v,false,'tabular')),v))});
