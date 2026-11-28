import { Session } from './session.js';
import { note, board, sheet, pages } from '../demo/fixtures.js';
import { createRegistry, Engine, makeDocument, indexBlocks } from '../index.js';
import { element } from '../content/editors.js';

const $=id=>document.getElementById(id);
const ui={
  shell:$("shell"),stage:$("stage"),viewport:$("viewport"),hierarchy:$("hierarchy"),properties:$("properties"),tools:$("tools"),
  result:$("result"),status:$("status"),mode:$("mode"),view:$("view"),pageControls:$("page-controls"),pageNumber:$("page-number"),prev:$("prev"),next:$("next"),
  documentTitle:$("document-title"),contextLabel:$("context-label"),openSource
};
let session;
const fixtures={note,board,sheet,pages,blank(){const registry=createRegistry();return {registry,engine:new Engine({registry,document:makeDocument()})};}};
function load(name,force=false){
  if(session&&!force){
    if(!session.finishEditor())return false;
    if(session.engine.dirty&&!confirm("Discard changes to this temporary document?"))return false;
  }
  ui.onChange=null;
  session?.dispose();
  ui.shell.classList.remove("preview-mode");
  const fixture=fixtures[name]();
  session=new Session({...fixture,ui,view:name==="board"?"canvas":name==="pages"?"paged":"scroll"});
  session.sampleName=name;
  ui.onChange=()=>renderToolbar();
  session.nav.onChange=()=>session.status();
  $("fixture").value=name;ui.result.textContent="";renderToolbar();
  return true;
}
function run(id){
  const c=allCommands().find(x=>x.id===id);
  if(!c||c.enabled===false)return;
  try{c.run();}catch(e){session.report(e.message);}renderToolbar();
}
function allCommands(){
  if(session.preview)return session.commands();
  return [...session.commands(),
    {id:"panel.hierarchy",label:"Toggle hierarchy",run:()=>toggle("hide-left")},
    {id:"panel.properties",label:"Toggle properties",run:()=>toggle("hide-properties")},
    {id:"panel.tools",label:"Toggle module tools",run:()=>toggle("hide-tools")},
    {id:"sample.reset",label:"Reset sample",run:()=>load($("fixture").value)},
    {id:"file.save",label:"Save document (Stage 05)",run:()=>session.report("File saving arrives in Stage 05. Current document is in memory.")}
  ];
}
function toggle(name){ui.shell.classList.toggle(name);ui.shell.classList.toggle("hide-right",ui.shell.classList.contains("hide-properties")&&ui.shell.classList.contains("hide-tools"));}
function renderToolbar(){
  const host=$("context-actions");host.replaceChildren();
  const ids=session.mode==="composition"?["block.container",...session.registry.list("content").map(m=>"block.add."+m.id),"block.duplicate","block.delete"]:["source.block","mode.composition"];
  for(const id of ids){const cmd=allCommands().find(c=>c.id===id);if(!cmd)continue;const b=element(document,"button",{type:"button",textContent:cmd.label,disabled:cmd.enabled===false});b.onclick=()=>run(id);host.append(b);}
}
function renderPalette(){
  const q=$("search").value.trim().toLowerCase(),host=$("command-list");host.replaceChildren();
  for(const cmd of allCommands().filter(c=>c.enabled!==false&&c.label.toLowerCase().includes(q))){
    const b=element(document,"button",{type:"button",textContent:cmd.label});b.dataset.command=cmd.id;
    b.onclick=()=>{$("palette").close();run(cmd.id);};host.append(b);
  }
}
function openPalette(){if($("palette").open)return;$("search").value="";renderPalette();$("palette").showModal();$("search").focus();}
function openSource(kind){
  if(session.preview||!session.finishEditor())return;
  const id=session.selectedBlock?.id,block=session.selectedBlock;
  if(kind==="block"&&block?.kind!=="content")return;
  const source=$("source"),input=$("source-input"),error=$("source-error"),before=session.engine.document;
  $("source-title").textContent=kind==="document"?"Document source (resource metadata only)":"Native block payload";
  input.value=JSON.stringify(kind==="document"?before:block.data,null,2);error.textContent="";
  $("apply-source").onclick=()=>{
    try{
      const data=JSON.parse(input.value);
      if(session.engine.document!==before)throw Error("Document changed; reopen source editor.");
      session.engine.transact("Edit "+kind+" source",tx=>{
        if(kind==="document")tx.replaceSource(data);else tx.block(id).data=data;
        const oldIndex=indexBlocks(before);
        for(const {block:b} of indexBlocks(tx.draft).values()){
          if(b.kind!=="content")continue;
          const old=oldIndex.get(b.id)?.block;
          if(old?.type===b.type&&JSON.stringify(old.data)===JSON.stringify(b.data)&&JSON.stringify(old.properties)===JSON.stringify(b.properties))continue;
          const module=session.registry.get("content",b.type);
          module?.validateSource?.({data:b.data,properties:{...module.defaultProperties,...b.properties},doc:document});
        }
      });
      source.close();session.refresh();session.activateEditor();renderToolbar();
    }catch(e){error.textContent=e.message;}
  };
  source.showModal();input.focus();
}
$("source").addEventListener("close",()=>{session.activateEditor();renderToolbar();});
$("fixture").onchange=e=>{if(!load(e.target.value))e.target.value=session.sampleName||"note";};
ui.mode.onchange=()=>{session.setMode(ui.mode.value);renderToolbar();};
ui.view.onchange=()=>session.setView(ui.view.value);
ui.prev.onclick=()=>{session.nav.goTo(session.nav.page-1);session.decorate();};
ui.next.onclick=()=>{session.nav.goTo(session.nav.page+1);session.decorate();};
$("commands").onclick=openPalette;
$("search").oninput=renderPalette;
$("search").onkeydown=e=>{if(e.key==="Enter"||e.key==="ArrowDown"){e.preventDefault();const first=$("command-list").querySelector("button");if(e.key==="Enter")first?.click();else first?.focus();}};
$("exit-preview").onclick=()=>session.setPreview(false);
$("context").addEventListener("click",()=>renderToolbar());
ui.hierarchy.addEventListener("click",()=>renderToolbar());
ui.viewport.addEventListener("click",()=>renderToolbar());
document.addEventListener("keydown",e=>{
  const key=e.key.toLowerCase(),mod=e.ctrlKey||e.metaKey;
  if(mod&&key==="s"&&!$("source").open){e.preventDefault();run("file.save");return;}
  if(mod&&key==="k"){e.preventDefault();if($("palette").open)$("palette").close();else openPalette();return;}
  if(e.key==="Escape"&&session.preview){session.setPreview(false);return;}
  if(e.key==="Escape"&&session.gestures.drag){session.gestures.cancel();return;}
  if(e.target.closest("input,textarea,select,[contenteditable],dialog"))return;
  if(mod&&key==="z"){e.preventDefault();run(e.shiftKey?"history.redo":"history.undo");}
  else if(mod&&key==="y"){e.preventDefault();run("history.redo");}
  else if(mod&&key==="d"){e.preventDefault();run("block.duplicate");}
  else if(key==="delete"||key==="backspace"){e.preventDefault();run("block.delete");}
});
load("note",true);
document.documentElement.dataset.previewReady="true";

// The test harness uses the same public command dispatcher and live session.
function getSession(){return session;}
export { getSession, run, load };
