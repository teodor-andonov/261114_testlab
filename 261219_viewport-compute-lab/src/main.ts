import {EditorState,Transaction} from '@codemirror/state';
import {EditorView,lineNumbers,keymap,highlightActiveLine} from '@codemirror/view';
import {history,historyKeymap,isolateHistory,redo,undo,indentWithTab} from '@codemirror/commands';
import {javascript} from '@codemirror/lang-javascript';
import {syntaxHighlighting,defaultHighlightStyle} from '@codemirror/language';
import {type V,kind} from './geometry.ts';
import {type Edit,type Entry,type Gizmo,type Model,addDeclaration,handlesFor,ops,parse,replace,spliceSource,numberText,operationOwner} from './model.ts';
import {lineSource,facadeSource} from './seeds.ts';
import {type Pick,makeViewport} from './viewport.ts';
import './style.css';

const root=document.querySelector<HTMLDivElement>('#app')!;
root.innerHTML=`<header>
  <div class="brand" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="m12 2 9 5v10l-9 5-9-5V7l9-5Zm0 10 9-5m-9 5L3 7m9 5v10"/></svg></div>
  <h1>Viewport Compute Lab</h1>
  <span class="spacer"></span>
  <select id="demo" aria-label="Demo"><option value="lines">Geometry study</option><option value="facade">Façade study</option></select>
  <button id="undo" aria-label="Undo" title="Undo">↶</button><button id="redo" aria-label="Redo" title="Redo">↷</button>
  <button id="source-toggle" aria-expanded="false" aria-controls="source">Source</button>
  <button id="command">Commands <span class="keyboard">K</span></button>
</header>
<div id="stage"><div class="scene-column">
  <div id="viewport"><div class="viewport-caption caps">Perspective</div>
    <div id="pickbar" hidden><span id="pick-text"></span><span class="spacer"></span><button id="cancel-pick">Cancel</button></div>
    <div id="hint" class="viewport-hint">Click a shape to inspect it. Drag empty space to orbit.</div>
  </div><div id="source" hidden aria-label="Model source"></div>
</div><aside aria-label="Model inspector">
  <div class="index"><div class="caps">Model</div><div id="entry-list" role="listbox" aria-label="Named model objects"></div></div>
  <div class="inspect" id="inspect"></div>
</aside></div>
<footer><span class="caps" id="footer-label">Source</span><span id="status" role="status" aria-live="polite"></span></footer>
<dialog id="palette" aria-label="Command palette"><input id="filter" aria-label="Find command" placeholder="Find a command…"><div class="choices" id="choices"></div></dialog>
<input id="open-file" type="file" accept=".ts,.txt,.lab" hidden>`;

const $=<E extends HTMLElement=HTMLElement>(s:string)=>root.querySelector<E>(s)!;
const mk=<K extends keyof HTMLElementTagNameMap>(tag:K,content='',cls='')=>{
  const e=document.createElement(tag);e.textContent=content;if(cls)e.className=cls;return e;
};
const button=(title:string,run:()=>void,cls='')=>{const e=mk('button',title,cls);e.type='button';e.onclick=run;return e;};
const addCmd=(box:HTMLElement,text:string,run:()=>void)=>box.append(button(text,run));
const viewHost=$('#viewport'), inspector=$('#inspect'), sourceHost=$('#source'), status=$('#status'), list=$('#entry-list');
const palette=$<HTMLDialogElement>('#palette'), filter=$<HTMLInputElement>('#filter');
let model=parse(lineSource), selection:Pick={name:'span'}, activeHandle:number|undefined, valid=true, dragStart:string|undefined;
let dragMoved=false;
let rules:Gizmo[]=[], nameOnNextEdit:string|undefined, cachedMessage='', handsOff=false, toastTimer:number|undefined;
type Targeting={prompt:string,names:Set<string>,apply:(name:string)=>void};
let picking:Targeting|undefined;
type Bind={name:string,index:number};
let commandDraft:{op:string,args:(string|undefined)[],index:number,bind?:Bind}|undefined;
let paletteBind:Bind|undefined;
let liveScene:ReturnType<typeof makeViewport>|undefined;
function statusLine(message:string,error=false){
  status.textContent=message;status.className=error?'error':'ok';
}
function notice(message:string,error=false){
  clearTimeout(toastTimer);statusLine(message,error);
  if(valid)toastTimer=window.setTimeout(()=>{if(valid)statusLine(cachedMessage);},3300);
}
const editorTheme=EditorView.theme({
  '&':{background:'var(--well)',color:'var(--ink)',height:'100%',fontSize:'12px'},
  '.cm-gutters':{background:'var(--shell)',color:'var(--muted)',borderColor:'var(--border)'},
  '.cm-content':{caretColor:'var(--ink)'},
  '.cm-activeLine,.cm-activeLineGutter':{background:'var(--hover)'}
});
const editor=new EditorView({parent:sourceHost,state:EditorState.create({doc:lineSource,extensions:[
  lineNumbers(),highlightActiveLine(),editorTheme,keymap.of([indentWithTab,...historyKeymap]),history(),
  javascript({typescript:true}),syntaxHighlighting(defaultHighlightStyle),
  EditorView.updateListener.of(update=>{if(update.docChanged&& !handsOff)refresh();})
]})});

function showSource(show:boolean){
  sourceHost.hidden=!show;$<HTMLButtonElement>('#source-toggle').setAttribute('aria-expanded',String(show));
  if(show)editor.requestMeasure();
}
function fileSave(){
  const blob=new Blob([editor.state.doc.toString()],{type:'text/plain'});
  const url=URL.createObjectURL(blob);
  const a=mk('a');a.href=url;a.download='viewport-model.ts';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  notice('Downloaded viewport-model.ts');
}
function loadSource(text:string,facade=false){
  if(text.length>100000){notice('Model exceeds the 100 KB prototype limit.',true);return;}
  picking=undefined;commandDraft=undefined;activeHandle=undefined;selection={name:''};
  handsOff=true;
  editor.dispatch({changes:{from:0,to:editor.state.doc.length,insert:text},annotations:[isolateHistory.of('full'),Transaction.userEvent.of('input.open')]});
  handsOff=false;refresh();liveScene?.frame(facade||[...model.entries.values()].some(e=>e.op==='panelize'));
}
function commit(edits:Edit[],next?:string):boolean{
  if(!valid||!edits.length)return false;
  const before=editor.state.doc.toString(), sorted=[...edits].sort((a,b)=>a.from-b.from);
  if(before===spliceSource(before,sorted))return false;
  try{parse(spliceSource(before,sorted));}
  catch(e){notice(e instanceof Error?e.message:String(e),true);return false;}
  nameOnNextEdit=next;
  editor.dispatch({changes:sorted,annotations:[isolateHistory.of('full'),Transaction.userEvent.of('input.viewport')]});
  return true;
}
function choose(p:Pick){
  if(picking){
    if(!picking.names.has(p.name)){notice('Pick a compatible input from the highlighted choices.',true);return;}
    const current=picking;picking=undefined;current.apply(p.name);render();return;
  }
  selection=p;activeHandle=undefined;render();
}
function setHandle(i:number){
  if(!valid||picking||!rules[i])return;
  activeHandle=activeHandle===i?undefined:i;render();
}
function activeEntry(){return model.entries.get(selection.name);}
function revealSource(e:Entry){
  showSource(true);editor.dispatch({selection:{anchor:e.from,head:e.to},scrollIntoView:true});editor.focus();
}
function startRewire(e:Entry,i:number){
  const port=e.def!.inputs[i];
  const names=new Set([...model.entries.values()].filter(x=>x.name!==e.name&&port.kinds.includes(kind(x.value))).map(x=>x.name));
  if(!names.size){notice('No compatible named inputs. Add one in the source or Commands.',true);return;}
  commandDraft=undefined;activeHandle=undefined;
  picking={prompt:'Pick '+port.label.toLowerCase()+' for '+e.name,names,apply:name=>{
    const current=model.entries.get(e.name);
    if(current && current.op===e.op)commit([replace(current.args[i],name)],e.name);
  }};
  render();
}
function refresh(){
  clearTimeout(toastTimer);
  liveScene?.cancel();dragStart=undefined;const before=model;
  try{model=parse(editor.state.doc.toString());valid=true;}
  catch(e){valid=false;picking=undefined;commandDraft=undefined;activeHandle=undefined;
    statusLine('Last valid scene · '+(e instanceof Error?e.message:String(e)),true);render();return;}
  if(nameOnNextEdit){if(selection.name!==nameOnNextEdit)selection={name:nameOnNextEdit};nameOnNextEdit=undefined;}
  const entry=activeEntry();
  if(!entry)selection={name:model.entries.has('span')?'span':model.entries.keys().next().value??''};
  if(selection.cell!==undefined){
    const old=before.entries.get(selection.name)?.value,now=entry?.value;
    if(typeof old!=='object'||old.kind!=='panels'||typeof now!=='object'||now.kind!=='panels'
      ||old.rows!==now.rows||old.columns!==now.columns)
      selection={name:selection.name};
  }
  if(picking){picking=undefined;commandDraft=undefined;}
  $<HTMLSelectElement>('#demo').value=[...model.entries.values()].some(e=>e.op==='panelize')?'facade':'lines';
  cachedMessage='Valid model · '+model.entries.size+' definitions';
  statusLine(cachedMessage);render();
}

function relatedInputs(entry:Entry|undefined){
  const sources=new Set<string>();
  function visit(e:Entry|undefined){for(const a of e?.args??[])if(a.target&&!sources.has(a.target)){sources.add(a.target);visit(model.entries.get(a.target));}}
  visit(entry);return sources;
}
function showModelScene(m:Model,gizmoRules=rules){
  liveScene?.draw(m,selection,gizmoRules,activeHandle,relatedInputs(m.entries.get(selection.name)),picking?.names);
}
function render(){
  const e=activeEntry(),owner=e?operationOwner(model,e.name):undefined;
  rules=e&&owner&&valid?handlesFor(model,owner):[];
  if(activeHandle!==undefined&&!rules[activeHandle])activeHandle=undefined;
  const generated=e?.value&&typeof e.value==='object'&&e.value.kind==='panels'?e.value:undefined;
  const entryList=[...model.entries.values()];
  list.replaceChildren();
  const names=picking?entryList.filter(x=>picking!.names.has(x.name)):entryList.filter(x=>x.def||x.args[0].target===undefined);
  for(const item of names){
    const b=button('',()=>choose({name:item.name}),'entry');
    b.setAttribute('aria-label',item.name+' '+kind(item.value));
    b.setAttribute('role','option');b.setAttribute('aria-selected',String(item.name===e?.name));
    b.title=item.def?.label??kind(item.value);
    b.append(mk('span',item.name,'id'),mk('span',kind(item.value),'kind'));list.append(b);
  }
  inspector.replaceChildren();inspector.append(mk('div',picking?'Pick an input':'Inspector','caps'));
  if(!e){inspector.append(mk('p','No definitions yet. Use Commands or edit the source.','quiet'));}
  if(e){
    inspector.append(mk('h2',e.name));
    inspector.append(mk('p',e.def?'Made by '+e.def.label:e.args[0].target?'Named reference':'Source value','quiet'));
    if(generated){
      inspector.append(mk('p',generated.items.length+' panels · one shared depth rule','readout panel-count'));
      const cell=selection.cell===undefined?undefined:generated.items[selection.cell];
      if(cell)inspector.append(mk('p','Cell '+(cell.row+1)+' / '+(cell.col+1)+' · u '+numberText(cell.u)+' · v '+numberText(cell.v)+' · depth '+numberText(cell.depth),'readout cell-readout'));
      else inspector.append(mk('p','Click a panel to inspect its evaluated depth.','quiet'));
      const field=e.args[1].target?model.entries.get(e.args[1].target!):undefined;
      if(field&&typeof field.value==='object'&&field.value.kind==='field')
        inspector.append(mk('p',field.name+' · '+(field.value.mode==='distance'?'world-space distance':'local surface U'),'readout field-readout'));
    }
    if(typeof e.value==='object'&&e.value.kind==='grid')inspector.append(mk('p',e.value.columns+' × '+e.value.rows+' · '+e.value.cells.length+' cells','readout'));
    if(typeof e.value==='object'&&e.value.kind==='line'){
      const l=e.value;const coords=(point:V)=>point.map(numberText).join(', ');
      inspector.append(mk('p',coords(l.a)+' → '+coords(l.b),'readout id coordinates'));
    }
    e.args.forEach((a,i)=>{
      const port=e.def?.inputs[i],label=port?.label??'Value';
      const row=mk('div','','port');row.append(mk('span',label));
      const inputValue=a.target?model.entries.get(a.target)?.value:e.def?undefined:e.value;
      if(a.target){
        const follow=button(a.target,()=>choose({name:a.target!}),'reference id');
        follow.setAttribute('aria-label','Follow '+label+' '+a.target);row.append(follow);
      }else if(port?.kinds.every(k=>k==='number'||k==='string')||typeof inputValue!=='object'){
        const f=mk('input');const numeric=port?port.kinds.includes('number')&&typeof port.fallback!=='string':typeof inputValue==='number';
        f.type=numeric?'number':'text';f.step='any';
        f.value=numeric?a.text.replaceAll('_','').replace(/^-\s+/,'-'):(a.text.startsWith('"')||a.text.startsWith("'")?a.text.slice(1,-1):a.text);
        f.setAttribute('aria-label',label);f.disabled=!valid;
        const apply=()=>{
          if(numeric&&(!f.value.trim()||!Number.isFinite(Number(f.value)))){f.value=a.text;return;}
          if(!commit([replace(a,numeric?numberText(Number(f.value)):JSON.stringify(f.value))],e.name))f.value=numeric?a.text:f.defaultValue;
        };
        f.defaultValue=f.value;f.addEventListener('change',apply);f.addEventListener('keydown',ev=>{if(ev.key==='Enter'){ev.preventDefault();f.blur();}});
        row.append(f);
      }else row.append(mk('span',a.text,'id'));
      if(port?.pick||a.target&&port){
        const b=button('Pick',()=>startRewire(e,i),'pick');b.disabled=!valid||Boolean(picking);b.setAttribute('aria-label','Pick source for '+label);row.append(b);
      }
      inspector.append(row);
    });
    if(e.op==='panelize'){
      const add=button('New depth field…',()=>openCommands({name:e.name,index:1}));
      add.disabled=!valid||Boolean(picking);inspector.append(add);
    }
    if(valid&&rules.length){
      const group=mk('div','','handle-list');
      rules.forEach((g,i)=>{const b=button(g.label,()=>setHandle(i));
        b.setAttribute('aria-pressed',String(i===activeHandle));group.append(b);});
      inspector.append(group);
    }else if(e.op==='intersection')inspector.append(mk('p','Derived geometry. Follow a plane input to change it.','quiet'));
    inspector.append(button('Show in source',()=>{if(valid)revealSource(e);else showSource(true);}));
  }
  $('#pickbar').hidden=!picking;
  if(picking)$('#pick-text').textContent=picking.prompt+' · click in the scene or Model list';
  $('#hint').textContent=activeHandle===undefined?'Click a shape to inspect it. Drag empty space to orbit.':'Drag the gizmo to edit its source input. Esc cancels.';
  showModelScene(model);liveScene?.useGizmo(valid&&!picking&&activeHandle!==undefined?rules[activeHandle]:undefined);
}
function onDrag(phase:'start'|'preview'|'end'|'cancel',p:V,d:V){
  if(phase==='cancel'){dragStart=undefined;showModelScene(model);return;}
  if(!valid||activeHandle===undefined||!rules[activeHandle])return;
  if(phase==='start'){dragStart=model.source;dragMoved=false;return;}
  if(dragStart!==editor.state.doc.toString())return;
  const edits=rules[activeHandle].edits(p,d);
  if(phase==='preview'){
    dragMoved=true;
    try{const draft=parse(spliceSource(model.source,edits));showModelScene(draft,handlesFor(draft,operationOwner(draft,selection.name)??activeEntry()!));}
    catch{/* Keep the previous valid preview until the pointer returns to valid geometry. */}
  }else{
    dragStart=undefined;if(!dragMoved||!commit(edits,selection.name))render();
  }
}
try{liveScene=makeViewport(viewHost,choose,setHandle,onDrag);}
catch{viewHost.prepend(mk('p','This browser could not start WebGL. The source and inspector are still usable.','viewport-hint'));}

function continueCommand(){
  const draft=commandDraft;if(!draft)return;
  const def=ops[draft.op];
  while(draft.index<def.inputs.length&&draft.args[draft.index]!==undefined)draft.index++;
  if(draft.index>=def.inputs.length){
    commandDraft=undefined;picking=undefined;
    const target=draft.bind?model.entries.get(draft.bind.name):undefined;
    const {name,edit}=addDeclaration(model,draft.op,draft.args as string[],target);
    if(target&&draft.bind)commit([edit,replace(target.args[draft.bind.index],name)],target.name);
    else commit([edit],name);
    render();return;
  }
  const index=draft.index,port=def.inputs[index];
  const names=new Set([...model.entries.values()].filter(e=>port.kinds.includes(kind(e.value))).map(e=>e.name));
  if(!names.size){commandDraft=undefined;picking=undefined;render();notice('No '+port.kinds.join(' or ')+' available for '+port.label+'.',true);return;}
  picking={prompt:def.label+' · pick '+port.label.toLowerCase(),names,apply:name=>{
    draft.args[index]=name;draft.index++;continueCommand();
  }};
  render();
}
function startCommand(op:string,bind?:Bind){
  if(!valid){notice('Fix the source error before making viewport edits.',true);return;}
  const args=ops[op].inputs.map(a=>a.fallback===undefined?undefined:JSON.stringify(a.fallback));
  const e=activeEntry(),first=ops[op].inputs.findIndex((p,i)=>p.pick&&args[i]===undefined);
  if(e&&first!==-1&&ops[op].inputs[first].kinds.includes(kind(e.value)))args[first]=e.name;
  activeHandle=undefined;commandDraft={op,args,index:0,bind};continueCommand();
}
const actions:{label:string,tag:string,run:()=>void}[]=[
  {label:'Open model source…',tag:'File',run:()=>$<HTMLInputElement>('#open-file').click()},
  {label:'Download model source',tag:'File',run:fileSave},
  {label:'Frame demo',tag:'View',run:()=>liveScene?.frame($<HTMLSelectElement>('#demo').value==='facade')},
  ...Object.entries(ops).map(([op,def])=>({label:def.label,tag:def.group,run:()=>startCommand(op)}))
];
function filterCommands(){
  const q=filter.value.toLowerCase().trim(),choices=$('#choices');choices.replaceChildren();
  const available=paletteBind?['distanceField','gradientField'].map(op=>({
    label:ops[op].label,tag:'Depth field',run:()=>startCommand(op,paletteBind)
  })):actions;
  for(const action of available.filter(a=>(a.label+' '+a.tag).toLowerCase().includes(q))){
    const b=button('',()=>{palette.close();action.run();});
    b.append(mk('span',action.label),mk('span',action.tag,'kind'));choices.append(b);
  }
  if(!choices.children.length)choices.append(mk('p','No commands match.','quiet'));
}
function openCommands(bind?:Bind){
  if(palette.open)return;
  paletteBind=bind;filter.value='';filterCommands();palette.showModal();filter.focus();
}
filter.oninput=filterCommands;
filter.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();$<HTMLButtonElement>('#choices button')?.click();}};
$('#source-toggle').onclick=()=>showSource(Boolean(sourceHost.hidden));
$('#command').onclick=()=>openCommands();$('#undo').onclick=()=>undo(editor);$('#redo').onclick=()=>redo(editor);
$<HTMLSelectElement>('#demo').onchange=()=>{
  const facade=$<HTMLSelectElement>('#demo').value==='facade';loadSource(facade?facadeSource:lineSource,facade);
  if(facade){selection={name:'panels'};render();}
  notice('Opened '+(facade?'façade':'geometry')+' study · undo to restore the previous source');
};
$('#cancel-pick').onclick=()=>{picking=undefined;commandDraft=undefined;render();};
$<HTMLInputElement>('#open-file').onchange=async(e)=>{
  const file=(e.target as HTMLInputElement).files?.[0];if(!file)return;
  (e.target as HTMLInputElement).value='';
  if(file.size>100000){notice('Model exceeds the 100 KB prototype limit.',true);return;}
  try{loadSource(await file.text());}catch{notice('Could not read the selected source file.',true);}
};
window.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!palette.open){liveScene?.cancel();picking=undefined;commandDraft=undefined;render();}
  const typed=(e.target as HTMLElement)?.closest('input,select,textarea,[contenteditable]');
  if((e.key.toLowerCase()==='k'&&(e.ctrlKey||e.metaKey||!typed))&&!palette.open){e.preventDefault();openCommands();}
  if(!typed&&(e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){
    e.preventDefault();if(e.shiftKey)redo(editor);else undo(editor);
  }
});
const media=matchMedia('(prefers-color-scheme: dark)');
function theme(){
  try{document.documentElement.dataset.theme=localStorage.getItem('testlab-theme')??(media.matches?'dark':'light');}
  catch{document.documentElement.dataset.theme=media.matches?'dark':'light';}
  liveScene?.theme();render();
}
media.addEventListener('change',theme);window.addEventListener('testlab:themechange',theme);
theme();refresh();
