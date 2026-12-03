import { parseDocument, stringify as yamlStringify } from 'yaml';
import { encode, decode } from '@toon-format/toon';
import { countTokens } from 'gpt-tokenizer';
export function assertJSON(value, depth=0, seen=new Set()) {
  if(depth>100) throw Error('Maximum nesting exceeded');
  if(value===null || typeof value==='string' || typeof value==='boolean' || (typeof value==='number' && Number.isFinite(value))) return value;
  if(typeof value!=='object' || seen.has(value)) throw Error('Expected independent JSON-compatible values');
  if(!Array.isArray(value) && Object.getPrototypeOf(value)!==Object.prototype && Object.getPrototypeOf(value)!==null) throw Error('Unsupported object type');
  seen.add(value);
  for(const item of Object.values(value)) assertJSON(item,depth+1,seen);
  return value;
}
export const formats={
  json:{label:'JSON',ext:'json',parse:JSON.parse,write:(v,compact)=>JSON.stringify(v,null,compact?0:2)},
  yaml:{label:'YAML',ext:'yaml',parse:s=>{const d=parseDocument(s,{version:'1.2',strict:true,uniqueKeys:true});if(d.errors.length||d.warnings.length)throw Error([...d.errors,...d.warnings].map(e=>e.message).join('; '));return d.toJS({maxAliasCount:0});},write:v=>yamlStringify(v,{lineWidth:0,blockQuote:'literal',aliasDuplicateObjects:false})},
  toon:{label:'TOON',ext:'toon',parse:s=>decode(s,{strict:true}),write:v=>encode(v)}
};
export function read(key,text){return assertJSON(formats[key].parse(text))}
export function write(key,value,compact=false){return formats[key].write(assertJSON(value),compact)}
export function equal(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
}
export function metrics(source){return {tokens:countTokens(source),bytes:new TextEncoder().encode(source).length,chars:[...source].length,lines:source.split('\n').length-(source.endsWith('\n')?1:0)}}
export function measure(key,value,compact=false){
  const text=write(key,value,compact);const parsed=read(key,text);
  const encodeTimes=[],decodeTimes=[];
  for(let i=0;i<7;i++){let t=performance.now();write(key,value,compact);encodeTimes.push(performance.now()-t);t=performance.now();read(key,text);decodeTimes.push(performance.now()-t)}
  const median=a=>a.sort((x,y)=>x-y)[3];
  return {encode:median(encodeTimes),decode:median(decodeTimes),equal:equal(value,parsed)};
}
