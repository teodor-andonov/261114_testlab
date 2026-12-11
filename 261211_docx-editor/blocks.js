import {Plugin,PluginKey,Selection,TextSelection,NodeSelection} from 'prosemirror-state';
import {Decoration,DecorationSet} from 'prosemirror-view';
import {Fragment,DOMSerializer} from 'prosemirror-model';
import {closeHistory} from 'prosemirror-history';
export const blocksKey=new PluginKey('testlab-blocks');
export function topBlocks(doc){
  const rows=[];doc.forEach((node,from,index)=>rows.push({node,from,to:from+node.nodeSize,index}));return rows;
}
function boundary(doc,pos,side){
  const rows=topBlocks(doc);
  if(pos<=0)return 0;if(pos>=doc.content.size)return doc.content.size;
  const r=rows.find(x=>x.from<=pos&&pos<x.to);
  return r?(pos===r.from||side<0?r.from:r.to):pos;
}
export class BlockSelection extends Selection{
  constructor($anchor,$head){super($anchor,$head);this.visible=false}
  static create(doc,anchor,head){return new BlockSelection(doc.resolve(anchor),doc.resolve(head))}
  eq(other){return other instanceof BlockSelection&&other.anchor===this.anchor&&other.head===this.head}
  map(doc,mapping){
    const a=boundary(doc,mapping.map(this.from,1),-1),b=boundary(doc,mapping.map(this.to,-1),1);
    if(a>=b)return Selection.near(doc.resolve(Math.min(a,doc.content.size)),1);
    return BlockSelection.create(doc,this.anchor<=this.head?a:b,this.anchor<=this.head?b:a);
  }
  toJSON(){return {type:'testlab-blocks',anchor:this.anchor,head:this.head}}
  static fromJSON(doc,json){return BlockSelection.create(doc,json.anchor,json.head)}
  getBookmark(){
    const make=(a,b)=>({map:m=>make(m.map(a),m.map(b)),resolve:doc=>{const from=boundary(doc,Math.min(a,b),-1),to=boundary(doc,Math.max(a,b),1);return from<to?BlockSelection.create(doc,from,to):Selection.near(doc.resolve(Math.min(from,doc.content.size)))}});
    return make(this.anchor,this.head);
  }
}
Selection.jsonID('testlab-blocks',BlockSelection);
export function selectedBlocks(state){
  const {from,to}=state.selection,rows=topBlocks(state.doc);
  if(from===to){
    const r=rows.find(x=>x.from<=from&&from<x.to)||rows.at(-1);return r?[r]:[];
  }
  return rows.filter(r=>r.to>from&&r.from<to);
}
export function selectBlock(view,index,extend=false){
  const rows=topBlocks(view.state.doc),r=rows[index];if(!r)return false;
  let a=r.from,b=r.to;
  if(extend){const selected=selectedBlocks(view.state);if(selected.length){a=Math.min(a,selected[0].from);b=Math.max(b,selected.at(-1).to)}}
  view.dispatch(view.state.tr.setSelection(BlockSelection.create(view.state.doc,a,b)).setMeta('addToHistory',false));return true;
}
function selectInserted(tr,pos,size){
  return tr.setSelection(BlockSelection.create(tr.doc,pos,pos+size));
}
export function moveBlocks(state,dispatch,targetIndex){
  const rows=topBlocks(state.doc),selected=selectedBlocks(state);
  if(!selected.length||targetIndex<0||targetIndex>rows.length)return false;
  const first=selected[0],last=selected.at(-1);
  if(targetIndex>=first.index&&targetIndex<=last.index+1)return false;
  if(dispatch){
    const target=rows[targetIndex]?.from??state.doc.content.size;
    const content=Fragment.fromArray(selected.map(r=>r.node)),tr=closeHistory(state.tr);
    tr.delete(first.from,last.to);const pos=tr.mapping.map(target,target<first.from?-1:1);tr.insert(pos,content);
    dispatch(selectInserted(tr,pos,content.size));
  }return true;
}
export function duplicateBlocks(state,dispatch){
  const selected=selectedBlocks(state);if(!selected.length)return false;
  if(dispatch){const content=Fragment.fromArray(selected.map(r=>r.node)),pos=selected.at(-1).to,tr=closeHistory(state.tr).insert(pos,content);dispatch(selectInserted(tr,pos,content.size))}
  return true;
}
export function deleteBlocks(state,dispatch){
  const selected=selectedBlocks(state);if(!selected.length)return false;
  if(dispatch){const tr=closeHistory(state.tr).delete(selected[0].from,selected.at(-1).to);if(!tr.doc.childCount)tr.insert(0,state.schema.nodes.paragraph.create());tr.setSelection(Selection.near(tr.doc.resolve(Math.min(selected[0].from,tr.doc.content.size)),1));dispatch(tr)}
  return true;
}
export function insertBlockAfter(view,index){
  const rows=topBlocks(view.state.doc),pos=rows[index]?.to??view.state.doc.content.size;
  const tr=closeHistory(view.state.tr).insert(pos,view.state.schema.nodes.paragraph.create());tr.setSelection(TextSelection.create(tr.doc,pos+1));view.dispatch(tr);return pos+1;
}
export function asTextSelection(view){
  const s=view.state.selection;if(!(s instanceof BlockSelection))return;
  const a=Selection.findFrom(view.state.doc.resolve(s.from),1,true),b=Selection.findFrom(view.state.doc.resolve(s.to),-1,true);
  if(a&&b&&a.from<=b.to&&a.from<=s.to&&b.to>=s.from)view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc,a.from,b.to)).setMeta('addToHistory',false));
}
export async function copyBlocks(view){
  const rows=selectedBlocks(view.state);if(!rows.length)return false;
  const content=Fragment.fromArray(rows.map(r=>r.node)),box=document.createElement('div');
  box.append(DOMSerializer.fromSchema(view.state.schema).serializeFragment(content));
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
          if(idx>=0&&idx<view.state.doc.childCount){selectBlock(view,idx,event.shiftKey);return true}
        }
      }
      return false;
    }}
  });
}
export function installBlockControls(view,{onMenu,onInsert,onError}){
  const panel=document.createElement('div');panel.className='block-tools';panel.hidden=true;
  const plus=document.createElement('button'),grip=document.createElement('button');
  plus.type=grip.type='button';plus.textContent='+';grip.textContent='⠿';plus.title='Add block';grip.title='Select, move or transform block';plus.setAttribute('aria-label',plus.title);grip.setAttribute('aria-label',grip.title);grip.draggable=true;
  panel.append(plus,grip);document.body.append(panel);
  let index=-1,drag=false,dropIndex=null,line=null;
  function locate(target){
    const el=target?.closest?.('.ProseMirror > *');if(!el||el.parentElement!==view.dom)return -1;
    return topBlocks(view.state.doc).findIndex(r=>{const n=view.nodeDOM(r.from);return n===el||el.contains(n)||n?.contains?.(el)});
  }
  function show(i){
    const row=topBlocks(view.state.doc)[i],el=row&&view.nodeDOM(row.from);if(!el?.getBoundingClientRect){panel.hidden=true;return}
    const rect=el.getBoundingClientRect();if(rect.height===0||rect.bottom<50||rect.top>innerHeight-30){panel.hidden=true;return}
    index=i;panel.hidden=false;const gap=row.node.type.name==='heading'?25:7;
    const left=rect.left-panel.offsetWidth-gap;
    panel.style.left=Math.max(2,left<2&&row.node.type.name==='heading'?rect.right-panel.offsetWidth:left)+'px';panel.style.top=Math.max(55,rect.top+(left<2&&row.node.type.name==='heading'?-panel.offsetHeight:Math.min(8,rect.height/4)))+'px';
  }
  function current(){const s=selectedBlocks(view.state);if(s.length)show(s[0].index)}
  view.dom.addEventListener('pointerover',e=>{const i=locate(e.target);if(i>=0&&!drag)show(i)});
  view.dom.addEventListener('focusin',current);
  document.addEventListener('selectionchange',()=>{if(view.hasFocus()&&!drag)current()});
  window.addEventListener('scroll',()=>{if(!panel.hidden&&!drag)show(index)},{passive:true});
  window.addEventListener('resize',()=>{if(!panel.hidden)show(index)});
  document.addEventListener('pointerdown',e=>{if(!panel.contains(e.target)&&!view.dom.contains(e.target))panel.hidden=true});
  document.addEventListener('pointermove',e=>{if(!drag&&!panel.hidden&&!panel.contains(e.target)&&!view.dom.contains(e.target)&&!view.hasFocus())panel.hidden=true});
  panel.addEventListener('mousedown',e=>{if(e.target===plus)e.preventDefault()});
  plus.onclick=()=>{insertBlockAfter(view,index);onInsert(plus.getBoundingClientRect());};
  grip.onclick=e=>{selectBlock(view,index,e.shiftKey);view.focus();if(!e.shiftKey)onMenu(grip.getBoundingClientRect())};
  grip.ondragstart=e=>{
    if(!(view.state.selection instanceof BlockSelection)||!selectedBlocks(view.state).some(r=>r.index===index))selectBlock(view,index);
    drag=true;e.dataTransfer.setData('application/x-testlab-block','move');e.dataTransfer.effectAllowed='move';
  };
  function clear(){drag=false;dropIndex=null;line?.remove();line=null}
  grip.ondragend=clear;
  view.dom.addEventListener('dragover',e=>{
    if(!drag)return;e.preventDefault();e.stopPropagation();e.dataTransfer.dropEffect='move';
    const rows=topBlocks(view.state.doc);
    for(const r of rows){
      const el=view.nodeDOM(r.from),rect=el?.getBoundingClientRect?.();if(!rect?.height)continue;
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
