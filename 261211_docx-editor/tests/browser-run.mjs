
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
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
 const port=await until(async()=>{try{return (await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]}catch{return null}},15000);
 const target=await until(async()=>{try{return (await (await fetch('http://127.0.0.1:'+port+'/json/list')).json()).find(x=>x.type==='page')}catch{return null}});
 socket=new WebSocket(target.webSocketDebuggerUrl);
 await new Promise((resolve,reject)=>{socket.addEventListener('open',resolve,{once:true});socket.addEventListener('error',reject,{once:true})});
 let id=0;
 const pending=new Map();
 socket.addEventListener('message',event=>{const msg=JSON.parse(event.data);const p=pending.get(msg.id);if(p){pending.delete(msg.id);msg.error?p.reject(Error(msg.error.message)):p.resolve(msg.result)}});
 function send(method,params={}){return new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params}))})}
 async function evaluate(expression){const r=await send('Runtime.evaluate',{expression,returnByValue:true});return r.result?.value}
 await send('Page.navigate',{url:new URL('browser.html',base).href});
 let result;
 try{
   result=await until(()=>evaluate("document.body?.dataset.testResult || ''"));
 }finally{console.log(await evaluate("document.querySelector('output')?.textContent || document.body?.innerText || ''"))}
 if(result!=='pass')throw Error('Chromium document-model checks failed: '+result);
 await send('Page.navigate',{url:base});
 await until(()=>evaluate("!!document.querySelector('.ProseMirror')"));
 console.log('Production entry point rendered');
}finally{
 socket?.close();
 chrome.kill();
 await new Promise(resolve=>{if(chrome.exitCode!==null||chrome.signalCode!==null)resolve();else{chrome.once('exit',resolve);setTimeout(()=>{chrome.kill('SIGKILL');resolve()},3000).unref()}});
 await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}
