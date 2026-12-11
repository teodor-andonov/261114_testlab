
import {schema,parseContent,serializeContent,formatting,stateFor,mountEditor} from '../editor.js';
import {makeParts,parseDoc,readPackage,overwriteAssessment,exportPackage} from '../docx.js';
import {createCommands} from '../commands.js';
import {writeFile,chooseDestination} from '../files.js';
const out=document.querySelector('output');
function check(condition,message){if(!condition)throw Error(message);out.textContent+=message+'\n'}
try{
 const template=document.createElement('template');
 template.innerHTML='<p>Plain <strong>bold</strong> <em>italic</em> <u>underline</u> <s>strike</s></p><h1>Heading</h1><h2>Section</h2><ul><li><p>One</p></li><li><p>Two</p></li></ul><ol><li><p>Numbered</p></li></ol><blockquote><p>Quote</p></blockquote><table><tbody><tr><th><p>Header</p></th><th><p>Header 2</p></th></tr><tr><td><p>Cell</p></td><td><p></p></td></tr></tbody></table><p></p>';
 const doc=parseContent(template.content);
 const parts=makeParts(serializeContent(doc));
 const restored=parseContent(parseDoc(new Map(Object.entries(parts))));
 check(doc.eq(restored),'Model/XML round-trip'+(doc.eq(restored)?'':'\noriginal: '+JSON.stringify(doc.toJSON())+'\nrestored: '+JSON.stringify(restored.toJSON())));
 const pkg=await readPackage(await exportPackage(parts).arrayBuffer());
 check(overwriteAssessment(pkg,makeParts(serializeContent(parseContent(pkg.fragment)))).safe,'Canonical package accepted');
 pkg.names.add('word/comments.xml');check(!overwriteAssessment(pkg,parts).safe,'Unsupported part requires copy');
 const view=mountEditor(document.querySelector('#mount'),doc,createCommands(),()=>{});
 view.dispatch(view.state.tr.insertText('Edited ',1));
 check(view.state.doc.textContent.startsWith('Edited '),'Real editor transaction');
 formatting.undo(view.state,view.dispatch,view);check(view.state.doc.eq(doc),'Undo restores model');
 formatting.redo(view.state,view.dispatch,view);check(view.state.doc.textContent.startsWith('Edited '),'Redo restores edit');
 const edited=makeParts(serializeContent(view.state.doc));
 check(parseContent(parseDoc(new Map(Object.entries(edited)))).eq(view.state.doc),'Edited document round-trip');
 view.destroy();
 const original=new TextEncoder().encode('original').buffer;
 let stored=original, staged, closed=false;
 const mock={getFile:async()=>({arrayBuffer:async()=>stored}),isSameEntry:async other=>other===mock,createWritable:async()=>({write:async blob=>{staged=await blob.arrayBuffer()},close:async()=>{stored=staged;closed=true},abort:async()=>{}})};
 await writeFile(mock,exportPackage(edited),original);check(closed,'Writable close commits');
 check((await readPackage(stored)).files.has('word/document.xml'),'Saved bytes reopen');
 try{await chooseDestination(mock,mock,{safe:false},stored);throw Error('unsafe overwrite allowed')}catch(e){check(e.message.includes('different file'),'Unsafe original protected')}
 const root=await navigator.storage.getDirectory();
 const actual=await root.getFileHandle('roundtrip.docx',{create:true});
 try{
   const first=exportPackage(parts);
   await writeFile(actual,first);
   const originalBytes=await (await actual.getFile()).arrayBuffer();
   const expected=await chooseDestination(actual,actual,{safe:true},originalBytes);
   await writeFile(actual,exportPackage(edited),expected);
   const reopened=await readPackage(await (await actual.getFile()).arrayBuffer());
   check(parseContent(reopened.fragment).eq(parseContent(parseDoc(new Map(Object.entries(edited))))),'Native browser handle: write and reopen the same file');
   try{await writeFile(actual,first,originalBytes);throw Error('external modification allowed')}catch(e){check(e.message.includes('changed outside'),'Native browser handle: external modification protected')}
 }finally{await root.removeEntry('roundtrip.docx')}
 document.body.dataset.testResult='pass';
}catch(e){out.textContent+=e.stack;document.body.dataset.testResult='fail'}
