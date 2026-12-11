import {Plugin,PluginKey,Selection,TextSelection,NodeSelection} from 'prosemirror-state';
import {Decoration,DecorationSet} from 'prosemirror-view';
import {Fragment,DOMSerializer} from 'prosemirror-model';
import {closeHistory} from 'prosemirror-history';
export const blocksKey=new PluginKey('testlab-blocks');
export function topBlocks(doc){
  const rows=[];doc.forEach((node,from,index)=>rows.push({node,from,to:from+node.nodeSize,index}));return rows;
}
const listNames=new Set(['bullet_list','ordered_list','task_list']);
function childrenOf(doc,parentPos=null){
  const parent=parentPos===null?doc:doc.nodeAt(parentPos),start=parentPos===null?0:parentPos+1;
  if(!parent)return [];
  const rows=[];parent.forEach((node,offset,index)=>rows.push({node,from:start+offset,to:start+offset+node.nodeSize,index,parentPos}));
  return rows;
}
export function listScope(doc,from,to=from){
  // The innermost common list owns independently editable list-item blocks.
  const a=doc.resolve(Math.min(from,doc.content.size)),b=doc.resolve(Math.min(to,doc.content.size));
  for(let d=a.depth;d>0;d--){
    if(!listNames.has(a.node(d).type.name))continue;
    if(to<=a.end(d)&&from>=a.start(d))return a.before(d);
  }
  return null;
}
export function rowsFor(doc,from,to=from){return childrenOf(doc,listScope(doc,from,to))}
function boundary(doc,pos,side){
  const rows=rowsFor(doc,pos,pos);
  if(pos<=0)return 0;if(pos>=doc.content.size)return doc.content.size;
  const r=rows.find(x=>x.from<=pos&&pos<x.to);
  return r?(pos===r.from||side<0?r.from:r.to):pos;
}
export class BlockSelection extends Selection{
  constructor($anchor,$head){super($anchor,$head);this.visible=false}
  static create(doc,anchor,head){return new BlockSelection(doc.resolve(anchor),doc.resolve(head))}
  eq(other){return other instanceof BlockSelection&&other.anchor===this.anchor&&other.head===this.head}
  map(doc,mapping){
    const a=mapping.map(this.from,1),b=mapping.map(this.to,-1);
    if(a>=b)return Selection.near(doc.resolve(Math.min(a,doc.content.size)),1);
    return rangeSelection(doc,a,b,this.anchor>this.head);
  }
  toJSON(){return {type:'testlab-blocks',anchor:this.anchor,head:this.head}}
  static fromJSON(doc,json){return BlockSelection.create(doc,json.anchor,json.head)}
  getBookmark(){
    const make=(a,b)=>({map:m=>make(m.map(a,1),m.map(b,-1)),resolve:doc=>a!==b?rangeSelection(doc,Math.min(a,b),Math.max(a,b),a>b):Selection.near(doc.resolve(Math.min(a,doc.content.size)))});
    return make(this.anchor,this.head);
  }
}
Selection.jsonID('testlab-blocks',BlockSelection);
function rangeSelection(doc,from,to,reverse=false){
  const rows=rowsFor(doc,from,to),selected=rows.filter(r=>r.to>from&&r.from<to);
  if(!selected.length)return Selection.near(doc.resolve(Math.min(from,doc.content.size)));
  const a=selected[0].from,b=selected.at(-1).to;
  return BlockSelection.create(doc,reverse?b:a,reverse?a:b);
}
export function selectedBlocks(state){
  const {from,to}=state.selection,rows=rowsFor(state.doc,from,to);
  if(from===to){
    const r=rows.find(x=>x.from<=from&&from<x.to)||rows.at(-1);return r?[r]:[];
  }
  return rows.filter(r=>r.to>from&&r.from<to);
}
export function selectRow(view,row,extend=false){
  if(!row)return false;
  let a=row.from,b=row.to;
  if(extend&&view.state.selection instanceof BlockSelection){
    a=Math.min(a,view.state.selection.from);b=Math.max(b,view.state.selection.to);
  }
  view.dispatch(view.state.tr.setSelection(rangeSelection(view.state.doc,a,b)).setMeta('addToHistory',false));return true;
}
export function selectBlock(view,index,extend=false){
  return selectRow(view,topBlocks(view.state.doc)[index],extend);
}
function selectInserted(tr,pos,size){return tr.setSelection(BlockSelection.create(tr.doc,pos,pos+size))}
function restoreMovedSelection(tr,state,from,pos,size){
  if(state.selection instanceof BlockSelection)return selectInserted(tr,pos,size);
  const a=pos+state.selection.anchor-from,b=pos+state.selection.head-from;
  if(state.selection instanceof NodeSelection)return tr.setSelection(NodeSelection.create(tr.doc,pos));
  try{return tr.setSelection(TextSelection.create(tr.doc,a,b))}catch{return tr.setSelection(Selection.near(tr.doc.resolve(pos+1)))}
}
export function moveBlocks(state,dispatch,targetIndex){
  const selected=selectedBlocks(state);if(!selected.length)return false;
  const first=selected[0],last=selected.at(-1),rows=childrenOf(state.doc,first.parentPos??null);
  if(targetIndex<0||targetIndex>rows.length||targetIndex>=first.index&&targetIndex<=last.index+1)return false;
  if(dispatch){
    const target=rows[targetIndex]?.from??rows.at(-1).to;
    const content=Fragment.fromArray(selected.map(r=>r.node)),tr=closeHistory(state.tr);
    tr.delete(first.from,last.to);const pos=tr.mapping.map(target,target<first.from?-1:1);tr.insert(pos,content);
    dispatch(restoreMovedSelection(tr,state,first.from,pos,content.size));
  }return true;
}
export function moveLine(view,direction){
  const rows=selectedBlocks(view.state);if(!rows.length)return false;
  return moveBlocks(view.state,view.dispatch,direction<0?rows[0].index-1:rows.at(-1).index+2);
}
export function duplicateBlocks(state,dispatch){
  const selected=selectedBlocks(state);if(!selected.length)return false;
  if(dispatch){const content=Fragment.fromArray(selected.map(r=>r.node)),pos=selected.at(-1).to,tr=closeHistory(state.tr).insert(pos,content);dispatch(selectInserted(tr,pos,content.size))}
  return true;
}
export function deleteBlocks(state,dispatch){
  const selected=selectedBlocks(state);if(!selected.length)return false;
  if(dispatch){
    const first=selected[0],last=selected.at(-1),parent=first.parentPos===null||first.parentPos===undefined?null:state.doc.nodeAt(first.parentPos);
    const removeList=parent&&selected.length===parent.childCount;
    const from=removeList?first.parentPos:first.from,to=removeList?from+parent.nodeSize:last.to;
    const tr=closeHistory(state.tr).delete(from,to);
    if(!tr.doc.childCount)tr.insert(0,state.schema.nodes.paragraph.create());
    tr.setSelection(Selection.near(tr.doc.resolve(Math.min(from,tr.doc.content.size)),1));dispatch(tr)
  }return true;
}
export function insertBlockAfter(view,index){
  const rows=topBlocks(view.state.doc),pos=rows[index]?.to??view.state.doc.content.size;
  return insertAfterRow(view,{to:pos,parentPos:null});
}
function insertAfterRow(view,row){
  const pos=row.to,s=view.state.schema,tr=closeHistory(view.state.tr);
  const node=row.parentPos!==null&&row.parentPos!==undefined?s.nodes.list_item.createAndFill():s.nodes.paragraph.create();
  tr.insert(pos,node);tr.setSelection(TextSelection.create(tr.doc,pos+(node.type.name==='list_item'?2:1)));view.dispatch(tr);return tr.selection.from;
}
export function asTextSelection(view){
  const s=view.state.selection;if(!(s instanceof BlockSelection))return;
  const a=Selection.findFrom(view.state.doc.resolve(s.from),1,true),b=Selection.findFrom(view.state.doc.resolve(s.to),-1,true);
  if(a&&b&&a.from<=b.to&&a.from<=s.to&&b.to>=s.from)view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,a.from,b.to)).setMeta('addToHistory',false));
}
export async function copyBlocks(view){
  const rows=selectedBlocks(view.state);if(!rows.length)return false;
  let content=Fragment.fromArray(rows.map(r=>r.node));
  if(rows[0].parentPos!==null&&rows[0].parentPos!==undefined){const p=view.state.doc.nodeAt(rows[0].parentPos);content=Fragment.from(p.copy(content))}
  const box=document.createElement('div');box.append(DOMSerializer.fromSchema(view.state.schema).serializeFragment(content));
  const text=rows.map(r=>r.node.textBetween(0,r.node.content.size,'\n')).join('\n');
  if(navigator.clipboard?.write&&globalThis.ClipboardItem){
    await navigator.clipboard.write([new ClipboardItem({'text/plain':new Blob([text],{type:'text/plain'}),'text/html':new Blob([box.innerHTML],{type:'text/html'})})]);
  }else if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(text);
  else throw Error('Clipboard access unavailable');
  return true;
}
function sectionEnd(rows,index){
  const level=rows[index].node.attrs.level;
  for(let i=index+1;i<rows.length;i++)if(rows[i].node.type.name==='heading'&&rows[i].node.attrs.level<=level)return rows[i].from;
  return rows.at(-1).to;
}
export function collapsedAt(state,pos){return blocksKey.getState(state)?.has(pos)||false}
export function toggleSection(view,pos){
  const rows=topBlocks(view.state.doc),i=rows.findIndex(r=>r.from===pos&&r.node.type.name==='heading');if(i<0)return false;
  const closing=!collapsedAt(view.state,pos),end=sectionEnd(rows,i);
  let tr=view.state.tr.setMeta(blocksKey,{toggle:pos}).setMeta('addToHistory',false);
  if(closing&&view.state.selection.to>rows[i].to&&view.state.selection.from<end)tr=tr.setSelection(TextSelection.create(tr.doc,rows[i].to-1));
  view.dispatch(tr);return true;
}
export function revealSection(view,pos){
  const rows=topBlocks(view.state.doc),set=blocksKey.getState(view.state);
  const hidden=[...set].filter(p=>{const i=rows.findIndex(r=>r.from===p);return i>=0&&pos>=rows[i].to&&pos<sectionEnd(rows,i)});
  if(hidden.length)view.dispatch(view.state.tr.setMeta(blocksKey,{remove:hidden}).setMeta('addToHistory',false));
}
export function toggleTask(view,pos){
  const node=view.state.doc.nodeAt(pos);
  if(!node||node.type.name!=='list_item')return false;
  const $pos=view.state.doc.resolve(pos);
  if($pos.parent.type.name!=='task_list')return false;
  view.dispatch(closeHistory(view.state.tr).setNodeMarkup(pos,null,{...node.attrs,checked:!node.attrs.checked}));return true;
}
function widgetButton(label,text,className,onClick){
  const b=document.createElement('button');b.type='button';b.className=className;b.textContent=text;b.setAttribute('aria-label',label);b.title=label;b.contentEditable='false';
  b.addEventListener('mousedown',e=>e.preventDefault());
  b.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();onClick()});return b;
}
function decorations(state){
  const rows=topBlocks(state.doc),collapsed=blocksKey.getState(state),decos=[];
  const selected=state.selection instanceof BlockSelection?selectedBlocks(state):[];
  let hideUntil=-1;
  for(const r of rows){
    const hidden=r.from<hideUntil;
    const classes=[];
    if(hidden)classes.push('block-collapsed');
    if(selected.some(x=>x.from===r.from))classes.push('block-selected');
    if(classes.length)decos.push(Decoration.node(r.from,r.to,{class:classes.join(' ')}));
    if(!hidden&&r.node.type.name==='heading'){
      const closed=collapsed.has(r.from),end=sectionEnd(rows,r.index);
      if(end>r.to){
        decos.push(Decoration.widget(r.from+1,(view,getPos)=>{const b=widgetButton(closed?'Expand section':'Collapse section',closed?'›':'⌄','section-toggle',()=>toggleSection(view,getPos()-1));b.setAttribute('aria-expanded',String(!closed));return b},{side:-1,key:'heading-'+r.from+'-'+closed,ignoreSelection:true}));
        if(closed)hideUntil=end;
      }
    }
  }
  state.doc.descendants((node,pos,parent)=>{
    if(node.type.name==='list_item'&&selected.some(r=>r.from===pos))decos.push(Decoration.node(pos,pos+node.nodeSize,{class:'block-selected'}));
    if(node.type.name==='list_item'&&parent?.type.name==='task_list'){
      decos.push(Decoration.widget(pos+2,(view,getPos)=>{
        const b=widgetButton(node.attrs.checked?'Mark incomplete':'Mark complete',node.attrs.checked?'✓':'','task-toggle',()=>toggleTask(view,getPos()-2));b.setAttribute('role','checkbox');b.setAttribute('aria-checked',String(node.attrs.checked));return b;
      },{side:-1,key:'task-'+pos+'-'+node.attrs.checked,ignoreSelection:true}));
      if(node.attrs.checked)decos.push(Decoration.node(pos,pos+node.nodeSize,{class:'task-done'}));
    }
  });
  return DecorationSet.create(state.doc,decos);
}
export function blockPlugin(){
  return new Plugin({
    key:blocksKey,state:{init:()=>new Set(),apply(tr,old){
      const next=new Set();
      for(const pos of old){const p=tr.mapping.mapResult(pos,1);if(!p.deleted&&tr.doc.nodeAt(p.pos)?.type.name==='heading')next.add(p.pos)}
      const meta=tr.getMeta(blocksKey);
      if(meta?.toggle!==undefined){if(next.has(meta.toggle))next.delete(meta.toggle);else next.add(meta.toggle)}
      for(const p of meta?.remove||[])next.delete(p);
      return next;
    }},
    props:{decorations,handleKeyDown(view,event){
      if(view.state.selection instanceof BlockSelection){
        if(event.key==='Escape'){asTextSelection(view);return true}
        if(event.key==='Backspace'||event.key==='Delete')return deleteBlocks(view.state,view.dispatch);
        if(event.key==='ArrowDown'||event.key==='ArrowUp'){
          const s=selectedBlocks(view.state),idx=event.key==='ArrowDown'?s.at(-1).index+1:s[0].index-1;
          const rows=childrenOf(view.state.doc,s[0]?.parentPos??null);if(idx>=0&&idx<rows.length){selectRow(view,rows[idx],event.shiftKey);return true}
        }
      }
      return false;
    }}
  });
}
export function installBlockControls(view,{onMenu,onInsert,onError}){
  const panel=document.createElement('div');panel.className='block-tools';panel.hidden=true;
  const grip=document.createElement('button');grip.type='button';grip.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="9" cy="5" r="1"/><circle cx="15" cy="5" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="19" r="1"/><circle cx="15" cy="19" r="1"/></svg>';grip.title='Select or drag block';grip.setAttribute('aria-label',grip.title);grip.draggable=true;
  panel.append(grip);document.body.append(panel);
  let row=null,drag=false,dropIndex=null,line=null,range=null,hover=false;
  function logicalRows(){
    const result=[];
    function visit(parent,parentPos=null){
      for(const r of childrenOf(view.state.doc,parentPos)){
        if(listNames.has(r.node.type.name)){visit(r.node,r.from);continue}
        result.push(r);
        if(r.node.type.name==='list_item')r.node.forEach((n,offset)=>{if(listNames.has(n.type.name))visit(n,r.from+1+offset)});
      }
    }
    visit(view.state.doc);return result;
  }
  function anchor(r){const el=view.nodeDOM(r.from);return r.node.type.name==='list_item'?el?.firstElementChild||el:el}
  function locate(target){
    const li=target?.closest?.('li');
    if(li&&view.dom.contains(li))return logicalRows().find(r=>r.node.type.name==='list_item'&&view.nodeDOM(r.from)===li);
    const el=target?.closest?.('.ProseMirror > *');if(!el||el.parentElement!==view.dom)return null;
    return logicalRows().find(r=>r.parentPos===null&&view.nodeDOM(r.from)===el);
  }
  function nearest(y){
    const candidates=logicalRows().map(r=>({r,rect:anchor(r)?.getBoundingClientRect?.()})).filter(x=>x.rect?.height);
    return candidates.sort((a,b)=>Math.abs(y-(a.rect.top+a.rect.height/2))-Math.abs(y-(b.rect.top+b.rect.height/2)))[0]?.r;
  }
  function show(r){
    const el=r&&anchor(r);if(!el?.getBoundingClientRect){panel.hidden=true;return}
    const rect=el.getBoundingClientRect();if(rect.height===0||rect.bottom<50||rect.top>innerHeight-20){panel.hidden=true;return}
    row=r;panel.hidden=false;
    const left=r.node.type.name==='heading'?rect.left-42:r.node.type.name==='list_item'?rect.left-44:rect.left-23;
    panel.style.left=Math.max(1,left)+'px';panel.style.top=Math.max(48,rect.top+Math.min(2,rect.height/4))+'px';
  }
  function current(){if(hover||drag||range)return;const r=selectedBlocks(view.state)[0];if(r)show(r)}
  view.dom.addEventListener('pointermove',e=>{if(drag||range)return;hover=true;const r=locate(e.target)||nearest(e.clientY);if(r)show(r)});
  view.dom.addEventListener('pointerleave',e=>{hover=false;if(e.relatedTarget&&!panel.contains(e.relatedTarget)&&!e.relatedTarget.closest?.('.block-gutter,.paper'))panel.hidden=true});
  panel.addEventListener('pointerenter',()=>{hover=true});panel.addEventListener('pointerleave',e=>{hover=false;if(!view.dom.contains(e.relatedTarget))panel.hidden=true});
  view.dom.addEventListener('focusin',current);
  document.addEventListener('selectionchange',()=>{if(view.hasFocus())current()});
  window.addEventListener('scroll',()=>{if(!panel.hidden&&!drag&&row){const r=logicalRows().find(x=>x.from===row.from);show(r)}},{passive:true});
  window.addEventListener('resize',()=>{if(!panel.hidden)show(row)});
  document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target)&&!view.dom.contains(e.target))panel.hidden=true});
  panel.addEventListener('mousedown',e=>{if(e.target.closest('button'))e.preventDefault()});
  grip.onclick=e=>{if(!row)return;selectRow(view,row,e.shiftKey);view.focus();if(!e.shiftKey)onMenu(grip.getBoundingClientRect())};
  // Drag through the left gutter selects complete blocks; normal text drags remain native.
  const gutter=document.createElement('div');gutter.className='block-gutter';document.body.append(gutter);
  function positionGutter(){
    const r=view.dom.getBoundingClientRect();Object.assign(gutter.style,{left:Math.max(0,r.left-70)+'px',top:Math.max(48,r.top)+'px',width:Math.max(0,Math.min(25,Math.max(12,r.left-45),r.left))+'px',height:Math.max(0,Math.min(innerHeight,r.bottom)-Math.max(48,r.top))+'px'});
  }
  positionGutter();window.addEventListener('resize',positionGutter);window.addEventListener('scroll',positionGutter,{passive:true});new ResizeObserver(positionGutter).observe(view.dom);
  gutter.addEventListener('pointermove',e=>{if(!range&&!drag){hover=true;show(nearest(e.clientY))}});
  gutter.addEventListener('pointerleave',()=>{hover=false});
  gutter.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;const r=nearest(e.clientY);if(!r)return;
    e.preventDefault();range={anchor:r,pointer:e.pointerId};gutter.setPointerCapture(e.pointerId);selectRow(view,r);view.focus();panel.hidden=true;
  });
  gutter.addEventListener('pointermove',e=>{
    if(!range)return;const r=nearest(e.clientY);if(!r)return;
    const a=Math.min(range.anchor.from,r.from),b=Math.max(range.anchor.to,r.to);
    view.dispatch(view.state.tr.setSelection(rangeSelection(view.state.doc,a,b)).setMeta('addToHistory',false));
  });
  const finishRange=()=>{if(range){range=null;hover=false;current()}};
  document.addEventListener('pointermove',e=>{if(!range&&!drag&&!panel.contains(e.target)&&!view.dom.contains(e.target)&&!gutter.contains(e.target)){const r=panel.getBoundingClientRect();if(e.clientX<r.left-30||e.clientX>r.right+35||e.clientY<r.top-15||e.clientY>r.bottom+15){hover=false;panel.hidden=true}}});
  gutter.addEventListener('pointerup',finishRange);gutter.addEventListener('pointercancel',finishRange);
  grip.ondragstart=e=>{
    if(!row)return;
    if(!(view.state.selection instanceof BlockSelection)||!selectedBlocks(view.state).some(r=>r.from===row.from))selectRow(view,row);
    drag=true;e.dataTransfer.setData('application/x-testlab-block','move');e.dataTransfer.effectAllowed='move';
  };
  function clear(){drag=false;dropIndex=null;line?.remove();line=null}
  grip.ondragend=clear;
  view.dom.addEventListener('dragover',e=>{
    if(!drag)return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';
    const selected=selectedBlocks(view.state),rows=childrenOf(view.state.doc,selected[0]?.parentPos??null);
    for(const r of rows){
      const rect=anchor(r)?.getBoundingClientRect?.();if(!rect?.height)continue;
      if(e.clientY<=rect.bottom||r.index===rows.length-1){
        const before=e.clientY<rect.top+rect.height/2;dropIndex=r.index+(before?0:1);
        if(!line){line=document.createElement('div');line.className='block-drop-line';document.body.append(line)}
        Object.assign(line.style,{left:rect.left+'px',top:(before?rect.top:rect.bottom)+'px',width:rect.width+'px'});break;
      }
    }
  },true);
  view.dom.addEventListener('drop',e=>{
    if(!drag)return;e.preventDefault();e.stopImmediatePropagation();const target=dropIndex;clear();
    if(target!==null)try{moveBlocks(view.state,view.dispatch,target);view.focus()}catch(err){onError(err.message)}
  },true);
  return {hide:()=>{panel.hidden=true},update:current};
}
