export const KINDS = ['project', 'stream', 'task', 'idea', 'decision', 'question'];
export const STATES = ['now','blocked','ready','next','later','done'];
export const DEFAULT_VIEWS = [
  {id:'focus', label:'Focus', layout:'board', filter:{status:['blocked','now','ready','next']}, group:'status', sort:'title', direction:'asc'},
  {id:'all', label:'All Entries', layout:'list', filter:{}, group:'', sort:'title', direction:'asc'}
];
const object = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const string = v => typeof v === 'string';
export const link = id => ({ref:id});
export const isLink = value => object(value) && typeof value.ref === 'string';
function propertyValue(v) {
  return v === null || ['string','number','boolean'].includes(typeof v) || isLink(v) || (Array.isArray(v) && v.every(x => !Array.isArray(x) && propertyValue(x)));
}
export function parse(text) {
  const d = JSON.parse(text);
  if (!object(d) || d.version !== 1 || !Array.isArray(d.entries)) throw Error('Expected a Flat Backlog JSON document (version 1).');
  const ids=new Set();
  for (const e of d.entries) {
    if (!object(e) || !string(e.id) || !e.id.trim() || ids.has(e.id) || !string(e.kind) || !e.kind.trim() ||
        !string(e.title) || !e.title.trim() || (e.notes !== undefined && !string(e.notes)) ||
        (e.properties !== undefined && (!object(e.properties) || !Object.values(e.properties).every(propertyValue)))) {
      throw Error('Each entry needs a unique ID, a kind, a title and valid properties.');
    }
    ids.add(e.id);
    e.properties ??= {};
  }
  const found = new Map();
  if (Array.isArray(d.views)) for (const v of d.views) {
    if (!object(v) || !string(v.id) || !v.id.trim() || !string(v.label)) continue;
    const filter = object(v.filter) ? v.filter : {};
    found.set(v.id, {...v, filter, layout:v.layout==='board'?'board':'list'});
  }
  for (const v of DEFAULT_VIEWS) if (!found.has(v.id)) found.set(v.id,structuredClone(v));
  d.views = [...DEFAULT_VIEWS.map(v=>found.get(v.id)), ...[...found.values()].filter(v=>!DEFAULT_VIEWS.some(x=>x.id===v.id))];
  return d;
}
export const serialize = doc => JSON.stringify(doc,null,2)+'\n';
export const field = (e,k) => k==='kind'||k==='title'||k==='id' ? e[k] : (Object.hasOwn(e.properties,k) ? e.properties[k] : undefined);
export const references = value => (Array.isArray(value) ? value : [value]).filter(isLink).map(x=>x.ref);
export function display(value, byId) {
  if (isLink(value)) return byId.get(value.ref)?.title ?? 'Missing: '+value.ref;
  if (Array.isArray(value)) return value.map(x=>display(x,byId)).join(', ');
  return value == null ? '' : String(value);
}
export function keys(entries) {
  return ['title','kind','status',...new Set(entries.flatMap(e=>Object.keys(e.properties)).filter(x=>!['title','kind','status','id'].includes(x)))];
}
export function values(entries,key) {
  if (!key) return [];
  const flat = v => Array.isArray(v)?v:[v];
  const set = new Set(entries.flatMap(e=>flat(field(e,key))).filter(v=>v!==null&&v!==undefined&&v!=='').map(v=>isLink(v)?v.ref:String(v)));
  return [...set].sort((a,b)=>a.localeCompare(b));
}
const includes = (value, matches) => (Array.isArray(value)?value:[value]).some(x=>matches.includes(isLink(x)?x.ref:String(x??'')));
export function selectEntries(doc, view, byId = new Map(doc.entries.map(e=>[e.id,e]))) {
  const q = (typeof view.search==='string'?view.search:'').trim().toLocaleLowerCase();
  const list=doc.entries.filter(e=>Object.entries(view.filter??{}).every(([key, matches])=>!Array.isArray(matches)||!matches.length||includes(field(e,key),matches)) &&
    (!q || [e.title,e.kind,e.notes,...Object.values(e.properties).map(value=>display(value,byId))].some(t=>String(t??'').toLocaleLowerCase().includes(q))));
  const sort=typeof view.sort==='string'&&view.sort?view.sort:'title';
  const dir=view.direction==='desc'?-1:1;
  list.sort((a,b)=>{
    const x=field(a,sort),y=field(b,sort);
    return dir*((typeof x==='number'&&typeof y==='number')?x-y:display(x,byId).localeCompare(display(y,byId),undefined,{numeric:true,sensitivity:'base'})) || a.title.localeCompare(b.title);
  });
  return list;
}
export function groupEntries(rows,key,byId,seed=[]) {
  if (!key) return [{key:'',label:'',rows}];
  const g=new Map(seed.map(v=>[v,{key:v,label:byId.get(v)?.title??v,rows:[]}]));
  for (const row of rows) {
    const val=field(row,key);
    const id=isLink(val)?val.ref:(val===undefined||val===null||val===''?'':display(val,byId));
    if (!g.has(id)) g.set(id,{key:id,label:display(val,byId)||'Ungrouped',rows:[]});
    g.get(id).rows.push(row);
  }
  return [...g.values()];
}
export function removeEntry(doc,id) {
  doc.entries = doc.entries.filter(e=>e.id!==id);
  for (const entry of doc.entries) for (const [k,v] of Object.entries(entry.properties)) {
    if (isLink(v)&&v.ref===id) delete entry.properties[k];
    if (Array.isArray(v)) entry.properties[k]=v.filter(x=>!isLink(x)||x.ref!==id);
  }
}
