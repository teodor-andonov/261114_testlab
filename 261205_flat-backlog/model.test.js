import test from 'node:test';
import assert from 'node:assert/strict';
import {parse,serialize,selectEntries,groupEntries,removeEntry,keys,values,link} from './model.js';
import {sample} from './sample.js';

test('a round trip preserves flat links and typed properties',()=>{
  const doc=sample();
  doc.entries.find(e=>e.id==='fixture').properties.checked=false;
  const loaded=parse(serialize(doc));
  assert.deepEqual(loaded,doc);
  assert.deepEqual(loaded.entries.find(e=>e.id==='compare').properties.stream,link('facade'));
  assert.equal(loaded.entries.find(e=>e.id==='fixture').properties.priority,1);
});
test('rejects duplicate IDs and non-property objects',()=>{
  const doc=sample();doc.entries.push(doc.entries[0]);
  assert.throws(()=>parse(serialize(doc)),/unique ID/);
  doc.entries.pop();doc.entries[0].properties.custom={other:true};
  assert.throws(()=>parse(serialize(doc)),/valid properties/);
});
test('Focus hides done and later; link filters and search use the same entries',()=>{
  const doc=sample();
  assert.deepEqual(selectEntries(doc,doc.views[0]).map(x=>x.id).sort(),['compare','fixture','question','sheet']);
  assert.deepEqual(selectEntries(doc,{filter:{project:['arch']},search:'walkthrough'}),[]);
  assert.equal(selectEntries(doc,{filter:{project:['arch']},search:'facade',sort:'priority'}).length,0);
  assert.equal(selectEntries(doc,{filter:{project:['arch']},search:'Façade'}).some(x=>x.id==='compare'),true);
});
test('grouping and filtering resolve links; numeric sort does not sort as text',()=>{
  const doc=sample(), map=new Map(doc.entries.map(e=>[e.id,e]));
  doc.entries.find(e=>e.id==='sheet').properties.priority=12;
  const entries=selectEntries(doc,{filter:{kind:['task'],status:['next','ready','blocked']},sort:'priority',direction:'desc'});
  assert.deepEqual(entries.map(x=>x.id),['sheet','compare','fixture']);
  assert.deepEqual(groupEntries(entries,'project',map).map(x=>[x.label,x.rows.length]),[["Model Studio",3]]);
  assert.ok(keys(doc.entries).includes('priority'));assert.ok(values(doc.entries,'project').includes('arch'));
});
test('deleting an entry clears single and multiple references only',()=>{
  const doc=sample();
  const e=doc.entries.find(e=>e.id==='compare');
  e.properties.other=[link('facade'),link('release'),'keep'];
  removeEntry(doc,'facade');
  assert.equal(e.properties.stream,undefined);assert.deepEqual(e.properties.other,[link('release'),'keep']);
});
test('saved views persist without copying entries',()=>{
  const d=sample();
  d.views.push({id:'questions',label:'Questions',filter:{kind:['question']},layout:'list',group:'project',sort:'title'});
  const w=parse(serialize(d));assert.equal(w.views.length,3);
  assert.equal(selectEntries(w,w.views[2]).length,1);
  assert.equal(w.entries.length,d.entries.length);
});
