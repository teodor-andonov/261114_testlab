
import {spawn,execFileSync} from 'node:child_process';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setTimeout as delay} from 'node:timers/promises';
const [browser,base]=process.argv.slice(2);
const profile=await mkdtemp(join(tmpdir(),'docx-chrome-'));
const chrome=spawn(browser,['--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking','--disable-default-apps','--no-first-run','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],{stdio:'ignore'});
let socket;
async function until(fn,ms=30000){
  const end=Date.now()+ms;
  while(Date.now()<end){
    try{const result=await fn();if(result)return result}catch(e){if(!/navigated or closed|execution context|Cannot find context/i.test(e.message))throw e}
    await delay(200);
  }
  throw Error('Browser check timed out');
}
try{
 const port=await until(async()=>{try{return (await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]}catch{return null}},25000);
 const target=await until(async()=>{try{return (await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page')}catch{return null}});
 socket=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})});
 let id=0;
 const pending=new Map();
 socket.addEventListener('message',event=>{const msg=JSON.parse(event.data);if(msg.method==='Page.javascriptDialogOpening'){send('Page.handleJavaScriptDialog',{accept:true}).catch(()=>{});return}const p=pending.get(msg.id);if(p){pending.delete(msg.id);msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result)}});
 function send(method,params={}){return new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params}))})}
 async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true});return r.result?.value}

 await send('Page.enable');
 // Install a representative previous root worker, then serve the migrated site.
 const root=process.argv[4]||'dist', oldIndex=await readFile(join(root,'index.html')),newWorker=await readFile(join(root,'sw.js'));
 try {
  await writeFile(join(root,'index.html'),'<title>Old gallery</title><script>navigator.serviceWorker.register("./sw.js")</script>');
  await writeFile(join(root,'sw.js'),"self.addEventListener('install',e=>e.waitUntil(caches.open('testlab-gallery-v8')));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));");
  await send('Page.navigate',{url:base});
  await until(()=>evaluate("!!navigator.serviceWorker.controller"),10000);
  await writeFile(join(root,'index.html'),oldIndex);
  await writeFile(join(root,'sw.js'),newWorker);
  // The real migrated gallery unregisters the previous root registration.
  await delay(100);
  await send('Page.navigate',{url:'about:blank'});
  await delay(800);
  await send('Page.navigate',{url:base+'?legacy=1#old'});
  await until(()=>evaluate("location.pathname.endsWith('/apps/')&&location.search==='?legacy=1'&&location.hash==='#old'"),15000);
  await until(()=>evaluate("navigator.serviceWorker.controller?.scriptURL.endsWith('/apps/sw.js')"),15000);
  console.log('Migrated gallery has active scoped worker');
  await until(async()=>{const r=await send('Runtime.evaluate',{expression:"navigator.serviceWorker.getRegistrations().then(rs=>rs.map(r=>r.scope))",awaitPromise:true,returnByValue:true});return !r.result.value?.includes(base)},15000);
  console.log('Legacy root registration retired');
  const links=await until(()=>evaluate("(()=>{const a=[...document.querySelectorAll('#standaloneList a.project-card')].find(a=>a.href.includes('/docx-editor/'));return a?.href})()"),10000);
  if(!links.includes('/docx-editor/'))throw Error('Missing independent app card');
  await send('Page.navigate',{url:base+'261211_docx-editor/?v=legacy#keep'});
  await until(()=>evaluate("location.pathname.endsWith('/docx-editor/')&&location.search==='?v=legacy'&&location.hash==='#keep'&&!!document.querySelector('.ProseMirror')"),15000);
  if(!await evaluate("document.querySelector('.testlab-home-button')?.href.endsWith('/apps/')"))throw Error('Standalone Home link is wrong');
  await until(()=>evaluate("navigator.serviceWorker.controller?.scriptURL.endsWith('/docx-editor/sw.js')"),15000);
  const installed=await send('Runtime.evaluate',{expression:"navigator.serviceWorker.getRegistration().then(r=>r.scope)",awaitPromise:true,returnByValue:true});
  if(!installed.result.value.endsWith('/docx-editor/'))throw Error('Unexpected editor worker scope');
  await send('Network.enable');
  await send('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
  await send('Page.reload');
  await until(()=>evaluate("!!document.querySelector('.ProseMirror')&&!!document.querySelector('.testlab-floating-controls')"),15000);
  await send('Runtime.evaluate',{expression:"(async()=>{const root=await navigator.storage.getDirectory();window.__offlineDoc=await root.getFileHandle('offline.docx',{create:true});window.showSaveFilePicker=async()=>window.__offlineDoc;window.showOpenFilePicker=async()=>[window.__offlineDoc]})()",awaitPromise:true});
  await evaluate("document.querySelector('#save').click()");
  await until(()=>evaluate("document.querySelector('#state').textContent==='Saved'"),10000);
  await evaluate("document.querySelector('#open').click()");
  await until(()=>evaluate("document.querySelector('#notice').textContent==='This document is already open here.'"),10000);
  // Save As chooses a new format, then ordinary Save preserves the actual handle.
  await send('Runtime.evaluate',{expression:"(async()=>{const root=await navigator.storage.getDirectory();window.__txt=await root.getFileHandle('offline.txt',{create:true});window.showSaveFilePicker=async opts=>{if(!opts.types.some(t=>t.accept['text/plain']))throw Error('Missing TXT type');return window.__txt}})()",awaitPromise:true});
  await evaluate("document.querySelector('#commands').click()");
  await evaluate("[...document.querySelectorAll('#items button')].find(b=>b.textContent.includes('Save As')).click()");
  await until(()=>evaluate("document.querySelector('#notice').textContent==='Saved offline.txt'&&document.querySelector('#title').value==='offline'"),10000);
  await evaluate("document.querySelector('#commands').click()");
  await evaluate("[...document.querySelectorAll('#items button')].find(b=>b.textContent.includes('New document')).click()");
  await until(()=>evaluate("document.querySelector('#state').textContent==='New document'"),10000);
  await send('Runtime.evaluate',{expression:"(async()=>{const w=await window.__txt.createWritable();await w.write('Literal **text**\\r\\n\\r\\nSecond line\\r\\n');await w.close();window.showOpenFilePicker=async()=>[window.__txt]})()",awaitPromise:true});
  await evaluate("document.querySelector('#open').click()");
  await until(()=>evaluate("document.querySelector('#state').textContent==='Opened local file'&&document.querySelector('.ProseMirror').textContent.includes('Literal **text**')"),10000);
  await evaluate("document.querySelector('#save').click()");
  await until(()=>evaluate("document.querySelector('#state').textContent==='Saved'"),10000);
  const txt=await send('Runtime.evaluate',{expression:"window.__txt.getFile().then(f=>f.text())",awaitPromise:true,returnByValue:true});
  if(txt.result.value!=='Literal **text**\r\n\r\nSecond line\r\n')throw Error('TXT save changed literal text or line endings');
  console.log('Offline Save As TXT, literal text and CRLF preservation');
  // Open and save Markdown offline via the actual app and OPFS-backed picker.
  await send('Runtime.evaluate',{expression:"(async()=>{const root=await navigator.storage.getDirectory();window.__md=await root.getFileHandle('offline.md',{create:true});const w=await window.__md.createWritable();await w.write('# Offline Markdown\\n\\nA <u>paragraph</u> with <mark>highlight</mark>.\\n\\n[Link][ref]\\n\\n[ref]: https://example.com\\n');await w.close();window.showOpenFilePicker=async()=>[window.__md]})()",awaitPromise:true});
  await evaluate("document.querySelector('#open').click()");
  await until(()=>evaluate("document.querySelector('#state').textContent==='Opened local file'&&document.querySelector('.ProseMirror h1')?.textContent.includes('Offline Markdown')"),10000);
  await evaluate("(()=>{const p=document.querySelector('.ProseMirror p'),r=document.createRange();r.selectNodeContents(p);r.collapse(false);document.querySelector('.ProseMirror').focus();getSelection().removeAllRanges();getSelection().addRange(r);return true})()");
  await delay(150);
  await send('Input.insertText',{text:' Edited offline.'});
  await until(()=>evaluate("document.querySelector('#state').textContent==='Unsaved'"),5000);
  await evaluate("document.querySelector('#save').click()");
  await until(()=>evaluate("document.querySelector('#state').textContent==='Saved'"),10000);
  const markdown=await send('Runtime.evaluate',{expression:"window.__md.getFile().then(f=>f.text())",awaitPromise:true,returnByValue:true});
  if(!markdown.result.value.includes('Edited offline')||!markdown.result.value.includes('<u>')||!markdown.result.value.includes('<mark>'))throw Error('Rich Markdown same-file save failed');
  console.log('Offline Markdown opened, edited and saved to its original .md handle');
  await send('Runtime.evaluate',{expression:"(async()=>{const root=await navigator.storage.getDirectory();window.__mdExport=await root.getFileHandle('offline-copy.md',{create:true});window.__zipExport=await root.getFileHandle('offline-copy.zip',{create:true});window.showSaveFilePicker=async({suggestedName})=>suggestedName.endsWith('.zip')?window.__zipExport:window.__mdExport})()",awaitPromise:true});
  for(const name of ['Export Markdown (embedded images)','Export Markdown + images (ZIP)']){
    await evaluate("document.querySelector('#commands').click()");
    await evaluate("(()=>{const n=[...document.querySelectorAll('#items button')].find(b=>b.textContent.includes("+JSON.stringify(name)+"));n?.click();return !!n})()");
    const suffix=name.includes('ZIP')?'zip':'md';
    await until(()=>evaluate("document.querySelector('#notice').textContent==='Exported offline-copy."+suffix+"'"),10000);
  }
  const exported=await send('Runtime.evaluate',{expression:"Promise.all([window.__mdExport.getFile().then(f=>f.text()),window.__zipExport.getFile().then(f=>f.arrayBuffer()).then(b=>new TextDecoder().decode(b))])",awaitPromise:true,returnByValue:true});
  if(!exported.result.value[0].includes('Edited offline')||!exported.result.value[1].includes('offline.md'))throw Error('Offline exports failed');
  console.log('Offline embedded Markdown and Markdown ZIP export commands wrote actual local files');
  // Real multi-page print-to-PDF while offline. Verify text and geometry with Poppler.
  await send('Runtime.evaluate',{expression:"(async()=>{const root=await navigator.storage.getDirectory(),h=await root.getFileHandle('filename-only-print.docx.md',{create:true});const w=await h.createWritable();const text='# Print heading\\n\\n## Collapsed section\\n\\nHidden section must print.\\n\\n# Next section\\n\\n| Header A | Header B |\\n| --- | --- |\\n| Cell value | Table text |\\n\\n![Pixel](data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=)\\n\\n'+Array.from({length:75},(_,i)=>'Paragraph '+i+' contains publication test text.').join('\\n\\n');await w.write(text);await w.close();window.showOpenFilePicker=async()=>[h]})()",awaitPromise:true});
  await evaluate("document.querySelector('#open').click()");
  await until(()=>evaluate("document.querySelector('.ProseMirror h1')?.textContent.includes('Print heading')"),10000);
  await evaluate("document.querySelector('.ProseMirror h2 .section-toggle').click()");
  await until(()=>evaluate("!!document.querySelector('.section-collapsed')"),5000);
  const stateBefore=await evaluate("document.querySelector('#state').textContent");
  const printFile=join(profile,'publication.pdf');
  async function renderPDF(){
    const r=await send('Page.printToPDF',{preferCSSPageSize:true,printBackground:true,displayHeaderFooter:false});
    await writeFile(printFile,Buffer.from(r.data,'base64'));
    const text=execFileSync('pdftotext',['-layout',printFile,'-'],{encoding:'utf8'});
    const info=execFileSync('pdfinfo',[printFile],{encoding:'utf8'});
    const images=execFileSync('pdfimages',['-list',printFile],{encoding:'utf8'});if(!/^\s*\d+\s+\d+\s+image\s/m.test(images))throw Error('PDF missing embedded image');
    if(!/Page size:\s+595(?:\.\d+)? x 841(?:\.\d+)? pts/.test(info)&&!info.includes('(A4)'))throw Error('Unexpected PDF page size '+info);
    const pages=Number(info.match(/Pages:\s+(\d+)/)?.[1]);if(pages<2)throw Error('Expected multipage PDF');
    if(!text.includes('Hidden section must print')||!text.includes('Cell value')||!text.includes('Paragraph 74')||text.includes('filename-only-print')||text.includes('Outline'))throw Error('Printed content incorrect '+text.slice(0,500));
    return {text,pages};
  }
  const originalPrint=await renderPDF();
  await evaluate("document.querySelector('#settingsButton').click()");
  await evaluate("(()=>{const f=document.querySelector('[data-field=font]');f.value='Courier New';f.dispatchEvent(new Event('change',{bubbles:true}));return true})()");
  await evaluate("document.querySelector('#optionsClose').click()");
  await evaluate("document.querySelector('.testlab-theme-button').click()");
  const changedPrint=await renderPDF();
  if(originalPrint.text!==changedPrint.text||originalPrint.pages!==changedPrint.pages)throw Error('Print depends on editor appearance');
  if(await evaluate("document.querySelector('#state').textContent")!==stateBefore||!await evaluate("!!document.querySelector('.section-collapsed')"))throw Error('Printing changed editor state');
  console.log('Offline PDF: A4 multipage, selectable text, table, collapsed content, independent of appearance and theme');
  // Exercise the new publication commands using actual offline file writes.
  await send('Runtime.evaluate',{expression:"(async()=>{const root=await navigator.storage.getDirectory();window.__publicationHandles={};for(const ext of ['html','svg','png'])window.__publicationHandles[ext]=await root.getFileHandle('publication.'+ext,{create:true});window.showSaveFilePicker=async({suggestedName})=>window.__publicationHandles[suggestedName.split('.').at(-1)]})()",awaitPromise:true});
  for(const ext of ['html','svg','png']){
   await evaluate("document.querySelector('#commands').click()");
   await evaluate("[...document.querySelectorAll('#items button')].find(b=>b.textContent.includes('Export "+ext.toUpperCase()+"')).click()");
   await until(()=>evaluate("document.querySelector('#notice').textContent==='Exported publication."+ext+"'"),15000);
  }
  const actual=await send('Runtime.evaluate',{expression:"(async()=>{const handles=window.__publicationHandles,html=await (await handles.html.getFile()).text(),svg=await (await handles.svg.getFile()).text(),png=await (await handles.png.getFile()).arrayBuffer(),v=new DataView(png),xml=new DOMParser().parseFromString(svg,'image/svg+xml');return {html:html.includes('Hidden section must print')&&html.includes('Paragraph 74')&&html.includes('data:image/')&&!html.includes('<script'),svg:!xml.querySelector('parsererror,foreignObject')&&!!xml.querySelector('image')&&svg.includes('Hidden section must print')&&svg.includes('Paragraph 74'),width:Number(xml.documentElement.getAttribute('width')),height:Number(xml.documentElement.getAttribute('height')),png:v.getUint32(0)===0x89504e47,pw:v.getUint32(16),ph:v.getUint32(20)}})()",awaitPromise:true,returnByValue:true});
  const output=actual.result.value;if(!output?.html||!output.svg||!output.png||output.height<2000||output.ph<output.pw||Math.abs(output.pw/output.ph-output.width/output.height)>.002)throw Error('Continuous export validation failed '+JSON.stringify(output));
  if(await evaluate("document.querySelector('#state').textContent")!==stateBefore||!await evaluate("!!document.querySelector('.section-collapsed')"))throw Error('Publication exports changed editor state');
  console.log('Offline HTML/SVG/PNG: actual files, full collapsed and final content, embedded images, native SVG and continuous PNG dimensions');
  // Persist unsaved work, then interrupt the editor without saving its source.
  await evaluate("(()=>{const p=document.querySelector('.ProseMirror h1'),r=document.createRange();r.selectNodeContents(p);r.collapse(false);document.querySelector('.ProseMirror').focus();getSelection().removeAllRanges();getSelection().addRange(r);return true})()");
  await delay(150);await send('Input.insertText',{text:' RECOVERY CHECK'});
  await until(()=>evaluate("document.querySelector('#state').textContent.startsWith('Unsaved')"),5000);
  const draftCount=async()=>{
   const r=await send('Runtime.evaluate',{expression:"new Promise((resolve,reject)=>{const q=indexedDB.open('testlab-docx-editor-local-v1',1);q.onerror=()=>reject(q.error);q.onsuccess=()=>{const db=q.result,t=db.transaction('drafts'),r=t.objectStore('drafts').getAll();r.onsuccess=()=>resolve(r.result);t.oncomplete=()=>db.close()}})",awaitPromise:true,returnByValue:true});
   return r.result.value;
  };
  await until(async()=>{const rows=await draftCount();return rows?.some(x=>JSON.stringify(x.doc).includes('RECOVERY CHECK')&&JSON.stringify(x.doc).includes('image_block'))},10000);
  await send('Page.reload');
  await until(()=>evaluate("document.querySelector('#localFiles')?.open&&!!document.querySelector('[data-recover-id]')"),15000);
  await evaluate("document.querySelector('[data-recover-id]').click()");
  await until(()=>evaluate("document.querySelector('.ProseMirror')?.textContent.includes('RECOVERY CHECK')&&!document.querySelector('#localFiles').open&&!!document.querySelector('.ProseMirror img')"),10000);
  await send('Runtime.evaluate',{expression:"(async()=>{const root=await navigator.storage.getDirectory();window.__source=await root.getFileHandle('filename-only-print.docx.md');window.__recovery=await root.getFileHandle('recovered.md',{create:true});window.showSaveFilePicker=async()=>window.__source;return (await window.__source.getFile()).text()})()",awaitPromise:true,returnByValue:true});
  await evaluate("document.querySelector('#save').click()");
  await until(()=>evaluate("document.querySelector('#notice').textContent.includes('separate file')"),10000);
  await evaluate("window.showSaveFilePicker=async()=>window.__recovery");
  await evaluate("document.querySelector('#save').click()");
  await until(()=>evaluate("document.querySelector('#state').textContent==='Saved'"),10000);
  await until(async()=>!(await draftCount())?.length,10000);
  const recovered=await send('Runtime.evaluate',{expression:"Promise.all([window.__source.getFile().then(f=>f.text()),window.__recovery.getFile().then(f=>f.text())])",awaitPromise:true,returnByValue:true});
  if(recovered.result.value[0].includes('RECOVERY CHECK')||!recovered.result.value[1].includes('RECOVERY CHECK'))throw Error('Recovery source safety failed');
  await evaluate("document.querySelector('#commands').click()");
  await evaluate("[...document.querySelectorAll('#items button')].find(b=>b.textContent.includes('Recent files')).click()");
  await until(()=>evaluate("document.querySelector('#localFiles')?.open&&!!document.querySelector('[data-recent-id]')"),5000);
  await evaluate("document.querySelector('[data-recent-id]').click()");
  await until(()=>evaluate("!document.querySelector('#localFiles').open&&document.querySelector('#notice').textContent==='This document is already open here.'"),10000);
  await evaluate("document.querySelector('#commands').click()");
  await evaluate("[...document.querySelectorAll('#items button')].find(b=>b.textContent.includes('Recent files')).click()");
  await until(()=>evaluate("!![...document.querySelectorAll('#localFiles button')].find(b=>b.textContent==='Clear history')"),5000);
  await evaluate("[...document.querySelectorAll('#localFiles button')].find(b=>b.textContent==='Clear history').click()");
  await until(()=>evaluate("document.querySelector('#localFiles').textContent.includes('No recent files.')"),5000);
  await evaluate("document.querySelector('#localFiles').close()");
  console.log('Offline crash recovery: full draft including image restored, original protected, separate save clears draft, recent files reopen and clear');
  // Actual separate browser pages, shared file handles, offline and unsaved content.
  await send('Runtime.evaluate',{expression:"(async()=>{const dir=await navigator.storage.getDirectory();window.__shared=await dir.getFileHandle('multi-window.md',{create:true});const w=await window.__shared.createWritable();await w.write('Original window content.');await w.close();window.showOpenFilePicker=async()=>[window.__shared]})()",awaitPromise:true});
  await evaluate("document.querySelector('#open').click()");
  await until(()=>evaluate("document.querySelector('#title').value==='multi-window'&&document.querySelector('#state').textContent==='Opened local file'"),10000);
  await evaluate("(()=>{const ed=document.querySelector('.ProseMirror');ed.focus();const r=document.createRange();r.selectNodeContents(ed.lastElementChild);r.collapse(false);getSelection().removeAllRanges();getSelection().addRange(r);return true})()");
  await delay(150);await send('Input.insertText',{text:' UNSAVED OWNER EDIT'});
  await until(()=>evaluate("document.querySelector('#state').textContent==='Unsaved'&&document.querySelector('.ProseMirror').textContent.includes('UNSAVED OWNER EDIT')"),5000);
  const {targetId:secondId}=await send('Target.createTarget',{url:'about:blank'});
  const secondTarget=await until(async()=>{const rows=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();return rows.find(x=>x.id===secondId)},5000);
  const secondSocket=new WebSocket(secondTarget.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{secondSocket.addEventListener('open',resolve,{once:true});secondSocket.addEventListener('error',reject,{once:true})});
  const secondPending=new Map();let secondSequence=0;
  secondSocket.addEventListener('message',event=>{const m=JSON.parse(event.data),p=secondPending.get(m.id);if(p){secondPending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result)}});
  const secondSend=(method,params={})=>new Promise((resolve,reject)=>{const id=++secondSequence;secondPending.set(id,{resolve,reject});secondSocket.send(JSON.stringify({id,method,params}))});
  const secondEval=async expression=>(await secondSend('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true,userGesture:true})).result?.value;
  try{
   await secondSend('Network.enable');await secondSend('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
   await secondSend('Page.navigate',{url:base+'docx-editor/'});
   await until(()=>secondEval("!!document.querySelector('.ProseMirror')&&!!navigator.serviceWorker.controller"),10000);
   await secondEval("(async()=>{const dir=await navigator.storage.getDirectory();window.__shared=await dir.getFileHandle('multi-window.md');window.showOpenFilePicker=async()=>[window.__shared];window.showSaveFilePicker=async()=>window.__shared;return true})()");
   await secondEval("document.querySelector('#open').click()");
   await until(()=>secondEval("document.querySelector('#notice').textContent.includes('Document already open')"),10000);
   if(await secondEval("document.querySelector('#title').value!==''||document.querySelector('.ProseMirror').textContent!==''"))throw Error('Duplicate opened competing document');
   if(!await evaluate("document.querySelector('#state').textContent==='Unsaved'&&document.querySelector('.ProseMirror').textContent.includes('UNSAVED OWNER EDIT')"))throw Error('Duplicate changed unsaved owner');
   await secondEval("document.querySelector('#notice').textContent='';document.querySelector('#save').click()");
   await until(()=>secondEval("document.querySelector('#notice').textContent.includes('Document already open')"),10000);
   if(await secondEval("window.__shared.getFile().then(f=>f.text())")!=='Original window content.')throw Error('Duplicate Save overwrote owner file');
   // Switching the owner to a new document releases its file claim.
   await evaluate("document.querySelector('#commands').click()");
   await evaluate("[...document.querySelectorAll('#items button')].find(b=>b.textContent.includes('New document')).click()");
   await until(()=>evaluate("document.querySelector('#state').textContent==='New document'"),10000);
   await secondEval("document.querySelector('#open').click()");
   await until(()=>secondEval("document.querySelector('#state').textContent==='Opened local file'&&document.querySelector('#title').value==='multi-window'"),10000);
   console.log('Offline multi-window: duplicate open and Save blocked, unsaved owner preserved, released file reopens');
  }finally{secondSocket.close();await send('Target.closeTarget',{targetId:secondId})}
  // CDP closeTarget returns before the renderer has necessarily released its locks.
  await send('Page.bringToFront');
  await until(async()=>{const r=await send('Runtime.evaluate',{expression:"navigator.locks.query().then(s=>s.held.filter(l=>l.name.startsWith('testlab-doc-editor-open-v1:owner:')).length)",awaitPromise:true,returnByValue:true});return r.result.value===1},10000);
  // A closed owner releases its lifetime lock even without an explicit New command.
  await evaluate("document.querySelector('#open').click()");
  await until(()=>evaluate("document.querySelector('#state').textContent==='Opened local file'&&document.querySelector('#title').value==='multi-window'"),10000);
  console.log('Closed browser window ownership reclaimed');
  await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  console.log('Offline PWA: assembled app and shared UI load, native local DOCX save and reopen work without network');
  console.log('Chromium migration: old root worker retired, new gallery worker active, legacy URL preserves query/hash, editor and Home link resolve');
 }finally{
  await writeFile(join(root,'index.html'),oldIndex);await writeFile(join(root,'sw.js'),newWorker);
 }
}finally{socket?.close();chrome.kill();await delay(200);await rm(profile,{recursive:true,force:true,maxRetries:3})}
