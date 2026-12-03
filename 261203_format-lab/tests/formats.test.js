import test from 'node:test';
import assert from 'node:assert/strict';
import { read,write,formats,equal,metrics } from '../formats.js';
import { demo } from '../demos.js';
for(const name of ['note','board','view','panels','assignments'])for(const key of Object.keys(formats))test(name+' '+key+' round trip',()=>{const original=demo(name,120);const encoded=write(key,original);assert.ok(equal(read(key,encoded),original));assert.ok(metrics(encoded).tokens>0)});
test('large table',()=>{const v=demo('panels',500);assert.ok(equal(read('toon',write('toon',v)),v));assert.ok(metrics(write('toon',v)).tokens<metrics(write('json',v)).tokens)});
test('source edge cases',()=>{const v={empty:[],map:{},text:'a\nb\n\n',str:'001',bool:false,nil:null,quote:'a: b, # c',unicode:'±2 m²'};for(const k of Object.keys(formats))assert.ok(equal(read(k,write(k,v)),v),k)});
test('YAML aliases and duplicates rejected',()=>{assert.throws(()=>read('yaml','a: &x [1]\nb: *x'));assert.throws(()=>read('yaml','a: 1\na: 2'))});
test('edits survive conversion',()=>{const v=demo('note');v.root.children[0].data.markdown='## Revised\n\nNew text.';for(const k of Object.keys(formats))assert.ok(equal(read(k,write(k,v)),v))});
