import { formats,read,write,equal,metrics,measure } from './formats.js';
import { demo,names } from './demos.js';
import { sourceEditor } from './source-editor.js';
const $=id=>document.getElementById(id);
const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const keys=Object.keys(formats), editors={};let data, active='note',fileName='note',custom=false,yamlMode=$('yaml-mode').value,refs=$('yaml-refs').checked;
let metricsTimer;
function status(s){$('status').textContent=s}
function btn(label,fn){const b=node('button',label);b.type='button';b.onclick=fn;return b}
function save(key){const url=URL.createObjectURL(new Blob([editors[key].area.value],{type:'text/plain;charset=utf-8'}));const a=node('a');a.href=url;a.download=fileName+'.'+formats[key].ext;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
for(const key of keys){
  const wrap=node('article',undefined,'editor'),head=node('header'),actions=node('div',undefined,'actions'),host=node('div',undefined,'source-host'),info=node('div',undefined,'editor-info');
  const area=sourceEditor(key,host,()=>{editors[key].dirty=true;wrap.classList.add('dirty');wrap.classList.remove('error');info.textContent='Unsaved source · Apply to synchronize';clearTimeout(metricsTimer);metricsTimer=setTimeout(updateSummary,180)},()=>apply(key));
  actions.append(btn('Apply',()=>apply(key)),btn('Copy',async()=>{try{await navigator.clipboard.writeText(area.value);status(formats[key].label+' copied')}catch(e){status('Clipboard unavailable')}}),btn('Save',()=>save(key)));
  head.append(node('b',formats[key].label),actions);wrap.append(head,host,info);$('editors').append(wrap);editors[key]={wrap,area,info,dirty:false};
}
function confirmDiscard(except){return !keys.some(k=>k!==except&&editors[k].dirty)||confirm('Discard unapplied edits in other sources?')}
function apply(key){
  if(!confirmDiscard(key))return;
  try{const next=read(key,editors[key].area.value);for(const k of keys){const s=write(k,next,$('compact').checked,yamlMode,refs);if(!equal(read(k,s),next))throw Error(k+' cannot preserve this document')};data=next;refresh(key);status(formats[key].label+' applied')}
  catch(e){editors[key].wrap.classList.add('error');editors[key].info.textContent=e.message;status('Source not applied')}
}
function refresh(preserve){
  for(const k of keys){const e=editors[k];if(k!==preserve)e.area.value=write(k,data,$('compact').checked,yamlMode,refs);e.dirty=false;e.wrap.classList.remove('dirty','error');try{e.info.textContent=equal(read(k,e.area.value),data)?'Round trip ✓ · semantic match':'Round trip differs'}catch(err){e.info.textContent=err.message;e.wrap.classList.add('error')}}
  updateSummary();renderPreview();
}
function updateSummary(){
  const m=keys.map(k=>metrics(editors[k].area.value));const max=Math.max(1,...m.map(x=>x.tokens));const root=$('summary');root.replaceChildren();
  keys.forEach((k,i)=>{const s=node('div',undefined,'stat'),track=node('div',undefined,'track'),fill=node('div');fill.style.width=(m[i].tokens/max*100)+'%';track.append(fill);const pct=m[0].tokens?Math.round((1-m[i].tokens/m[0].tokens)*100):0;s.append(node('span',formats[k].label),node('strong',m[i].tokens.toLocaleString()+' tokens'),track,node('small',m[i].bytes.toLocaleString()+' bytes · '+m[i].lines+' lines'+(i?' · '+(pct>=0?'-'+pct:'+'+(-pct))+'% vs JSON':'')));root.append(s)})
}
function loadDemo(){active=$('demo').value;custom=false;fileName=active;data=demo(active,Number($('count').value));$('quantity').hidden=!['panels','assignments'].includes(active);$('count-label').value=$('count').value;refresh();status('Demo loaded')}
$('demo').onchange=()=>{if(confirmDiscard())loadDemo();else $('demo').value=active};
$('reset').onclick=()=>{if(confirmDiscard())loadDemo()};
$('count').oninput=()=>{$('count-label').value=$('count').value};$('count').onchange=()=>{if(confirmDiscard())loadDemo()};
$('compact').onchange=()=>{if(!confirmDiscard()){ $('compact').checked=!$('compact').checked;return}refresh()};
$('yaml-mode').onchange=()=>{if(!confirmDiscard()){ $('yaml-mode').value=yamlMode;return}yamlMode=$('yaml-mode').value;refresh();status('YAML style: '+yamlMode)};
$('yaml-refs').onchange=()=>{if(!confirmDiscard()){ $('yaml-refs').checked=refs;return}refs=$('yaml-refs').checked;refresh();status(refs?'Identical object reuse enabled':'Identical object reuse disabled')};
$('open').onclick=()=>$('file').click();$('file').onchange=async()=>{const f=$('file').files[0];if(!f)return;try{if(!confirmDiscard())return;if(f.size>2e6)throw Error('Maximum source size is 2 MB');const ext=f.name.split('.').pop().toLowerCase(),key=ext==='yml'?'yaml':ext;if(!formats[key])throw Error('Unknown format');const next=read(key,await f.text());for(const k of keys)if(!equal(read(k,write(k,next,$('compact').checked,yamlMode,refs)),next))throw Error('Round trip differs: '+k);data=next;custom=true;fileName=f.name.replace(/\.[^.]+$/,'');$('quantity').hidden=true;refresh();status('Opened '+f.name)}catch(e){status(e.message)}finally{$('file').value=''}};
$('benchmark').onclick=()=>{if(keys.some(k=>editors[k].dirty)){status('Apply edits before benchmarking');return}try{for(const k of keys){const m=measure(k,data,$('compact').checked,yamlMode,refs);editors[k].info.textContent=(m.equal?'Round trip ✓':'Round trip differs')+' · encode '+m.encode.toFixed(2)+' ms · parse '+m.decode.toFixed(2)+' ms'}status('Median of 7 runs; local device')}catch(e){status(e.message)}};
const svgNS='http://www.w3.org/2000/svg';
function facade(count=72){const s=document.createElementNS(svgNS,'svg');s.setAttribute('viewBox','0 0 360 200');s.setAttribute('role','img');s.setAttribute('aria-label','Illustrative facade grid');for(let i=0;i<Math.min(count,240);i++){const r=document.createElementNS(svgNS,'rect'),cols=12,rows=Math.ceil(Math.min(count,240)/cols);r.setAttribute('x',4+(i%cols)*29);r.setAttribute('y',4+Math.floor(i/cols)*190/rows);r.setAttribute('width',26);r.setAttribute('height',Math.max(2,190/rows-3));r.setAttribute('fill','currentColor');r.setAttribute('opacity',[.17,.38,.62][i%3]);s.append(r)}return s}
function table(rows){const wrap=node('div',undefined,'table-wrap');if(!rows.length){wrap.textContent='No records';return wrap}const cols=[...new Set(rows.slice(0,100).flatMap(r=>r&&typeof r==='object'?Object.keys(r):['value']))];const t=node('table',undefined,'data-table'),thead=node('thead'),tr=node('tr');for(const c of cols)tr.append(node('th',c));thead.append(tr);t.append(thead);const body=node('tbody');for(const r of rows){const row=node('tr');for(const c of cols){const v=r&&typeof r==='object'?r[c]:r;row.append(node('td',v===undefined?'':typeof v==='object'?JSON.stringify(v):String(v)))}body.append(row)}t.append(body);wrap.append(t);return wrap}
function block(b){const el=node('div',undefined,'preview-block');if(!b||typeof b!=='object')return node('pre',JSON.stringify(b));if(Array.isArray(b.children)){const g=node('div',undefined,'preview-grid');for(const child of b.children)g.append(block(child));if(b.layout==='vertical-flow')g.style.gridTemplateColumns='1fr';el.append(g)}else if(b.type==='image'){el.append(facade(),node('p',String(b.data?.caption??'Image reference'),'subtle'))}else if(b.type==='markdown'){el.append(node('pre',String(b.data?.markdown??'')))}else el.append(node('pre',JSON.stringify(b.data??b,null,2)));return el}
function renderPreview(){const root=$('preview');root.replaceChildren();$('preview-kind').textContent=custom?'Imported source':names[active];if(data&&typeof data==='object'){root.append(node('h2',String(data.title??data.name??data.modelId??fileName),'preview-title'));if(data.site&&Array.isArray(data.pages)&&Array.isArray(data.templates)){const sections=['pages','templates','components','collections','assets'];const grid=node('div',undefined,'preview-grid');for(const k of sections){const b=node('div',undefined,'preview-block');b.append(node('h3',k),node('div',String(data[k]?.length??0),'metric-value'));grid.append(b)}root.append(node('p',String(data.site.name??'Website')+' · full site document snapshot','subtle'),grid);return}if(data.format==='penbook'&&data.root){root.append(block(data.root));return}if(Array.isArray(data.records)||Array.isArray(data.assignments)){const rows=data.records??data.assignments;root.append(node('p',rows.length+' objects','subtle'),table(rows));return}if(data.type==='view'){const g=node('div',undefined,'preview-grid'),a=node('div',undefined,'preview-block'),b=node('div',undefined,'preview-block');a.append(facade(),node('p','Illustrative geometry · not a CAD render','subtle'));b.append(node('h3','Camera and appearance'),node('pre',JSON.stringify({camera:data.camera,style:data.style},null,2)));g.append(a,b);root.append(g);return}if(Array.isArray(data)&&data.every(x=>x&&typeof x==='object')){root.append(table(data));return}}root.append(node('pre',JSON.stringify(data,null,2)))}
loadDemo();
