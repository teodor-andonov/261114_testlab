import {zip,unzip} from './zip.js';
import {safeHref} from './links.js';
const ns='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const rels='http://schemas.openxmlformats.org/package/2006/relationships';
const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
const rns=office.slice(0,-1);
const xmlHead='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c])).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'');
const wrap=(tag,inner)=>'<w:'+tag+' xmlns:w="'+ns+'" xmlns:r="'+rns+'">'+inner+'</w:'+tag+'>';
const val=(tag,value)=>'<w:'+tag+' w:val="'+esc(value)+'"/>';
const child=(el,k)=>el&&[...el.children].find(c=>c.localName===k);
const all=(el,k)=>el?[...el.getElementsByTagNameNS('*',k)]:[];
const attr=(el,k='val')=>el?.getAttributeNS(ns,k)??el?.getAttribute('w:'+k)??el?.getAttribute(k);
const on=el=>el&&!['false','0','off','none'].includes(attr(el));
const listTag=n=>['UL','OL'].includes(n?.tagName);
const taskTag=n=>n?.tagName==='UL'&&n.hasAttribute('data-task-list');
function runProps(f){
  const s=(f.code?val('rStyle','InlineCode'):'')+(f.b?'<w:b/>':'')+(f.i?'<w:i/>':'')+(f.strike?'<w:strike/>':'')+(f.highlight?val('highlight','yellow'):'')+(f.u?val('u','single'):'')+(f.vert?val('vertAlign',f.vert):'');
  return s?'<w:rPr>'+s+'</w:rPr>':'';
}
function textRuns(text,flags={}){
  return String(text).split(/(\n|\t)/).filter(Boolean).map(t=>'<w:r>'+runProps(flags)+(t==='\n'?'<w:br/>':t==='\t'?'<w:tab/>':'<w:t xml:space="preserve">'+esc(t)+'</w:t>')+'</w:r>').join('');
}
function inline(node,ctx,flags={}){
  if(node.nodeType===3)return textRuns(node.nodeValue,flags);
  if(node.nodeType!==1)return '';
  const t=node.tagName,f={...flags};
  if(t==='BR')return '<w:r>'+runProps(f)+'<w:br/></w:r>';
  if(['B','STRONG'].includes(t))f.b=true;
  if(['I','EM'].includes(t))f.i=true;
  if(['S','STRIKE','DEL'].includes(t))f.strike=true;
  if(t==='U')f.u=true;
  if(t==='MARK')f.highlight=true;
  if(t==='CODE')f.code=true;
  if(t==='SUP')f.vert='superscript';
  if(t==='SUB')f.vert='subscript';
  const content=[...node.childNodes].map(c=>inline(c,ctx,f)).join('');
  if(t==='A'){
    const href=safeHref(node.getAttribute('href'));
    if(!href)return content;
    let id=ctx.links.get(href);
    if(!id){id='rId'+(ctx.links.size+3);ctx.links.set(href,id)}
    return '<w:hyperlink r:id="'+id+'">'+content+'</w:hyperlink>';
  }
  return content;
}
function para(body,{style='',num=0,level=0,indent=null}={}){
  const pr=(style?val('pStyle',style):'')+(num?'<w:numPr>'+val('ilvl',Math.min(level,8))+val('numId',num)+'</w:numPr>':'')+(indent!==null?'<w:ind w:left="'+indent+'"/>':'');
  return '<w:p>'+(pr?'<w:pPr>'+pr+'</w:pPr>':'')+body+'</w:p>';
}
function contents(node,ctx){return [...node.childNodes].map(c=>inline(c,ctx)).join('')}
function listXml(list,ctx,level){
  const type=taskTag(list)?'task':list.tagName==='OL'?'number':'bullet';
  const id=ctx.lists.length+1,start=type==='number'?Math.max(1,Number(list.getAttribute('start')||1)):1;
  ctx.lists.push({id,type,start});
  let result='';
  for(const li of list.children){
    if(li.tagName!=='LI')continue;
    const kids=[...li.children],p=kids[0];
    const checked=li.getAttribute('data-checked')==='true';
    const prefix=type==='task'?textRuns((checked?'☑':'☐')+' '):'';
    result+=para(prefix+(p?.tagName==='P'?contents(p,ctx):contents(li,ctx)),{style:type==='task'?(checked?'TaskChecked':'TaskUnchecked'):'',num:id,level});
    for(const next of kids.slice(p?.tagName==='P'?1:0)){
      if(listTag(next))result+=listXml(next,ctx,level+1);
      else if(next.tagName==='P')result+=para(contents(next,ctx),{style:'ListContinuation',indent:720+Math.min(level,8)*360});
      else result+=blocksXml({childNodes:[next]},ctx,level+1);
    }
  }
  return result;
}
function blocksXml(parent,ctx,level=0){
  let out='';
  for(const n of parent.childNodes){
    if(n.nodeType===3){if(n.nodeValue.trim())out+=para(textRuns(n.nodeValue));continue}
    if(n.nodeType!==1)continue;
    const t=n.tagName;
    if(listTag(n)){out+=listXml(n,ctx,level);continue}
    if(t==='TABLE'){
      out+='<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>'+['top','left','bottom','right','insideH','insideV'].map(k=>'<w:'+k+' w:val="single" w:sz="4" w:color="B0B0B0"/>').join('')+'</w:tblBorders></w:tblPr><w:tblGrid>'+Array.from({length:Math.max(1,...[...n.rows].map(r=>r.cells.length))},()=>'<w:gridCol w:w="2400"/>').join('')+'</w:tblGrid>';
      for(const row of n.rows){
        out+='<w:tr>'+(row.cells.length&&[...row.cells].every(c=>c.tagName==='TH')?'<w:trPr><w:tblHeader/></w:trPr>':'');
        for(const cell of row.cells)out+='<w:tc><w:tcPr><w:tcW w:w="0" w:type="auto"/></w:tcPr>'+(blocksXml(cell,ctx)||'<w:p/>')+'</w:tc>';
        out+='</w:tr>';
      }
      out+='</w:tbl>';continue;
    }
    if(t==='BLOCKQUOTE'){
      let first=true;for(const p of n.children){out+=p.tagName==='P'?para(contents(p,ctx),{style:first?'QuoteStart':'Quote'}):blocksXml({childNodes:[p]},ctx,level);first=false;}
      continue;
    }
    if(t==='HR'){out+=para('',{style:'Divider'});continue}
    if(t==='PRE'){out+=para(textRuns(n.textContent),{style:'CodeBlock'});continue}
    if(t==='DIV'&&[...n.children].some(c=>/^(P|DIV|H[1-6]|UL|OL|TABLE|BLOCKQUOTE|HR|PRE)$/.test(c.tagName))){out+=blocksXml(n,ctx,level);continue}
    out+=para(contents(n,ctx),{style:/^H[1-6]$/.test(t)?'Heading'+t[1]:''});
  }
  return out;
}
function style(id,name,pPr='',rPr='',type='paragraph'){
  return '<w:style w:type="'+type+'" w:styleId="'+id+'">'+val('name',name)+(pPr?'<w:pPr>'+pPr+'</w:pPr>':'')+(rPr?'<w:rPr>'+rPr+'</w:rPr>':'')+'</w:style>';
}
function stylesXml(){
  return wrap('styles','<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>'+
    [1,2,3,4,5,6].map(i=>'<w:style w:type="paragraph" w:styleId="Heading'+i+'">'+val('name','heading '+i)+val('basedOn','Normal')+val('next','Normal')+'<w:pPr><w:keepNext/><w:spacing w:before="240" w:after="100"/>'+val('outlineLvl',i-1)+'</w:pPr><w:rPr><w:b/>'+val('sz',[36,30,26,24,22,20][i-1])+'</w:rPr></w:style>').join('')+
    style('Quote','Quote','<w:ind w:left="480"/>','<w:i/>')+style('QuoteStart','Quote start','<w:ind w:left="480"/>','<w:i/>')+
    style('Divider','Divider','<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="999999"/></w:pBdr>')+
    style('TaskChecked','Task checked')+style('TaskUnchecked','Task unchecked')+style('ListContinuation','List continuation')+
    style('CodeBlock','Code block','<w:spacing w:before="120" w:after="120"/>','<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>')+
    style('InlineCode','Inline code','','<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>','character'));
}
function numberingXml(lists){
  return wrap('numbering',lists.map(({id,type,start})=>'<w:abstractNum w:abstractNumId="'+id+'">'+val('multiLevelType','multilevel')+Array.from({length:9},(_,i)=>'<w:lvl w:ilvl="'+i+'">'+val('start',start)+val('numFmt',type==='bullet'?'bullet':type==='number'?'decimal':'none')+val('lvlText',type==='bullet'?'•':type==='number'?'%'+(i+1)+'.':'')+val('lvlJc','left')+'<w:pPr><w:ind w:left="'+(720+i*360)+'" w:hanging="'+(type==='task'?0:360)+'"/></w:pPr></w:lvl>').join('')+'</w:abstractNum>').join('')+lists.map(({id})=>'<w:num w:numId="'+id+'">'+val('abstractNumId',id)+'</w:num>').join(''));
}
export function makeParts(ed){
  const ctx={lists:[],links:new Map()},body=blocksXml(ed,ctx)||'<w:p/>';
  const types='<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+['document','styles','numbering'].map(k=>'<Override PartName="/word/'+k+'.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.'+(k==='document'?'document.main':k)+'+xml"/>').join('')+'</Types>';
  const relationships=entries=>'<Relationships xmlns="'+rels+'">'+entries.map(([id,type,target,external])=>'<Relationship Id="'+id+'" Type="'+office+type+'" Target="'+esc(target)+'"'+(external?' TargetMode="External"':'')+'/>').join('')+'</Relationships>';
  return {'[Content_Types].xml':xmlHead+types,'_rels/.rels':xmlHead+relationships([['rId1','officeDocument','word/document.xml']]),'word/document.xml':xmlHead+wrap('document','<w:body>'+body+'<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body>'),'word/_rels/document.xml.rels':xmlHead+relationships([['rId1','styles','styles.xml'],['rId2','numbering','numbering.xml'],...[...ctx.links].map(([href,id])=>[id,'hyperlink',href,true])]),'word/styles.xml':xmlHead+stylesXml(),'word/numbering.xml':xmlHead+numberingXml(ctx.lists)};
}
function parse(s){const d=new DOMParser().parseFromString(s,'application/xml');if(d.querySelector('parsererror'))throw Error('Invalid Word XML');return d}
export function parseDoc(files){
  if(!files.has('word/document.xml'))throw Error('Missing document.xml');
  const d=parse(files.get('word/document.xml')),body=all(d,'body')[0];
  if(!body)throw Error('Missing Word body');
  const result=document.createDocumentFragment(),numberTypes=new Map(),styleTypes=new Map(),links=new Map();
  if(files.has('word/numbering.xml')){
    const n=parse(files.get('word/numbering.xml')),abstract=new Map();
    for(const a of all(n,'abstractNum'))abstract.set(attr(a,'abstractNumId'),new Map([...a.children].filter(l=>l.localName==='lvl').map(l=>[attr(l,'ilvl'),{type:attr(child(l,'numFmt')),start:Number(attr(child(l,'start'))||1)}])));
    for(const num of all(n,'num'))numberTypes.set(attr(num,'numId'),abstract.get(attr(child(num,'abstractNumId'))));
  }
  if(files.has('word/styles.xml'))for(const st of all(parse(files.get('word/styles.xml')),'style')){
    const nm=attr(child(st,'name'))||'',id=attr(st,'styleId'),lev=attr(child(child(st,'pPr'),'outlineLvl')),m=nm.match(/^heading\s*([1-6])$/i);
    if(m||['0','1','2','3','4','5'].includes(lev))styleTypes.set(id,'h'+(m?m[1]:Number(lev)+1));
    else if(/quote/i.test(nm))styleTypes.set(id,'blockquote');
  }
  if(files.has('word/_rels/document.xml.rels'))for(const r of all(parse(files.get('word/_rels/document.xml.rels')),'Relationship')){
    const href=safeHref(r.getAttribute('Target'));
    if(r.getAttribute('Type')===office+'hyperlink'&&r.getAttribute('TargetMode')==='External'&&href)links.set(r.getAttribute('Id'),href);
  }
  function addRun(r,target){
    const pr=child(r,'rPr');let span=document.createDocumentFragment();
    for(const n of r.children){
      if(n.localName==='t')span.append(document.createTextNode(n.textContent));
      else if(n.localName==='br'||n.localName==='cr')span.append(document.createElement('br'));
      else if(n.localName==='tab')span.append(document.createTextNode('\t'));
    }
    const marks=[['b','strong'],['i','em'],['u','u'],['strike','s'],['highlight','mark']];
    const vert=attr(child(pr,'vertAlign'));
    const tags=marks.filter(([k])=>on(child(pr,k))).map(([,tag])=>tag);
    if(attr(child(pr,'rStyle'))==='InlineCode')tags.push('code');
    if(vert==='superscript')tags.push('sup');if(vert==='subscript')tags.push('sub');
    for(const tag of tags){const w=document.createElement(tag);w.append(span);span=w}
    target.append(span);
  }
  function addRuns(p,target,skipTaskPrefix=false){
    let skipped=false;
    for(const node of p.children){
      if(node.localName==='r'){
        if(skipTaskPrefix&&!skipped&&/^[☐☑] $/.test(all(node,'t').map(t=>t.textContent).join(''))){skipped=true;continue}
        addRun(node,target);
      }else if(node.localName==='hyperlink'){
        const href=links.get(node.getAttributeNS(rns,'id')||node.getAttribute('r:id'));
        const a=href?document.createElement('a'):target;if(href)a.setAttribute('href',href);
        for(const r of all(node,'r'))addRun(r,a);if(href)target.append(a);
      }else if(node.localName!=='pPr')for(const r of all(node,'r'))addRun(r,target);
    }
  }
  function fill(source,dest){
    let stack=[],quote=null;
    for(const node of source.children){
      if(node.localName==='p'){
        const pp=child(node,'pPr'),s=attr(child(pp,'pStyle'))||'',np=child(pp,'numPr'),id=attr(child(np,'numId')),rawLevel=Number(attr(child(np,'ilvl'))||0),lev=Math.max(0,Math.min(8,rawLevel));
        if(s==='ListContinuation'&&stack.length){
          const depth=Math.max(0,Math.round((Number(attr(child(pp,'ind'),'left'))-720)/360));
          const entry=stack[Math.min(depth,stack.length-1)];
          if(entry?.last){const p=document.createElement('p');addRuns(node,p);entry.last.append(p);stack=stack.slice(0,depth+1);continue}
        }
        if(id&&id!=='0'){
          quote=null;
          const fmt=numberTypes.get(id)?.get(String(lev));
          const task=s==='TaskChecked'||s==='TaskUnchecked';
          const type=task?'task':fmt?.type==='bullet'?'bullet':'number';
          const depth=Math.min(lev,stack.length);
          let entry=stack[depth];
          stack=stack.slice(0,depth+1);
          if(!entry||entry.id!==id||entry.type!==type){
            const list=document.createElement(type==='number'?'ol':'ul');
            if(type==='number'&&fmt?.start>1)list.setAttribute('start',String(fmt.start));
            if(task)list.setAttribute('data-task-list','');
            const parent=depth?stack[depth-1]?.last:dest;
            (parent||dest).append(list);
            entry={id,type,list,last:null};stack[depth]=entry;
          }
          const li=document.createElement('li'),p=document.createElement('p');
          if(task)li.setAttribute('data-checked',String(s==='TaskChecked'));
          addRuns(node,p,task);li.append(p);entry.list.append(li);entry.last=li;
          continue;
        }
        stack=[];
        if(s==='Divider'){quote=null;dest.append(document.createElement('hr'));continue}
        if(s==='CodeBlock'){
          quote=null;const pre=document.createElement('pre'),code=document.createElement('code');let text='';
          for(const r of all(node,'r'))for(const n of r.children){if(n.localName==='t')text+=n.textContent;else if(n.localName==='br'||n.localName==='cr')text+='\n';else if(n.localName==='tab')text+='\t'}
          code.textContent=text;pre.append(code);dest.append(pre);continue;
        }
        const m=s.match(/^Heading([1-6])$/i),tag=styleTypes.get(s)||(m?'h'+m[1]:s==='Quote'?'blockquote':'p');
        const p=document.createElement(tag==='blockquote'?'p':tag);addRuns(node,p);
        if(tag==='blockquote'){if(!quote||s==='QuoteStart'){quote=document.createElement('blockquote');dest.append(quote)}quote.append(p)}else{quote=null;dest.append(p)}
      }else if(node.localName==='tbl'){
        stack=[];quote=null;const table=document.createElement('table'),tb=document.createElement('tbody');
        for(const row of [...node.children].filter(c=>c.localName==='tr')){
          const tr=document.createElement('tr');
          for(const cell of [...row.children].filter(c=>c.localName==='tc')){const td=document.createElement(child(child(row,'trPr'),'tblHeader')?'th':'td');fill(cell,td);tr.append(td)}
          tb.append(tr);
        }table.append(tb);dest.append(table);
      }
    }
  }
  fill(body,result);return result;
}
export async function readPackage(buffer){
  if(buffer.byteLength>100*1024*1024)throw Error('Document exceeds 100 MB limit');
  const {files,names}=await unzip(buffer);return {files,names,fragment:parseDoc(files)};
}
export function overwriteAssessment(pkg,canonical){
  const expected=Object.keys(canonical),extra=[...pkg.names].filter(n=>!expected.includes(n)),changed=expected.filter(n=>pkg.files.get(n)!==canonical[n]);
  return {safe:!extra.length&&!changed.length,extra,changed};
}
export function exportPackage(parts){return zip(parts)}
