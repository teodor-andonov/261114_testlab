import {chooseGitHubFile,restoreGitHubFile,forgetGitHubLogin} from '../shared/storage/github.mjs';
import {sample} from './sample.js';
import {KINDS,STATES,DEFAULT_VIEWS,parse,serialize,link,isLink,display,keys,values,selectEntries,groupEntries,removeEntry,references} from './model.js';

const $ = id=>document.getElementById(id);
const txt=(s)=>s==='now'?'In progress':(s?.[0]?.toUpperCase()??'')+(s?.slice(1)??'');
function el(tag,{className,text,attrs={}}={},...children){
  const n=document.createElement(tag);
  if(className)n.className=className;
  if(text!==undefined)n.textContent=text;
  for(const [a,v] of Object.entries(attrs))n.setAttribute(a,v);
  n.append(...children.filter(Boolean));
  return n;
}
function button(text,act,attrs={}){
  const b=el('button',{text,attrs:{type:'button',...attrs}});
  b.addEventListener('click',act);
  return b;
}
function select(label,items,value,change){
  const node=el('select',{attrs:{'aria-label':label,title:label}});
  for(const [id,label] of items)node.append(el('option',{text:label,attrs:{value:id}}));
  node.value=value??'';
  node.addEventListener('change',()=>change(node.value));
  return node;
}
function wrap(label,input){
  return el('label',{className:'field'},el('span',{text:label}),input);
}
let doc=sample(), byId=new Map(), current='focus', activeId=null, dirty=false, fileHandle=null, fallbackFile=null, fileName='Sample backlog', isSample=true, working=false;
let remote=null;
const lastDocumentKey='flat-backlog-last-github-document';
function rememberDocument(){
  try {
    if(remote)localStorage.setItem(lastDocumentKey,JSON.stringify({repository:remote.provider.repository,branch:remote.provider.branch,path:remote.path}));
    else localStorage.removeItem(lastDocumentKey);
  }catch{}
}
async function restoreDocument(){
  let location;
  try{location=JSON.parse(localStorage.getItem(lastDocumentKey)||'null')}catch{return}
  if(!location)return;
  working=true;updateHeader();
  $('fileState').textContent='Opening saved GitHub document…';
  try{
    const f=await restoreGitHubFile(location);
    if(f)load(parse(f.text),f.path.split('/').pop(),null,null,f);
    else tell('Open → GitHub to reconnect to the saved document.');
  }catch(e){tell('Could not reopen GitHub document: '+e.message)}
  finally{working=false;updateHeader()}
}
const drafts=new Map();
const baseView=()=>doc.views.find(v=>v.id===current)??doc.views[0];
function view(){if(!drafts.has(current))drafts.set(current,structuredClone(baseView()));return drafts.get(current)}
function updateHeader(){
  $('fileName').textContent=fileName;
  $('fileState').textContent=(remote?'GitHub':fileHandle||fallbackFile?'Local':'Sample')+(dirty?' · Unsaved':'');
  $('fileName').title=remote?remote.provider.repository+'/'+remote.path:fileName;
  $('save').textContent='Save';
  $('open').disabled=working;
  $('saveAs').disabled=working;
  $('add').disabled=working;
  $('commands').disabled=working;
  $('save').disabled=working;
}
function tell(text){
  $('message').textContent=text;
  clearTimeout(tell.timer);
  tell.timer=setTimeout(()=>{$('message').textContent=''},6500);
}
function changed(){dirty=true; updateHeader()}
const refreshIndex=()=>{byId=new Map(doc.entries.map(x=>[x.id,x]))};
function drawViews(){
  $('views').replaceChildren(...doc.views.map(v=>button(v.label,()=>{
    current=v.id;drawViews();drawFilters();drawRows();
  },{'aria-pressed':v.id===current})));
  $('viewTitle').textContent=baseView().label;
}
function drawFilters(){
  const d=view(), f=d.filter??(d.filter={}), props=keys(doc.entries);
  const q=el('input',{attrs:{type:'search',placeholder:'Find an entry…','aria-label':'Find an entry'}});
  q.value=d.search??'';
  q.oninput=()=>{d.search=q.value;drawRows()};
  const filters=[q];
  const setFilter=(key,x)=>{if(x)f[key]=[x];else delete f[key];drawRows()};
  filters.push(select('Filter by kind',[['','All kinds'],...new Set([...KINDS,...doc.entries.map(e=>e.kind)])].map(v=>Array.isArray(v)?v:[v,txt(v)]),f.kind?.[0],x=>setFilter('kind',x)));
  const extra=d.filterField??Object.keys(f).find(k=>!['kind',...(current==='focus'?['status']:[])].includes(k))??'';
  filters.push(select('Filter property',[['','Filter property…'],...props.filter(k=>k!=='kind'&&k!=='title'&&!(current==='focus'&&k==='status')).map(k=>[k,txt(k)])],extra,x=>{
    if(extra)delete f[extra];d.filterField=x;drawFilters();drawRows();
  }));
  if(extra){
    filters.push(select('Filter value',[['','All '+txt(extra)],...values(doc.entries,extra).map(x=>[x,byId.get(x)?.title??txt(x)])],f[extra]?.[0],x=>setFilter(extra,x)));
  }
  filters.push(select('Group by',[['','No grouping'],...props.filter(k=>k!=='title').map(k=>[k,'Group: '+txt(k)])],d.group,x=>{d.group=x;drawRows()}));
  filters.push(select('Sort by',props.map(x=>[x,'Sort: '+txt(x)]),d.sort||'title',x=>{d.sort=x;drawRows()}));
  filters.push(button(d.direction==='desc'?'↓':'↑',()=>{d.direction=d.direction==='desc'?'asc':'desc';drawFilters();drawRows()},{'aria-label':'Toggle sort direction',title:'Toggle sort direction'}));
  filters.push(select('Layout',[['list','List'],['board','Board']],d.layout,x=>{d.layout=x;drawRows()}));
  $('filters').replaceChildren(...filters);
}
function rowCard(e){
  return button('',()=>show(e.id),{class:'entry','aria-label':e.title,'aria-pressed':e.id===activeId});
}
function drawRows(){
  const v=view(), rows=selectEntries(doc,v,byId);
  $('viewHint').textContent=(current==='focus'?'Only active work and what comes next. ':'')+rows.length+' '+(rows.length===1?'entry':'entries');
  const f=v.filter??{}, seed=v.layout==='board'&&v.group==='status'&&current==='focus'?(f.status??[]):[];
  if(!rows.length&&!seed.length){
    $('entries').replaceChildren(el('p',{className:'empty',text:'No entries match this view.'}));return;
  }
  const layout=el('div',{className:v.layout==='board'&&v.group?'lanes':'groups'});
  for(const g of groupEntries(rows,v.group,byId,seed)){
    const section=el('section',{className:'group'});
    if(v.group)section.append(el('h3',{},el('span',{text:v.group==='status'?txt(g.label):g.label}),el('small',{text:String(g.rows.length)})));
    if(!g.rows.length)section.append(el('p',{className:'lane-empty',text:'Nothing here'}));
    for(const e of g.rows){
      const b=rowCard(e);
      const context=['project','stream'].flatMap(k=>references(e.properties[k]).map(id=>byId.get(id)?.title)).filter(Boolean).join(' / ');
      b.append(el('span',{className:'entry-title',text:e.title}),el('span',{className:'entry-meta'},
        el('span',{className:'badge',text:txt(e.kind)}),
        e.properties.status&&v.group!=='status'?el('span',{className:'badge',text:txt(e.properties.status)}):null,
        context?el('span',{className:'context',text:context}):null));
      section.append(b);
    }
    layout.append(section);
  }
  $('entries').replaceChildren(layout);
}
function show(id){
  activeId=id;
  drawRows(); drawInspector();
}
function updateEntry(){changed();refreshIndex();drawRows()}
function fieldText(label,value,change,multi=false){
  const input=el(multi?'textarea':'input',{attrs:multi?{rows:'4'}:{type:'text'}});
  input.value=value??'';
  input.addEventListener('change',()=>change(input.value,input));
  return wrap(label,input);
}
function propKey(k){return k.trim()&&!['id','title','kind','notes','__proto__','constructor','prototype'].includes(k)}
function propertyEditor(e,key,val){
  let type=Array.isArray(val)?((val.length&&val.every(isLink))||e.propertyTypes?.[key]==='Links'?'Links':'Array'):isLink(val)?'Link':val===null?'Empty':typeof val==='number'?'Number':typeof val==='boolean'?'Checkbox':'Text';
  const choose=select('Type of '+key,['Text','Number','Checkbox','Link','Links','Array','Empty'].map(x=>[x,x]),type,x=>{
    if(!e.propertyTypes||typeof e.propertyTypes!=='object'||Array.isArray(e.propertyTypes))e.propertyTypes={};
    e.propertyTypes[key]=x;
    e.properties[key]=({Text:'',Number:0,Checkbox:false,Link:link(''),Links:[],Array:[],Empty:null})[x];
    updateEntry();drawFilters();drawInspector();
  });
  const set=v=>{e.properties[key]=v;updateEntry();drawFilters()};
  let control;
  if(type==='Link'||type==='Links'){
    const ids=references(val), nodes=doc.entries.filter(x=>x.id!==e.id);
    if(type==='Link')control=select(key,[['','No relation'],...nodes.map(x=>[x.id,x.title+' · '+x.kind]),...ids.filter(id=>id&&!nodes.some(x=>x.id===id)).map(id=>[id,'Missing: '+id])],ids[0],x=>set(link(x)));
    else{
      const out=el('div',{className:'link-editor'});
      for(const id of ids)out.append(button((byId.get(id)?.title??id)+' ×',()=>{set(ids.filter(x=>x!==id).map(link));drawInspector()},{'aria-label':'Remove link to '+(byId.get(id)?.title??id)}));
      out.append(select('Add link to '+key,[['','Add link…'],...nodes.filter(x=>!ids.includes(x.id)).map(x=>[x.id,x.title+' · '+x.kind])],'',x=>{if(x){set([...ids,x].map(link));drawInspector()}}));
      control=out;
    }
  }else if(type==='Checkbox'){
    control=el('input',{attrs:{type:'checkbox','aria-label':key}});control.checked=val;control.onchange=()=>set(control.checked);
  }else if(type==='Empty')control=el('span',{text:'No value'});
  else{
    const input=el(type==='Array'?'textarea':'input',{attrs:type==='Array'?{rows:2,'aria-label':key}:{type:type==='Number'?'number':'text','aria-label':key,step:'any'}});
    input.value=type==='Array'?JSON.stringify(val):val;
    input.onchange=()=>{
      try{
        const v=type==='Number'?Number(input.value):type==='Array'?JSON.parse(input.value):input.value;
        if(type==='Number'&&(!input.value||!Number.isFinite(v)))throw Error('Enter a number.');
        if(type==='Array'){
          if(!Array.isArray(v))throw Error('Enter a JSON array.');
          parse(serialize({version:1,entries:[{id:'check',title:'check',kind:'task',properties:{value:v}}]}));
        }
        set(v);
      }catch(err){tell(err.message);input.value=type==='Array'?JSON.stringify(val):val}
    };
    control=input;
  }
  return el('div',{className:'property'},el('div',{className:'prop-top'},el('strong',{text:key}),choose,
    button('×',()=>{delete e.properties[key];if(e.propertyTypes)delete e.propertyTypes[key];updateEntry();drawFilters();drawInspector()},{'aria-label':'Remove '+key})),control);
}
function drawInspector(){
  const panel=$('inspector'), e=byId.get(activeId);
  panel.hidden=!e;
  if(!e){panel.replaceChildren();return}
  const title=fieldText('Title',e.title,(v,input)=>{if(v.trim()){e.title=v.trim();updateEntry()}else input.value=e.title});
  const kind=wrap('Kind',select('Kind',[...new Set([...KINDS,e.kind])].map(x=>[x,txt(x)]),e.kind,x=>{e.kind=x;updateEntry();drawFilters()}));
  const s=e.properties.status;
  const status=wrap('Status',select('Status',[['','No status'],...[...new Set([...STATES,...(typeof s==='string'?[s]:[])])].map(x=>[x,txt(x)])],s,x=>{if(x)e.properties.status=x;else delete e.properties.status;updateEntry();drawFilters()}));
  const relationFields=['project','stream'].filter(k=>e.properties[k]===undefined||isLink(e.properties[k])).map(k=>wrap(txt(k),select(txt(k),[['','None'],...doc.entries.filter(x=>x.kind===k&&x.id!==e.id).map(x=>[x.id,x.title]),...references(e.properties[k]).filter(id=>id&&!doc.entries.some(x=>x.id===id&&x.kind===k)).map(id=>[id,byId.get(id)?.title??'Missing: '+id])],references(e.properties[k])[0],x=>{if(x)e.properties[k]=link(x);else delete e.properties[k];updateEntry();drawFilters();drawInspector()})));
  const links=Object.entries(e.properties).flatMap(([k,v])=>references(v).filter(id=>byId.has(id)).map(id=>[k,id]));
  const back=doc.entries.filter(x=>x.id!==e.id&&Object.values(x.properties).some(v=>references(v).includes(e.id)));
  const linkSection=el('div',{className:'relations'});
  for(const [k,id] of links)linkSection.append(button('↗ '+byId.get(id).title,()=>show(id),{title:'Open '+k}));
  for(const related of back)linkSection.append(button('← '+related.title,()=>show(related.id),{title:'Linked from '+related.title}));
  const generic=Object.entries(e.properties).filter(([k,v])=>!(k==='status'&&typeof v==='string')&&(!['project','stream'].includes(k)||!isLink(v)));
  const addForm=el('form',{className:'add-property'});
  const newKey=el('input',{attrs:{placeholder:'Property name','aria-label':'Property name'}});
  addForm.append(newKey,el('button',{text:'Add property',attrs:{type:'submit'}}));
  addForm.onsubmit=event=>{
    event.preventDefault();const k=newKey.value.trim();
    if(!propKey(k)||Object.hasOwn(e.properties,k)){tell('Choose a new property name.');return}
    e.properties[k]='';updateEntry();drawFilters();drawInspector();
  };
  panel.replaceChildren(el('div',{className:'bar'},el('h2',{text:'Entry'}),button('×',()=>show(null),{'aria-label':'Close editor'})),
    title,el('div',{className:'split'},kind,status),...relationFields,fieldText('Notes',e.notes,v=>{e.notes=v;updateEntry()},true),
    ...(links.length||back.length?[el('h3',{text:'Linked entries'}),linkSection]:[]),
    el('h3',{text:'Properties'}),...generic.map(([k,v])=>propertyEditor(e,k,v)),addForm,
    el('div',{className:'editor-foot'},el('code',{text:e.id}),button('Delete entry',()=>{
      if(!confirm('Delete '+e.title+' and unlink it from other entries?'))return;
      removeEntry(doc,e.id);activeId=null;changed();draw();
    })));
}
function add(){
  const id=crypto.randomUUID(), row={id,kind:'task',title:'Untitled entry',properties:{status:'next'},notes:''};
  doc.entries.unshift(row);activeId=id;changed();draw();
  const input=$('inspector').querySelector('input');input?.focus();input?.select();
}
function draw(){refreshIndex();updateHeader();drawViews();drawFilters();drawRows();drawInspector()}
function load(data,name,handle=null,legacy=null,github=null){
  remote=github;rememberDocument();doc=data;fileName=name;fileHandle=handle;fallbackFile=legacy;dirty=false;isSample=false;activeId=null;drafts.clear();current='focus';draw();
}
function discard(){return !dirty||confirm('Discard unsaved changes?')}
function fail(e){if(e.name!=='AbortError')tell(e.message||'Could not open or save the file.')}
async function openLocal(){
  if(working)return;
  working=true;updateHeader();
  try{
    if(!window.showOpenFilePicker){$('importer').click();return}
    const [h]=await window.showOpenFilePicker({types:[{description:'Backlog JSON',accept:{'application/json':['.json']}}]});
    const f=await h.getFile();load(parse(await f.text()),f.name,h);
  }catch(e){if(e.name==='SecurityError')$('importer').click();else fail(e)}finally{working=false;updateHeader()}
}
function chooseSource(mode) {
  return new Promise(resolve=>{
    const d=$('sourcePicker');
    $('sourceTitle').textContent=mode==='save'?'Save as':'Open document';
    let choice=null;
    const finish=value=>{choice=value;d.close()};
    $('sourceLocal').onclick=()=>finish('local');
    $('sourceGitHub').onclick=()=>finish('github');
    $('sourceCancel').onclick=()=>finish(null);
    d.addEventListener('close',()=>resolve(choice),{once:true});
    d.showModal();
  });
}
function emptyBacklog(){return {version:1,title:'Backlog',entries:[],views:structuredClone(DEFAULT_VIEWS)}}
async function open(){
  if(working||$('sourcePicker').open||!discard())return;
  const source=await chooseSource('open');
  if(source==='local')return openLocal();
  if(source!=='github')return;
  working=true;updateHeader();
  try{
    const f=await chooseGitHubFile({newText:serialize(emptyBacklog()),validate:parse});
    if(f) {load(parse(f.text),f.path.split('/').pop(),null,null,f);tell('Opened '+f.path)}
  }catch(e){fail(e)}finally{working=false;updateHeader()}
}
$('importer').addEventListener('change',async()=>{
  const f=$('importer').files[0];if(!f)return;
  try{load(parse(await f.text()),f.name,null,f)}catch(e){fail(e)}
  $('importer').value='';
});
function download(){
  const name=isSample?'backlog.json':fileName;
  const url=URL.createObjectURL(new Blob([serialize(doc)],{type:'application/json'}));
  const a=el('a',{attrs:{href:url,download:name}});a.click();setTimeout(()=>URL.revokeObjectURL(url),1500);
  tell('Downloaded '+name+' — your open file was not changed.');
}
async function saveAs(){
  document.activeElement?.blur();
  if(working||$('sourcePicker').open)return;
  const source=await chooseSource('save');
  if(!source)return;
  if(source==='local')return saveLocal(true);
  working=true;updateHeader();
  try{
    const text=serialize(doc);parse(text);
    const f=await chooseGitHubFile({mode:'save',newText:text,suggestedName:isSample?'backlog.json':fileName,validate:parse});
    if(f){remote=f;rememberDocument();fileHandle=null;fallbackFile=null;fileName=f.path.split('/').pop();isSample=false;dirty=serialize(doc)!==text;tell('Saved '+f.path+' to GitHub')}
  }catch(e){fail(e)}finally{working=false;updateHeader()}
}
async function save(){
  document.activeElement?.blur();
  if(working||$('sourcePicker').open)return;
  if(!remote&&!fileHandle)return saveAs();
  if(!remote)return saveLocal();
  working=true;updateHeader();
  try{
    const text=serialize(doc);parse(text);
    const f=await remote.provider.write(remote.path,text,{sha:remote.sha});
    remote={provider:remote.provider,...f};
    dirty=serialize(doc)!==text;tell('Saved '+remote.path+' to GitHub');
  }catch(e){fail(e)}finally{working=false;updateHeader()}
}
async function saveLocal(as=false){
  document.activeElement?.blur();
  if(working)return;
  try{
    if((as||!fileHandle)&&!window.showSaveFilePicker){download();return}
    const h=(!as&&fileHandle)||await window.showSaveFilePicker({suggestedName:isSample?'backlog.json':fileName,types:[{description:'Backlog JSON',accept:{'application/json':['.json']}}]});
    working=true;updateHeader();
    const text=serialize(doc);
    parse(text);
    const w=await h.createWritable();
    try{await w.write(text);await w.close()}catch(e){try{await w.abort()}catch{}throw e}
    remote=null;rememberDocument();fileHandle=h;fallbackFile=null;fileName=h.name;isSample=false;dirty=serialize(doc)!==text;
    tell('Saved '+fileName);
  }catch(e){if(e.name==='SecurityError')download();else fail(e)}
  finally{working=false;updateHeader()}
}
async function reload(){
  if(working)return;
  if(remote){
    if(!discard())return;
    working=true;updateHeader();
    try{
      const f=await remote.provider.read(remote.path);
      load(parse(f.text),f.path.split('/').pop(),null,null,{provider:remote.provider,...f});tell('Reloaded '+f.path);
    }catch(e){fail(e)}finally{working=false;updateHeader()}
    return;
  }
  if(!fileHandle){tell(fallbackFile?'Reopen the JSON to reload it.':'Open a saved JSON file first.');return}
  if(!discard())return;
  try{
    const f=await fileHandle.getFile();load(parse(await f.text()),f.name,fileHandle);tell('Reloaded '+f.name);
  }catch(e){fail(e)}
}
function saveView(){
  const v=structuredClone(view());
  const i=doc.views.findIndex(x=>x.id===v.id);
  doc.views[i]=v;changed();tell('View updated. Save the JSON to keep it.');
}
function createView(){
  const label=prompt('View name');if(!label?.trim())return;
  const id=crypto.randomUUID();
  doc.views.push({...structuredClone(view()),id,label:label.trim()});current=id;changed();draw();
}
function resetView(){
  drafts.delete(current);drawFilters();drawRows();
}
const commands=[
  ['Open document',open],['Save',save],['Save as',saveAs],['Reload open file',reload],['Download a JSON copy',download],['Forget saved GitHub login',()=>{forgetGitHubLogin();tell('Saved GitHub login removed. Current document remains open until you leave the page.')}],
  ['New entry',add],['Save current view settings',saveView],['Save as new view',createView],
  ['Reset unsaved view settings',resetView],['Load sample backlog',()=>{if(!working&&discard()){load(sample(),'Sample backlog');isSample=true;updateHeader()}}],
  ['New empty backlog',()=>{if(!working&&discard()){load({version:1,title:'Backlog',entries:[],views:structuredClone(DEFAULT_VIEWS)},'backlog.json');changed()}}]
];
function drawCommands(){
  const term=$('commandQuery').value.toLowerCase();
  $('commandList').replaceChildren(...commands.filter(([label])=>label.toLowerCase().includes(term)).map(([label,act])=>button(label,()=>{$('palette').close();act()})));
}
function palette(){
  if($('palette').open||document.querySelector('dialog[open]')||working)return;
  $('commandQuery').value='';drawCommands();$('palette').showModal();$('commandQuery').focus();
}
$('commandQuery').oninput=drawCommands;
$('commandQuery').onkeydown=e=>{if(e.key==='Enter')$('commandList').querySelector('button')?.click()};
$('open').onclick=open;$('save').onclick=save;$('saveAs').onclick=saveAs;$('add').onclick=add;$('commands').onclick=palette;
window.addEventListener('keydown',e=>{
  if(e.metaKey||e.ctrlKey){
    if(e.key.toLowerCase()==='k'){e.preventDefault();palette()}
    if(e.key.toLowerCase()==='s'){e.preventDefault();save()}
  }
});
window.addEventListener('beforeunload',e=>{if(dirty){e.preventDefault();e.returnValue=''}});
draw();
restoreDocument();
