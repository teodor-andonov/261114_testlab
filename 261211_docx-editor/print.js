import {serializeContent} from './editor.js';
// Print a clean model snapshot, never the decorated live editor DOM.
export function buildPrintDocument(doc){
 const content=serializeContent(doc);
 content.id='printDocument';content.className='print-document';content.setAttribute('aria-hidden','true');
 for(const table of content.querySelectorAll('table')){
   const first=table.querySelector('tbody > tr');
   if(first&&first.children.length&&[...first.children].every(c=>c.tagName==='TH'&&Number(c.getAttribute('rowspan')||1)===1)){
     const head=document.createElement('thead');head.append(first);table.insertBefore(head,table.querySelector('tbody'));
   }
 }
 return content;
}
export function installPrint(getDoc,notify=()=>{}){
 let stage=null,snapshot=null;
 function clear(){stage?.remove();stage=null;snapshot=null}
 function prepare(){
   const doc=getDoc();if(stage&&snapshot===doc)return stage;
   clear();stage=buildPrintDocument(doc);snapshot=doc;document.body.append(stage);return stage;
 }
 window.addEventListener('beforeprint',prepare);
 window.addEventListener('afterprint',clear);
 return async()=>{try{const root=prepare();await Promise.all([...root.querySelectorAll('img')].map(img=>img.decode().catch(()=>{})));window.print()}catch(e){clear();notify(e.message||String(e))}};
}
