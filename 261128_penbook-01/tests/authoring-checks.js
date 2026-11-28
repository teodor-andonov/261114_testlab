import { getSession, run, load } from '../src/ui/app.js';
import { createRegistry, Engine, makeDocument, makeContainer } from '../src/index.js';
import { Session } from '../src/ui/session.js';
const $=id=>document.getElementById(id);
const results=[];
function check(ok,msg){if(!ok)throw Error(msg);}
async function test(name,fn){try{await fn();results.push({name,pass:true});}catch(e){results.push({name,pass:false,error:e.stack||e.message});}}
function reset(name){load(name,true);return getSession();}
function clickTree(id,shiftKey=false){document.querySelector('[data-tree-id="'+id+'"]').dispatchEvent(new MouseEvent("click",{bubbles:true,shiftKey}));}
function inputValue(el,value){el.value=value;el.dispatchEvent(new Event("input",{bubbles:true}));}
function changeField(label,value){const el=$("properties").querySelector('[aria-label="'+label+'"]');check(el,"missing "+label);el.value=value;el.dispatchEvent(new Event("change",{bubbles:true}));}
function pointer(target,type,x,y){target.dispatchEvent(new PointerEvent(type,{bubbles:true,pointerId:1,button:0,clientX:x,clientY:y}));}

await test("composition hierarchy selects covered block; sibling selection and independent stacking",()=>{
  const s=reset("sheet"),original=s.engine.document.root.children.map(b=>b.id);
  clickTree("sheet-title");clickTree("sheet-figure",true);
  check(s.selection.ids.length===2,"sibling selection failed");
  run("block.front");
  check(s.engine.document.root.children.map(b=>b.id).join()===original.join(),"stacking changed hierarchy");
  check(s.engine.block("sheet-title").placement.drawOrder>s.engine.block("annotation").placement.drawOrder,"front failed");
  clickTree("root",true);check(s.selection.ids.length===1&&s.selection.primary==="root","non-sibling selection");
});
await test("property changes validate atomically; grid spans and layout conversion",()=>{
  const s=reset("sheet");clickTree("annotation");const before=s.engine.document;
  changeField("columnSpan","99");check(s.engine.document===before,"invalid span applied");
  changeField("Draw order","-3");check(s.engine.block("annotation").placement.drawOrder===-3,"draw order");
  clickTree("root");changeField("Layout","flow");check(s.engine.document.root.layout.type==="flow","layout control failed");
  run("history.undo");check(s.engine.document.root.layout.type==="grid","undo failed");
});
await test("text editor preview, formatting, switching and shared history",()=>{
  const s=reset("note"),image=s.renderer.node("image").querySelector("img");
  clickTree("heading");run("mode.content");
  const input=$("tools").querySelector("textarea");
  inputValue(input,"# Revised\nA note");input.setSelectionRange(10,16);
  run("text.bold");
  check(input.value.includes("**"),"format command missing");
  check($("tools").querySelector(".draft-preview h1").textContent==="Revised","draft preview stale");
  check(s.renderer.node("heading").querySelector("h1").textContent==="Revised","document draft stale");
  check(s.engine.block("heading").data.markdown.includes("Penbook foundation"),"draft committed prematurely");
  clickTree("figure");check(s.mode==="content"&&s.editor.id==="figure","editor did not switch");
  check(s.engine.block("heading").data.markdown.includes("Revised"),"edit lost");
  check(s.renderer.node("image").querySelector("img")===image,"unaffected image remounted");
  run("mode.composition");run("history.undo");
  check(!s.engine.block("heading").data.markdown.includes("Revised"),"shared history failed");
});
await test("invalid SVG prevents switch; cancel keeps last valid source",()=>{
  const s=reset("sheet");clickTree("annotation");run("mode.content");
  const before=s.engine.document;
  inputValue($("tools").querySelector("textarea"),"<svg");
  clickTree("sheet-title");check(s.editor.id==="annotation"&&s.engine.document===before,"invalid edit not blocked");
  [...$("tools").querySelectorAll("button")].find(b=>b.textContent==="Cancel").click();
  clickTree("sheet-title");check(s.editor.id==="sheet-title"&&s.engine.document===before,"cancel failed");
  const text=$("tools").querySelector("textarea");text.focus();inputValue(text,"# Temporary");
  check(s.renderer.node("sheet-title").querySelector("h1").textContent==="Temporary","text draft missing");
  const cancel=[...$("tools").querySelectorAll("button")].find(b=>b.textContent==="Cancel");cancel.focus();cancel.click();
  check(s.renderer.node("sheet-title").querySelector("h1").textContent==="Study sheet"&&s.engine.document===before,"cancel did not restore presentation");
});
await test("freeform move and resize commit once per gesture and undo chronologically",()=>{
  const s=reset("board");clickTree("negative");
  const node=s.renderer.node("negative"),p=s.engine.block("negative").placement.byLayout.freeform,scale=s.nav.camera.scale;
  const before=s.engine.document;
  pointer(node,"pointerdown",100,100);pointer($("viewport"),"pointermove",100+40*scale,100+20*scale);
  check(s.engine.document===before,"pointer move changed authoritative data");
  pointer($("viewport"),"pointerup",100+40*scale,100+20*scale);
  check(s.engine.block("negative").placement.byLayout.freeform.x===p.x+40,"move delta");
  const moved=s.engine.document;const handle=node.querySelector("[data-resize-handle]");
  pointer(handle,"pointerdown",100,100);pointer($("viewport"),"pointermove",100+30*scale,100+10*scale);pointer($("viewport"),"pointerup",100+30*scale,100+10*scale);
  check(s.engine.block("negative").placement.size.x.value===210,"resize delta");
  run("history.undo");check(s.engine.document===moved,"resize not single transaction");
  run("history.undo");check(s.engine.document===before,"move not single transaction");
});
await test("add, duplicate, reparent and delete through generic command and inspector",()=>{
  const s=reset("pages");clickTree("page-1");run("block.add.text");
  const id=s.selection.primary;check(s.engine.block(id).type==="text","insert failed");
  changeField("Move to container","page-2");check(s.selection.parent.id==="page-2","reparent failed");
  run("block.duplicate");const clone=s.selection.primary;check(clone!==id&&s.engine.block(clone).type==="text","duplicate failed");
  run("block.delete");check(!s.selection.index.has(clone),"delete failed");
  run("history.undo");check(s.selection.index.has(clone),"undo delete failed");
});
await test("JSON source validation, payload edit and preview keep source authority",()=>{
  const s=reset("note");clickTree("heading");run("source.document");
  const before=s.engine.document;
  $("source-input").value="{bad";$("apply-source").click();
  check($("source").open&&s.engine.document===before,"malformed source applied");
  const json=JSON.parse($("source-input").defaultValue||JSON.stringify(before));json.title="Renamed";
  $("source-input").value=JSON.stringify(json);$("apply-source").click();
  check(! $("source").open&&s.engine.document.title==="Renamed","source edit failed");
  run("source.block");$("source-input").value=JSON.stringify({markdown:"## Native payload"});$("apply-source").click();
  check(s.engine.block("heading").data.markdown==="## Native payload","native source edit failed");
  const snapshot=s.engine.document;run("view.preview");check(s.preview&&!s.renderer.node("heading").classList.contains("pb-selected"),"preview chrome");
  run("block.delete");check(s.engine.document===snapshot,"preview allowed editing");
  run("view.preview");check(!s.preview&&s.engine.document===snapshot,"preview mutated source");
});
await test("mode, page and panel state remain session-only; sample starts with clean history",()=>{
  const s=reset("pages"),before=s.engine.document;
  check(!s.engine.dirty&&!s.engine.canUndo,"sample initialization leaked into history");
  clickTree("page-2-title");check(s.nav.page===1,"hierarchy did not reveal page");
  run("mode.content");run("panel.hierarchy");run("panel.hierarchy");run("mode.composition");
  check(s.engine.document===before,"session state mutated document");
});
await test("native SVG source dialog validates new XML and retains original",()=>{
  const s=reset("sheet");clickTree("annotation");run("source.block");const before=s.engine.document;
  $("source-input").value=JSON.stringify({svg:"<svg"});$("apply-source").click();
  check($("source").open&&s.engine.document===before,"invalid SVG source accepted");
  $("source-input").value=JSON.stringify({svg:'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20"><rect width="20" height="20"/></svg>'});$("apply-source").click();
  check(!$("source").open&&s.renderer.node("annotation").querySelector("rect"),"valid SVG source not rendered");
});
await test("image editor replaces local File bytes and edits caption in unified history",async()=>{
  const s=reset("note");clickTree("image");run("mode.content");
  const original=s.engine.block("image").data.resourceId,bytes=s.engine.readResource(original);
  const replacement=new Uint8Array(bytes.length+1);replacement.set(bytes);
  const file=$("tools").querySelector('input[type="file"]'),dt=new DataTransfer();
  dt.items.add(new File([replacement],"replacement.png",{type:"image/png"}));file.files=dt.files;
  const caption=[...$("tools").querySelectorAll("input")][1];inputValue(caption,"Updated caption");
  await file.onchange();
  const id=s.engine.block("image").data.resourceId;
  check(id!==original&&s.engine.readResource(id).length===replacement.length,"replacement bytes missing");
  check(s.engine.block("image").data.caption==="Updated caption","caption not committed");
  run("mode.composition");run("history.undo");
  check(s.engine.block("image").data.resourceId===original,"asset undo failed");
});
await test("registration-only editor uses generic selection, properties and scoped commit",()=>{
  const initial=getSession();const registry=createRegistry();
  registry.register("content",{id:"smoke-editor",defaultData:{value:"test"},defaultProperties:{tone:"plain"},properties:{tone:{type:"enum",options:["plain","accent"]}},
    validate({data}){if(typeof data.value!=="string")throw Error("bad payload");},
    mount(host,ctx){const p=document.createElement("p");p.textContent=ctx.data.value;host.append(p);return p;},
    update(p,ctx){p.textContent=ctx.data.value;},
    createEditor(host,ctx,services){const i=document.createElement("input");i.value=ctx.data.value;host.append(i);return {commit(){services.commit("Smoke edit",p=>{p.data.value=i.value;});},dirty:()=>i.value!==ctx.data.value};}
  });
  const engine=new Engine({registry,document:makeDocument({id:"smoke-doc",root:makeContainer({id:"smoke-root"})})});
  engine.transact("insert",tx=>tx.addContent("smoke-root","smoke-editor",{id:"smoke"}));
  const ui={...initial.ui,onChange:null};initial.dispose();
  const s=new Session({engine,registry,ui});try{
    s.select("smoke");s.setMode("content");ui.tools.querySelector("input").value="changed";
    s.setMode("composition");check(engine.block("smoke").data.value==="changed","generic editor commit");
    changeField("tone","accent");check(engine.block("smoke").properties.tone==="accent","generic inspector");
  }finally{s.dispose();}
});
parent.postMessage({kind:"penbook-authoring-results",results},location.origin);
