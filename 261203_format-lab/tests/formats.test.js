import test from 'node:test';
import assert from 'node:assert/strict';
import { read,write,formats,equal,metrics } from '../formats.js';
import { demo } from '../demos.js';
for(const name of ['note','board','view','panels','assignments'])for(const key of Object.keys(formats))test(name+' '+key+' round trip',()=>{const original=demo(name,120);const encoded=write(key,original);assert.ok(equal(read(key,encoded),original));assert.ok(metrics(encoded).tokens>0)});
test('source edge cases',()=>{const v={empty:[],map:{},text:'a\nb\n\n',str:'001',bool:false,nil:null,quote:'a: b, # c',unicode:'±2 m²'};for(const k of Object.keys(formats))assert.ok(equal(read(k,write(k,v)),v),k)});
test('edits survive conversion',()=>{const v=demo('note');v.root.children[0].data.markdown='## Revised\n\nNew text.';for(const k of Object.keys(formats))assert.ok(equal(read(k,write(k,v)),v))});

for(const mode of ['compact','tabular'])for(const name of ['note','board','view','panels','assignments'])test(name+' YAML '+mode+' round trip',()=>{const v=demo(name,120),s=write('yaml',v,false,mode);assert.ok(equal(read('yaml',s),v),s)});
test('native flow formatting',()=>{const v={camera:{position:[1,2,3],target:[0,0,0]},placement:{x:12,y:24},text:'line one\nline two'};const s=write('yaml',v,false,'compact');assert.match(s,/position: \[ ?1, 2, 3 ?\]/);assert.match(s,/placement: \{ ?x: 12, y: 24 ?\}/);assert.ok(equal(read('yaml',s),v));});
test('table uses explicit tag and scalar lists',()=>{const v=demo('assignments',10);const s=write('yaml',v,false,'tabular');assert.match(s,/!table/);assert.match(s,/columns: \[/);assert.ok(equal(read('yaml',s),v));assert.ok(metrics(s).tokens<metrics(write('yaml',v)).tokens);});
test('ordinary columns and rows stay a mapping',()=>{const v={columns:['a','b'],rows:[[1,2],[3,4]]};assert.ok(equal(read('yaml',write('yaml',v,false,'tabular')),v))});
test('table rejects invalid rows and column duplicates',()=>{assert.throws(()=>read('yaml','records: !table\n  columns: [a, b]\n  rows:\n    - [1]'));assert.throws(()=>read('yaml','records: !table\n  columns: [a, a]\n  rows:\n    - [1, 2]'))});
test('heterogeneous arrays never become tables',()=>{const v=[{id:1,a:2},{id:2,b:3},{id:3,a:4}];const s=write('yaml',v,false,'tabular');assert.doesNotMatch(s,/!table/);assert.ok(equal(read('yaml',s),v))});
test('quoted scalar keys and values survive table',()=>{const v=[{'001':'true',id:'a',tags:['null','x,y']},{'001':'null',id:'b',tags:[]},{'001':'false',id:'c',tags:['#hash']}];assert.ok(equal(read('yaml',write('yaml',v,false,'tabular')),v))});

test('YAML duplicates and cycles rejected',()=>{assert.throws(()=>read('yaml','a: 1\na: 2'));assert.throws(()=>read('yaml','a: &x [*x]'))});
test('native aliases expand to independent data',()=>{const x=read('yaml','a: &style {size: 24, color: blue}\nb: *style');assert.ok(equal(x.a,x.b));assert.notEqual(x.a,x.b);x.a.size=12;assert.equal(x.b.size,24)});
test('optional reuse emits anchors and round trips',()=>{const style={foreground:'#123456',background:'#abcdef',fontSize:14,borderWidth:2};const v={first:{...style},second:{...style},third:{...style}};for(const mode of ['block','compact','tabular']){const s=write('yaml',v,false,mode,true);assert.match(s,/&a\d+/);assert.match(s,/\*a\d+/);assert.ok(equal(read('yaml',s),v));}});
test('anchors and tables coexist',()=>{const v=demo('panels',20);v.style={foreground:'#123456',background:'#abcdef',fontSize:14};v.other={...v.style};const s=write('yaml',v,false,'tabular',true);assert.match(s,/!table/);assert.ok(equal(read('yaml',s),v));});
test('full website snapshot in all YAML styles',()=>{const v=demo('website');assert.ok(JSON.stringify(v).length>50000);for(const mode of ['block','compact','tabular'])for(const refs of [false,true]){const s=write('yaml',v,false,mode,refs);assert.ok(equal(read('yaml',s),v),mode+' refs='+refs)}});

test('JSONC allows comments and trailing commas but rejects syntax errors',()=>{assert.ok(equal(read('jsonc','{ // note\n "a": 1,\n}'),{a:1}));assert.throws(()=>read('jsonc','{"a":}'));assert.throws(()=>read('jsonc','{"a":1,"a":2}'))});
test('JSON5 relaxed syntax maps to the same object',()=>{assert.ok(equal(read('json5',"{name: 'study', count: 2,}"),{name:'study',count:2}));assert.throws(()=>read('json5','{a: Infinity}'))});
test('Hjson native source maps to the same object',()=>{assert.ok(equal(read('hjson','name: study\ncount: 2'),{name:'study',count:2}))});
test('JSON layouts and JSONC trailing commas remain lossless',()=>{const v=demo('view');for(const style of ['pretty','adaptive','compact'])for(const k of ['json','jsonc'])for(const trailing of [false,true]){const s=write(k,v,false,'block',false,{style,trailing});assert.ok(equal(read(k,s),v),k+' '+style)}});
test('all formats round trip complete website snapshot',()=>{const v=demo('website');for(const k of Object.keys(formats)){const s=write(k,v,false,'block',false,k==='hjson'?{condense:true}:{});assert.ok(equal(read(k,s),v),k)}});
test('TOON delimiters',()=>{const v=demo('panels',20);for(const delimiter of [',','\t','|'])assert.ok(equal(read('toon',write('toon',v,false,'block',false,{delimiter})),v))});
test('Hjson options remain lossless',()=>{const v=demo('note');for(const rootBraces of [true,false])for(const quoteAll of [true,false])assert.ok(equal(read('hjson',write('hjson',v,false,'block',false,{rootBraces,quoteAll,condense:true})),v))});
test('JSON5 formatting options remain lossless',()=>{const v=demo('note');for(const compact of [true,false])for(const doubleQuotes of [true,false])assert.ok(equal(read('json5',write('json5',v,false,'block',false,{compact,doubleQuotes})),v))});
