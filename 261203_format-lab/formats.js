import { parseYAML, stringifyYAML } from './yaml-format.js';
import { countTokens } from 'gpt-tokenizer';
import { parseTree, printParseErrorCode } from 'jsonc-parser';
import JSON5 from 'json5';
import Hjson from 'hjson';
import { encode, decode } from '@toon-format/toon';

export function assertJSON(value, depth=0, seen=new Set()) {
  if(depth>100) throw Error('Maximum nesting exceeded');
  if(value===null || typeof value==='string' || typeof value==='boolean' || (typeof value==='number' && Number.isFinite(value))) return value;
  if(typeof value!=='object' || seen.has(value)) throw Error('Expected independent JSON-compatible values');
  if(!Array.isArray(value) && Object.getPrototypeOf(value)!==Object.prototype && Object.getPrototypeOf(value)!==null) throw Error('Unsupported object type');
  seen.add(value);
  for(const item of Object.values(value)) assertJSON(item,depth+1,seen);
  return value;
}

// Native JSON remains valid in every layout; only whitespace differs.
export function adaptiveJSON(value, width=100){
  const primitive=v=>v===null||typeof v!=='object';
  const pad=n=>'  '.repeat(n);
  function render(v,level,prefix=0){
    if(primitive(v))return JSON.stringify(v);
    const arr=Array.isArray(v), entries=arr?v.map((x,i)=>[i,x]):Object.entries(v);
    const [open,close]=arr?['[',']']:['{','}'];
    if(!entries.length)return open+close;
    if(entries.every(([,x])=>primitive(x))){
      const inline=open+entries.map(([k,x])=>(arr?'':JSON.stringify(k)+': ')+JSON.stringify(x)).join(', ')+close;
      if(pad(level).length+prefix+inline.length<=width)return inline;
    }
    return open+'\n'+entries.map(([k,x])=>{
      const label=arr?'':JSON.stringify(k)+': ';
      return pad(level+1)+label+render(x,level+1,label.length);
    }).join(',\n')+'\n'+pad(level)+close;
  }
  return render(value,0);
}
function jsonText(v,compact,options){
  const style=options.style??(compact?'compact':'pretty');
  return style==='adaptive'?adaptiveJSON(v):JSON.stringify(v,null,style==='compact'?0:2);
}
function parseJSONC(source){
  const errors=[];
  const root=parseTree(source,errors,{allowTrailingComma:true,disallowComments:false});
  if(errors.length||!root)throw Error(errors.length?printParseErrorCode(errors[0].error)+' at offset '+errors[0].offset:'Expected JSONC value');
  function unpack(n,depth=0){
    if(depth>100)throw Error('Maximum nesting exceeded');
    if(n.type==='object'){
      const pairs=n.children??[],keys=new Set();
      return Object.fromEntries(pairs.map(p=>{
        const [k,v]=p.children??[];
        if(!k||!v||keys.has(k.value))throw Error('Invalid or duplicate object key');
        keys.add(k.value);return [k.value,unpack(v,depth+1)];
      }));
    }
    if(n.type==='array')return (n.children??[]).map(x=>unpack(x,depth+1));
    return n.value;
  }
  return unpack(root);
}
function jsoncText(v,compact,options){
  let s=jsonText(v,compact,options);
  if(options.trailing && options.style!=='compact' && !compact){
    const lines=s.split('\n');
    s=lines.map((line,i)=>/^[ \t]*[}\]]/.test(lines[i+1]??'')?line+',':line).join('\n');
  }
  return s;
}
function hjsonText(v,options){
  const config={space:2,eol:'\n',bracesSameLine:true,emitRootBraces:options.rootBraces!==false,condense:options.condense?100:0,quotes:options.quoteAll?'all':'min',multiline:options.quoteAll?'off':'std'};
  // Hjson's root shorthand and multiline strings have edge cases.
  // Detect rather than silently lose data; fall back to explicit quoting if necessary.
  let s=Hjson.stringify(v,config);
  try{if(equal(Hjson.parse(s),v))return s}catch{}
  s=Hjson.stringify(v,{...config,quotes:'all',multiline:'off',emitRootBraces:true});
  if(!equal(Hjson.parse(s),v))throw Error('Hjson cannot preserve this value');
  return s;
}
export const formats={
  json:{label:'JSON',ext:'json',description:'Standard JSON; native JavaScript parsing.',parse:JSON.parse,write:(v,c,m,r,o)=>jsonText(v,c,o)},
  jsonc:{label:'JSONC',ext:'jsonc',description:'JSON with comments and optional trailing commas.',parse:parseJSONC,write:(v,c,m,r,o)=>jsoncText(v,c,o)},
  json5:{label:'JSON5',ext:'json5',description:'Unquoted identifier keys, single quotes and relaxed syntax.',parse:s=>JSON5.parse(s),write:(v,c,m,r,o)=>JSON5.stringify(v,{space:o.compact?0:2,quote:o.doubleQuotes?'"':"'"})},
  hjson:{label:'Hjson',ext:'hjson',description:'Human-oriented JSON with optional commas, quotes and multiline strings.',parse:s=>Hjson.parse(s),write:(v,c,m,r,o)=>hjsonText(v,o)},
  yaml:{label:'YAML',ext:'yaml',description:'Block / flow syntax, optional native aliases and experimental tables.',parse:parseYAML,write:(v,c,m,r)=>stringifyYAML(v,m,r)},
  toon:{label:'TOON',ext:'toon',description:'Token-oriented JSON encoding with compact tabular arrays.',parse:s=>decode(s,{strict:true}),write:(v,c,m,r,o)=>encode(v,{delimiter:o.delimiter??','})}
};
export function read(key,text){return assertJSON(formats[key].parse(text))}
export function write(key,value,compact=false,yamlMode='block',refs=false,options={}){return formats[key].write(assertJSON(value),compact,yamlMode,refs,options)}
export function equal(a,b){
  if(a===b)return true;
  if(!a||!b||typeof a!=='object'||typeof b!=='object'||Array.isArray(a)!==Array.isArray(b))return false;
  const keys=Object.keys(a);return keys.length===Object.keys(b).length&&keys.every(k=>Object.hasOwn(b,k)&&equal(a[k],b[k]));
}
export function metrics(source){return {tokens:countTokens(source),bytes:new TextEncoder().encode(source).length,chars:[...source].length,lines:source.split('\n').length-(source.endsWith('\n')?1:0)}}
export function measure(key,value,compact=false,yamlMode='block',refs=false,options={}){
  const text=write(key,value,compact,yamlMode,refs,options);const parsed=read(key,text);
  const encodeTimes=[],decodeTimes=[];
  for(let i=0;i<7;i++){let t=performance.now();write(key,value,compact,yamlMode,refs,options);encodeTimes.push(performance.now()-t);t=performance.now();read(key,text);decodeTimes.push(performance.now()-t)}
  const median=a=>a.sort((x,y)=>x-y)[3];
  return {encode:median(encodeTimes),decode:median(decodeTimes),equal:equal(value,parsed)};
}
