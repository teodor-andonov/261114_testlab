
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
 const port=await until(async()=>{try{return (await readFile(join(profile,'DevToolsActivePort'),'utf8')).split('\n')[0]}catch{return null}},25000);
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
 // Long document, keyboard slash menu and selection/scroll stability in production UI.
 const initial=await evaluate("(()=>{const ed=document.querySelector('.ProseMirror');ed.focus();const r=document.createRange();r.selectNodeContents(ed);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);return true})()");
 for(let i=0;i<28;i++){await send('Input.insertText',{text:'A long line for scroll testing '+i});await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13})}
 await evaluate("window.scrollTo(0,document.body.scrollHeight)");
 await delay(150);
 const y=await evaluate("window.scrollY");
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'/',code:'Slash',windowsVirtualKeyCode:191,text:'/'});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'/',code:'Slash',windowsVirtualKeyCode:191});
 await until(()=>evaluate("!document.querySelector('#menu').hidden"),5000);
 await send('Input.insertText',{text:'Heading 2'});
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
 await until(()=>evaluate("document.querySelector('#menu').hidden"),5000);
 await delay(100);
 const resultUI=await evaluate("({y:window.scrollY,last:document.querySelector('.ProseMirror').lastElementChild.tagName,text:document.querySelector('.ProseMirror').lastElementChild.textContent})");
 if(Math.abs(resultUI.y-y)>40||resultUI.last!=='H2'||resultUI.text.includes('/'))throw Error('Slash selection/scroll regression: '+JSON.stringify({before:y,after:resultUI}));
 console.log('Production slash menu preserves scroll and transforms empty block');
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
 await delay(50);
 const beforeCancel=await evaluate("window.scrollY");
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'/',code:'Slash',windowsVirtualKeyCode:191,text:'/'});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'/',code:'Slash',windowsVirtualKeyCode:191});
 await until(()=>evaluate("!document.querySelector('#menu').hidden"),5000);
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
 await delay(100);
 const cancelled=await evaluate("({y:window.scrollY,text:document.querySelector('.ProseMirror').lastElementChild.textContent,focus:document.activeElement.classList.contains('ProseMirror')})");
 if(Math.abs(cancelled.y-beforeCancel)>40||cancelled.text.includes('/')||!cancelled.focus)throw Error('Slash dismissal regression: '+JSON.stringify(cancelled));
 console.log('Production slash dismissal restores focus without inserting marker');

 // Exercise rich-content controls in the production UI, not only model commands.
 await send('Input.dispatchKeyEvent',{type:'keyDown',key:'k',code:'KeyK',windowsVirtualKeyCode:75,modifiers:2});
 await send('Input.dispatchKeyEvent',{type:'keyUp',key:'k',code:'KeyK',windowsVirtualKeyCode:75,modifiers:2});
 await until(()=>evaluate("document.querySelector('#detail').open"),5000);
 await evaluate("(()=>{const fields=document.querySelectorAll('#detailFields input');fields[0].value='https://example.com';fields[1].value='Example link';document.querySelector('#detailForm').requestSubmit();return true})()");
 await until(()=>evaluate("!!document.querySelector('.ProseMirror a[href=\"https://example.com\"]')"),5000);
 console.log('Production link dialog inserts link');
 await evaluate("(()=>{const ed=document.querySelector('.ProseMirror'),p=ed.querySelector('p');ed.focus();const r=document.createRange();r.selectNodeContents(p);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);return true})()");
 await delay(100);
 await evaluate("(()=>{const d=new DataTransfer();const b=Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII='),c=>c.charCodeAt(0));d.items.add(new File([b],'pixel.png',{type:'image/png'}));document.querySelector('.ProseMirror').dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:d}));return true})()");
 await until(()=>evaluate("!!document.querySelector('.ProseMirror figure[data-image]')"),5000);
 await evaluate("document.querySelector('.ProseMirror figure[data-image]').click()");
 await until(()=>evaluate("!document.querySelector('#richBar').hidden&&!document.querySelector('[data-cmd=imageOptions]').hidden"),5000);
 await evaluate("document.querySelector('[data-cmd=imageOptions]').click()");
 await until(()=>evaluate("document.querySelector('#detail').open"),5000);
 await evaluate("(()=>{document.querySelector('#detailFields textarea').value='Image caption';document.querySelector('#detailFields input[type=number]').value='120';document.querySelector('#detailForm').requestSubmit();return true})()");
 await until(()=>evaluate("document.querySelector('.ProseMirror figure figcaption')?.textContent==='Image caption'"),5000);
 console.log('Production clipboard image and image properties dialog');
 await evaluate("(()=>{const ed=document.querySelector('.ProseMirror'),p=ed.querySelector('p');ed.focus();const r=document.createRange();r.selectNodeContents(p);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);return true})()");
 await delay(100);
 await evaluate("(()=>{const d=new DataTransfer();d.setData('text/plain','A\\tB\\nC\\tD');document.querySelector('.ProseMirror').dispatchEvent(new ClipboardEvent('paste',{bubbles:true,cancelable:true,clipboardData:d}));return true})()");
 await until(()=>evaluate("document.querySelectorAll('.ProseMirror table td').length===4"),5000);
 await evaluate("(()=>{const ed=document.querySelector('.ProseMirror'),p=ed.querySelector('td p');ed.focus();const r=document.createRange();r.selectNodeContents(p);r.collapse(false);const s=getSelection();s.removeAllRanges();s.addRange(r);return true})()");
 await until(()=>evaluate("!document.querySelector('#richBar').hidden&&!document.querySelector('[data-cmd=tableMenu]').hidden"),5000);
 await evaluate("document.querySelector('[data-cmd=tableMenu]').click()");
 await until(()=>evaluate("!document.querySelector('#menu').hidden"),5000);
 await evaluate("(()=>{const b=[...document.querySelectorAll('#items button')].find(b=>b.textContent.includes('Insert row below'));if(!b)return false;b.click();return true})()");
 await until(()=>evaluate("document.querySelectorAll('.ProseMirror table tr').length===3"),5000);
 console.log('Production spreadsheet paste and contextual table row insertion');

}finally{
 socket?.close();
 chrome.kill();
 await new Promise(resolve=>{if(chrome.exitCode!==null||chrome.signalCode!==null)resolve();else{chrome.once('exit',resolve);setTimeout(()=>{chrome.kill('SIGKILL');resolve()},3000).unref()}});
 await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
}
