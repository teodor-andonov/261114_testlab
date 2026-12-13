
import {spawn} from 'node:child_process';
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
    const result=await fn();if(result)return result;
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
 socket.addEventListener('message',event=>{const msg=JSON.parse(event.data);const p=pending.get(msg.id);if(p){pending.delete(msg.id);msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result)}});
 function send(method,params={}){return new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params}))})}
 async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true});return r.result?.value}

 // Install a representative previous root worker, then serve the migrated site.
 const root=process.argv[4]||'dist', oldIndex=await readFile(join(root,'index.html')),newWorker=await readFile(join(root,'sw.js'));
 try {
  await writeFile(join(root,'index.html'),'<title>Old gallery</title><script>navigator.serviceWorker.register("./sw.js")</script>');
  await writeFile(join(root,'sw.js'),"self.addEventListener('install',e=>e.waitUntil(caches.open('testlab-gallery-v8')));self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));");
  await send('Page.navigate',{url:base});
  await until(()=>evaluate("!!navigator.serviceWorker.controller"),10000);
  await writeFile(join(root,'index.html'),oldIndex);
  await writeFile(join(root,'sw.js'),newWorker);
  await send('Runtime.evaluate',{expression:"navigator.serviceWorker.getRegistration().then(r=>r.update())",awaitPromise:true});
  await send('Page.navigate',{url:'about:blank'});
  await delay(800);
  await send('Page.navigate',{url:base+'?legacy=1#old'});
  await until(()=>evaluate("location.pathname.endsWith('/apps/')&&location.search==='?legacy=1'&&location.hash==='#old'"),15000);
  await until(()=>evaluate("navigator.serviceWorker.controller?.scriptURL.endsWith('/apps/sw.js')"),15000);
  const registrations=await send('Runtime.evaluate',{expression:"navigator.serviceWorker.getRegistrations().then(rs=>rs.map(r=>r.scope))",awaitPromise:true,returnByValue:true});
  if(registrations.result.value.some(s=>s===base))throw Error('Legacy root worker still registered '+JSON.stringify(registrations.result.value));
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
  await until(()=>evaluate("document.querySelector('#state').textContent==='Opened local file'"),10000);
  await send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
  console.log('Offline PWA: assembled app and shared UI load, native local DOCX save and reopen work without network');
  console.log('Chromium migration: old root worker retired, new gallery worker active, legacy URL preserves query/hash, editor and Home link resolve');
 }finally{
  await writeFile(join(root,'index.html'),oldIndex);await writeFile(join(root,'sw.js'),newWorker);
 }
}finally{socket?.close();chrome.kill();await delay(200);await rm(profile,{recursive:true,force:true,maxRetries:3})}
