
import {schema,parseContent,serializeContent,formatting,stateFor,mountEditor} from './editor.js';
import {BlockSelection,selectedBlocks,selectBlock,moveBlocks,duplicateBlocks,deleteBlocks,copyBlocks,asTextSelection,revealSection,installBlockControls,toggleSection} from './blocks.js';
import {createCommands} from './commands.js';
import {readPackage,makeParts,overwriteAssessment,exportPackage,parseDoc} from './docx.js';
import {pickOpen,pickSave,docxName,writeFile,chooseDestination} from './files.js';
import 'prosemirror-tables/style/tables.css';
const $=id=>document.getElementById(id),mount=$('editor'),title=$('title'),menu=$('menu'),format=$('format'),search=$('search');
const registry=createCommands();
let view,dirty=false,handle=null,baseline=null,assessment={safe:true},originalName='',busy=false,noticeTimer,mode='',slash=null,active=0,visible=[],scrollAtMenu=0,menuBookmark=null,holdScroll=false,blockControls;
function tell(s){$('notice').textContent=s;$('notice').hidden=false;clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$('notice').hidden=true,9000)}
function status(s){$('state').textContent=s}
function refresh(mark=false){
  if(mark){dirty=true;status(assessment.safe?'Unsaved':'Unsaved · copy only')}
  $('crumb').textContent=title.value.trim()||'Untitled';
  const txt=view.state.doc.textBetween(0,view.state.doc.content.size,' ').trim();
  $('count').textContent=(txt?txt.split(/\s+/).length:0)+' words';
  const nav=$('headings');nav.replaceChildren();
  for(const h of view.dom.querySelectorAll('h1,h2,h3,h4,h5,h6')){
    const b=document.createElement('button');b.textContent=[...h.childNodes].filter(n=>!(n.nodeType===1&&n.classList.contains('section-toggle'))).map(n=>n.textContent).join('')||'Untitled heading';b.style.paddingLeft=(8+(Number(h.tagName[1])-1)*12)+'px';
    b.onclick=()=>{try{revealSection(view,view.posAtDOM(h,0)-1)}catch{}h.scrollIntoView({behavior:'smooth',block:'center'});$('outline').classList.remove('show')};nav.append(b)
  }
  if(!nav.children.length){const x=document.createElement('div');x.className='empty';x.textContent='Headings appear here';nav.append(x)}
}
function clean(s){dirty=false;status(s);refresh()}
function canReplace(){return !dirty||confirm('Discard unsaved changes? Save a copy first if needed.')}
function guard(fn){return async(...args)=>{if(busy)return;busy=true;try{await fn(...args)}catch(e){if(e.name!=='AbortError')tell(e.message||String(e))}finally{busy=false}}}
function reset(doc,name,newHandle=null,bytes=null,check={safe:true},sourceName=''){
  hideMenu();blockControls?.hide();view.updateState(stateFor(doc,registry));title.value=name;handle=newHandle;baseline=bytes;assessment=check;originalName=sourceName||newHandle?.name||'';
  clean(check.safe?(newHandle?'Opened local file':'New document'):'Copy only');refresh();
}
function fresh(){if(busy||!canReplace())return;reset(schema.topNodeType.createAndFill(),'Untitled');view.focus()}
function apply(id){const fn=formatting[id];if(!fn)return false;if(!['undo','redo'].includes(id))asTextSelection(view);const ok=fn(view.state,view.dispatch,view);view.focus();format.hidden=true;return ok}
const blockDefs=[['p','Text','¶','Plain paragraph'],['h1','Heading 1','H1','Large heading'],['h2','Heading 2','H2','Section heading'],['h3','Heading 3','H3','Subheading'],['h4','Heading 4','H4','Subheading'],['h5','Heading 5','H5','Subheading'],['h6','Heading 6','H6','Subheading'],['bullet','Bulleted list','•','Unordered list'],['number','Numbered list','1.','Ordered list'],['checklist','Checklist','☐','Task list'],['divider','Divider','—','Horizontal rule'],['codeBlock','Code block','<>','Monospace block'],['quote','Quote','“','Indented quote'],['table','Table','▦','Two columns']];
const markDefs=[['bold','Bold','B','Mod-b'],['italic','Italic','I','Mod-i'],['underline','Underline','U','Mod-u'],['strikeThrough','Strikethrough','S',null],['highlight','Highlight','▧',null],['inlineCode','Inline code','<>',null],['superscript','Superscript','x²',null],['subscript','Subscript','x₂',null]];
for(const [id,label,glyph,detail] of blockDefs)registry.add({id,label,glyph,detail,group:'block',run:()=>apply(id)});
for(const [id,label,glyph,key] of markDefs)registry.add({id,label,glyph,key,group:'mark',run:()=>apply(id)});
for(const c of [
  {id:'selectBlock',label:'Select block',glyph:'□',run:()=>{const r=selectedBlocks(view.state)[0];if(r)selectBlock(view,r.index)}},
  {id:'moveUp',label:'Move block up',glyph:'↑',key:'Mod-Alt-ArrowUp',run:()=>{const r=selectedBlocks(view.state)[0];if(r)moveBlocks(view.state,view.dispatch,r.index-1)}},
  {id:'moveDown',label:'Move block down',glyph:'↓',key:'Mod-Alt-ArrowDown',run:()=>{const r=selectedBlocks(view.state).at(-1);if(r)moveBlocks(view.state,view.dispatch,r.index+2)}},
  {id:'duplicateBlock',label:'Duplicate block',glyph:'⧉',run:()=>duplicateBlocks(view.state,view.dispatch)},
  {id:'copyBlock',label:'Copy block',glyph:'▤',run:()=>copyBlocks(view).then(()=>tell('Block copied')).catch(e=>tell(e.message))},
  {id:'deleteBlock',label:'Delete block',glyph:'×',run:()=>deleteBlocks(view.state,view.dispatch)},
  {id:'indent',label:'Indent',glyph:'→',run:()=>apply('indent')},
  {id:'outdent',label:'Outdent',glyph:'←',run:()=>apply('outdent')},
  {id:'collapse',label:'Collapse / expand section',glyph:'⌄',run:()=>{const r=selectedBlocks(view.state)[0];if(r)toggleSection(view,r.from)}}
])registry.add({...c,group:'blockAction'});
const openFile=guard(async(file,newHandle=null)=>{
  if(!file||!canReplace())return;
  const before=view.state.doc, beforeTitle=title.value;
  const bytes=await file.arrayBuffer(),pkg=await readPackage(bytes),doc=parseContent(pkg.fragment);
  if((before!==view.state.doc||beforeTitle!==title.value)&&!canReplace())return;
  const check=overwriteAssessment(pkg,makeParts(serializeContent(doc)));
  reset(doc,file.name.replace(/\.docx$/i,''),newHandle,bytes,check,file.name);
  if(!newHandle&&check.safe)clean('Opened copy');
  if(!check.safe)tell('This Word file includes XML or package parts outside the verified subset. Editing is available, but save a separate copy.');
});
async function requestOpen(){
  if(busy)return;
  try{
    if(!globalThis.showOpenFilePicker){$('file').click();return}
    const picked=await pickOpen();if(picked)await openFile(picked.file,picked.handle);
  }catch(e){if(e.name==='AbortError')return;if(e.name==='SecurityError'||e.name==='NotSupportedError')$('file').click();else tell(e.message)}
}
function download(blob,name){
  const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  tell('Download requested. The browser controls the destination; the editor cannot verify that it was written.');
}
function checkedParts(){
  const parts=makeParts(serializeContent(view.state.doc));
  const reconstructed=parseContent(parseDoc(new Map(Object.entries(parts))));
  if(!view.state.doc.eq(reconstructed))throw Error('This document structure cannot yet round-trip through DOCX. Simplify it before saving.');
  return parts;
}
const saveDoc=guard(async(as=false)=>{
  const copyOnly=!assessment.safe;
  const detached=!!baseline&&!handle;
  const name=docxName(title.value+(copyOnly||detached?' copy':''));
  const revision=view.state.doc,revisionTitle=title.value;
  const parts=checkedParts(),blob=exportPackage(parts);
  let target=handle;
  if(as||!target||copyOnly){
    if(copyOnly&&!confirm('This document contains unsupported Word features. Save an editable copy instead? The original will remain unchanged.'))return;
    target=await pickSave(name);
    if(!target){
      if(globalThis.showSaveFilePicker)return;
      if(!confirm('Download a separate DOCX copy? Do not replace the original file.'))return;
      download(blob,name);return;
    }
  }
  // Dropped/input files have no native handle, so avoid silently writing the
  // original name when the original cannot be identified using isSameEntry.
  if(detached&&target.name.toLowerCase()===originalName.toLowerCase())throw Error('Choose a different filename for the copy.');
  const expected=await chooseDestination(target,handle,assessment,baseline);
  await writeFile(target,blob,expected);
  handle=target;baseline=await blob.arrayBuffer();assessment={safe:true};originalName=target.name;
  if(revision===view.state.doc&&revisionTitle===title.value)clean('Saved');
  else{dirty=true;status('Unsaved')}
  tell('Saved '+originalName);
});
for(const c of [
  {id:'new',label:'New document',glyph:'+',run:fresh},
  {id:'open',label:'Open DOCX',glyph:'↗',key:'Mod-o',run:requestOpen},
  {id:'save',label:'Save DOCX',glyph:'↓',key:'Mod-s',run:()=>saveDoc()},
  {id:'saveAs',label:'Save As',glyph:'↘',key:'Mod-Shift-s',run:()=>saveDoc(true)},
  {id:'undo',label:'Undo',glyph:'↶',key:'Mod-z',run:()=>apply('undo')},
  {id:'redo',label:'Redo',glyph:'↷',key:'Mod-Shift-z',run:()=>apply('redo')},
  {id:'commands',label:'Command palette',glyph:'…',key:'Mod-p',run:()=>showMenu('all')},
  {id:'about',label:'About',glyph:'?',run:()=>$('help').showModal()}
])registry.add({...c,group:'action'});
function slashTrigger(v){return !v.composing&&menu.hidden&&v.state.selection.empty&&v.state.selection.$from.parent.type===schema.nodes.paragraph&&v.state.selection.$from.parent.content.size===0}
const seed=mount.cloneNode(true);mount.replaceChildren();view=mountEditor(mount,parseContent(seed),registry,(changed)=>{refresh(changed);updateFormat()},{handleKeyDown(v,e){if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&slashTrigger(v)){e.preventDefault();showMenu('slash',v.coordsAtPos(v.state.selection.from));return true}return false},handleTextInput(v,from,to,text){if(text==='/'&&from===to&&slashTrigger(v)){v.dispatch(v.state.tr.setMeta('addToHistory',false));showMenu('slash',v.coordsAtPos(from));return true}return false},handleScrollToSelection:()=>holdScroll});
blockControls=installBlockControls(view,{onMenu:rect=>showMenu('blockAction',rect),onInsert:()=>showMenu('slash',view.coordsAtPos(view.state.selection.from)),onError:tell});
function hideMenu(){menu.hidden=true;slash=null;menuBookmark=null}
function showMenu(next,rect=null){
  mode=next;scrollAtMenu=window.scrollY;menuBookmark=view.state.selection.getBookmark();format.hidden=true;menu.hidden=false;search.value='';active=0;renderMenu();
  const x=rect?.left??innerWidth-290,y=rect?.bottom??55;
  menu.style.left=Math.max(8,Math.min(x,innerWidth-menu.offsetWidth-8))+'px';
  menu.style.top=Math.max(8,Math.min(y+8,innerHeight-menu.offsetHeight-8))+'px';search.focus({preventScroll:true});
}
function renderMenu(){
  const q=search.value.toLowerCase();
  visible=(mode==='slash'?registry.list('block'):mode==='blockAction'?[...registry.list('blockAction'),...registry.list('block')]:registry.list()).filter(c=>(c.label+' '+(c.detail||'')).toLowerCase().includes(q));
  active=Math.min(active,Math.max(0,visible.length-1));$('items').replaceChildren();
  visible.forEach((c,i)=>{const b=document.createElement('button');b.className=i===active?'active':'';const icon=document.createElement('span');icon.className='glyph';icon.textContent=c.glyph;const label=document.createElement('span');label.textContent=c.label;b.append(icon,label);b.onclick=()=>choose(i);$('items').append(b)});
  if(!visible.length)$('items').textContent='No commands';
}
function restoreMenuSelection(){
  const bookmark=menuBookmark,y=scrollAtMenu;
  hideMenu();holdScroll=true;
  if(bookmark)try{view.dispatch(view.state.tr.setSelection(bookmark.resolve(view.state.doc)).setMeta('addToHistory',false))}catch{}
  view.focus();window.scrollTo(0,y);
  return ()=>{window.scrollTo(0,y);requestAnimationFrame(()=>{window.scrollTo(0,y);holdScroll=false})};
}
function choose(i){
  const c=visible[i];if(!c)return;
  const preserve=mode==='slash'||mode==='blockAction';
  if(preserve){const restore=restoreMenuSelection();try{registry.run(c.id)}finally{restore()}}
  else{hideMenu();registry.run(c.id)}
}
search.oninput=()=>{active=0;renderMenu()};
search.onkeydown=e=>{
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();active=(active+(e.key==='ArrowDown'?1:-1)+visible.length)%Math.max(1,visible.length);renderMenu();$('items').children[active]?.scrollIntoView({block:'nearest'})}
  else if(e.key==='Enter'){e.preventDefault();choose(active)}
  else if(e.key==='Escape'){restoreMenuSelection()()}
};
function updateFormat(){
  if(!view||!menu.hidden||view.state.selection instanceof BlockSelection||view.state.selection.empty||!view.hasFocus()){format.hidden=true;return}
  const {from,to}=view.state.selection;const a=view.coordsAtPos(from),b=view.coordsAtPos(to);
  format.hidden=false;format.style.left=Math.max(8,Math.min((a.left+b.right-format.offsetWidth)/2,innerWidth-format.offsetWidth-8))+'px';
  format.style.top=(a.top>48?a.top-format.offsetHeight-8:b.bottom+8)+'px';
}
document.addEventListener('selectionchange',updateFormat);
format.onmousedown=e=>e.preventDefault();format.onclick=e=>{const b=e.target.closest('button');if(b)registry.run(b.dataset.cmd==='formatBlock'?b.dataset.val:b.dataset.cmd)};
document.addEventListener('pointerdown',e=>{if(!menu.hidden&&!menu.contains(e.target)&&!$('commands').contains(e.target))hideMenu();if(!format.contains(e.target)&&!view.dom.contains(e.target))format.hidden=true});
document.addEventListener('keydown',e=>{
  if(view.dom.contains(e.target)||!(e.ctrlKey||e.metaKey))return;
  const keys={'o':'open','s':e.shiftKey?'saveAs':'save','p':'commands'},id=keys[e.key.toLowerCase()];
  if(id){e.preventDefault();registry.run(id)}
});
title.oninput=()=>refresh(true);
$('commands').onclick=()=>registry.run('commands');$('open').onclick=()=>registry.run('open');$('save').onclick=()=>registry.run('save');$('outlineToggle').onclick=()=>$('outline').classList.toggle('show');
$('file').onchange=()=>{const f=$('file').files[0];$('file').value='';if(f)openFile(f)};
document.addEventListener('dragover',e=>{if([...e.dataTransfer.types].includes('Files'))e.preventDefault()});
document.addEventListener('drop',e=>{const f=e.dataTransfer.files[0];if(f){e.preventDefault();if(!/\.docx$/i.test(f.name)){tell('Choose a .docx file.');return}const item=e.dataTransfer.items?.[0];if(item?.getAsFileSystemHandle){item.getAsFileSystemHandle().then(h=>openFile(f,h?.kind==='file'?h:null)).catch(()=>openFile(f))}else openFile(f)}});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
refresh();
