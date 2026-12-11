
import test from 'node:test';
import assert from 'node:assert/strict';
import {sameBytes,docxName,writeFile,chooseDestination,pickOpen,pickSave} from '../files.js';
import {zip,unzip} from '../zip.js';
import {overwriteAssessment} from '../docx.js';
import {createCommands} from '../commands.js';
const bytes=s=>new TextEncoder().encode(s).buffer;
function mock(value,{fail=false}={}){
  const events=[];
  const handle={name:'a.docx',getFile:async()=>({arrayBuffer:async()=>bytes(value)}),isSameEntry:async other=>other===handle,createWritable:async()=>({write:async()=>{events.push('write');if(fail)throw Error('denied')},close:async()=>events.push('close'),abort:async()=>events.push('abort')})};
  return {handle,events};
}
test('safe write, external modification and failed write',async()=>{
  const a=mock('original');await writeFile(a.handle,new Blob(['next']),bytes('original'));assert.deepEqual(a.events,['write','close']);
  const b=mock('modified');await assert.rejects(writeFile(b.handle,new Blob(['next']),bytes('original')),/changed outside/);assert.deepEqual(b.events,[]);
  const c=mock('original',{fail:true});await assert.rejects(writeFile(c.handle,new Blob(['next']),bytes('original')),/denied/);assert.deepEqual(c.events,['write','abort']);
});
test('unsafe original cannot be selected as copy destination',async()=>{
  const {handle}=mock('original');await assert.rejects(chooseDestination(handle,handle,{safe:false},bytes('original')),/different file/);
  assert.equal(await chooseDestination(mock('other').handle,handle,{safe:false},bytes('original')),null);
});
test('conservative overwrite assessment',()=>{
  const canonical={'word/document.xml':'<doc/>'},pkg={files:new Map(Object.entries(canonical)),names:new Set(Object.keys(canonical))};
  assert.equal(overwriteAssessment(pkg,canonical).safe,true);pkg.names.add('word/media/image.png');assert.equal(overwriteAssessment(pkg,canonical).safe,false);
  pkg.names.delete('word/media/image.png');pkg.files.set('word/document.xml','<changed/>');assert.equal(overwriteAssessment(pkg,canonical).safe,false);
});
test('ZIP round trip and names',async()=>{
  const blob=zip({'word/document.xml':'<doc>café</doc>','word/media/image.png':'unknown'});const pkg=await unzip(await blob.arrayBuffer());
  assert.equal(pkg.files.get('word/document.xml'),'<doc>café</doc>');assert.equal(pkg.names.has('word/media/image.png'),true);
});
test('command registry and filename helpers',()=>{
  const r=createCommands();let n=0;r.add({id:'x',key:'Mod-x',run:()=>n++});assert.equal(r.keys()['Mod-x'](),true);assert.equal(n,1);
  assert.equal(docxName('a.docx'),'a.docx');assert.equal(sameBytes(bytes('a'),bytes('b')),false);
});

test('picker cancellation and unavailable native APIs',async()=>{
  assert.equal(await pickOpen({}),null);
  assert.equal(await pickSave('New',{}),null);
  const cancel=()=>{throw new DOMException('Cancelled','AbortError')};
  await assert.rejects(pickOpen({showOpenFilePicker:cancel}),{name:'AbortError'});
  await assert.rejects(pickSave('New',{showSaveFilePicker:cancel}),{name:'AbortError'});
  const denied={getFile:async()=>({arrayBuffer:async()=>bytes('original')}),createWritable:async()=>{throw new DOMException('Denied','NotAllowedError')}};
  await assert.rejects(writeFile(denied,new Blob(['next']),bytes('original')),{name:'NotAllowedError'});
});
