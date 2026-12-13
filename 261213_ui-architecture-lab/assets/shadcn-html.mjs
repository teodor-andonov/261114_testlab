import {examples} from "../catalog.mjs";
// Upstream scripts are loaded as modules so their separate init functions do not collide.
import "../vendor/shadcn-html/dist/components/tabs/tabs.js";
import "../vendor/shadcn-html/dist/components/accordion/accordion.js";
import "../vendor/shadcn-html/dist/components/dialog/dialog.js";
import "../vendor/shadcn-html/dist/components/tooltip/tooltip.js";

const root=document.getElementById("demo"),params=new URLSearchParams(location.search);
const example=params.get("example")||"button",revision="0964e09e16034e39a244589d457a866171991f1d";
document.documentElement.dataset.theme=params.get("theme")==="dark"?"dark":"light";
let state={},events=[],mutations=0,observer,pending=false;
const make=(tag,attrs={},text)=>{const e=document.createElement(tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));if(text!==undefined)e.textContent=text;return e;};
const button=(label,attrs={})=>make("button",{class:"btn","data-variant":"outline",type:"button",...attrs},label);
const hint=()=>make("p",{class:"hint","aria-live":"polite"});
function set(next){state={...state,...next};schedule();}
function schedule(){if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;publish();});}
function publish(){
  if(parent===window)return;
  const handler=handlers[example],component=example==="inputs"?"input":example;
  const vendorPath="vendor/shadcn-html/dist/components/"+component+"/"+component;
  const sourceFiles=["assets/shadcn-html.html","assets/shadcn-html.mjs","assets/shadcn-html.css","assets/reference.css","testlab-theme.css","vendor/shadcn-html/UPSTREAM.md","vendor/shadcn-html/LICENSE"];
  if(handler){sourceFiles.push(vendorPath+".css");if(["tabs","accordion","dialog","tooltip"].includes(component))sourceFiles.push(vendorPath+".js");}
  parent.postMessage({type:"uilab:snapshot",example,source:handler?.name||"Not implemented",sourceText:handler?.toString()||"No implementation for this example.",sourceFiles,dom:root.outerHTML,state,events,mutations,viewport:{width:innerWidth,height:innerHeight},architecture:"Browser-native HTML and DOM\n  ↓\nshadcn-html copied CSS and selected component JS\n  ↓\nLab-specific state, event glue and design overrides",dependencies:"shadcn-html @ "+revision+" (MIT). Selected upstream component files, unmodified and vendored locally. No runtime CDN, React or build tool. This is a partial integration spike, not a complete stack."},location.origin);
}
function buttonExample(d){
  const b=button("Build model"),out=hint();let count=0;
  b.addEventListener("click",()=>{count++;set({count});out.textContent="Activated "+count+" times";});
  out.textContent="Activated 0 times";set({count});d.append(b,out);
}
function inputsExample(d){
  const name=make("input",{class:"input",type:"text",value:"Wall","aria-label":"Object name"}),width=make("input",{class:"input",type:"number",value:100,min:1,"aria-label":"Width"}),out=hint();
  const a=make("label",{},"Name"),b=make("label",{},"Width");a.append(name);b.append(width);d.append(a,b,out);
  const update=()=>{set({name:name.value,width:width.valueAsNumber||null});out.textContent=name.value+" / "+width.value;};name.addEventListener("input",update);width.addEventListener("input",update);update();
}
function selectExample(d){
  const select=make("select",{class:"select","aria-label":"Object"}),out=hint();
  ["Wall","Slab","Core","Roof","Column"].forEach(x=>select.append(make("option",{},x)));
  const update=()=>{set({selected:select.value});out.textContent="Selected: "+select.value;};select.addEventListener("change",update);d.append(select,out);update();
}
function tabsExample(d){
  // Upstream tabs.js owns ARIA selection, roving tabindex, keyboard and panel visibility.
  const wrap=make("div",{class:"tabs"}),list=make("div",{class:"tab-list row",role:"tablist","aria-label":"Document tabs"});wrap.append(list);
  ["Plan","Detail","Notes"].forEach((name,i)=>{list.append(make("button",{class:"tab-trigger",type:"button",role:"tab",id:"tab-"+i,"aria-controls":"panel-"+i,"aria-selected":String(i===0),...(i?{tabindex:"-1"}:{})},name));wrap.append(make("div",{class:"tab-content",role:"tabpanel",id:"panel-"+i,"aria-labelledby":"tab-"+i,tabindex:"0",...(i?{hidden:""}:{})},name+" content"));});
  const sync=()=>set({tab:list.querySelector('[aria-selected="true"]')?.textContent});d.append(wrap);sync();
  // Read the library-managed state instead of reimplementing tab behaviour.
  new MutationObserver(sync).observe(list,{attributes:true,attributeFilter:["aria-selected"],subtree:true});
}
function accordionExample(d){
  // Multi-open uses the native details element, as documented by shadcn-html.
  const wrap=make("div",{class:"accordion"}),items=["Geometry","Material","Metadata"].map(name=>{const x=make("details",{class:"accordion-item"});x.append(make("summary",{class:"accordion-trigger"},name),make("div",{class:"accordion-content"},name+" properties"));wrap.append(x);return x;});
  items.forEach(x=>x.addEventListener("toggle",()=>set({expanded:items.filter(t=>t.open).map(t=>t.firstElementChild.textContent)})));d.append(wrap);set({expanded:[]});
}
function dialogExample(d){
  // Upstream dialog.js owns opening, backdrop/cancel and focus restoration.
  const trigger=button("Rename object",{"data-dialog-trigger":"rename-dialog","aria-haspopup":"dialog"}),dialog=make("dialog",{class:"dialog",id:"rename-dialog","aria-modal":"true","aria-labelledby":"dialog-title"}),form=make("form",{method:"dialog",class:"dialog-content stack"}),input=make("input",{class:"input","aria-label":"Name",value:"Wall"}),out=hint(),row=make("div",{class:"row"});
  row.append(button("Cancel",{"data-dialog-close":""}),make("button",{class:"btn","data-variant":"outline",type:"submit",value:"save"},"Save"));form.append(make("h3",{id:"dialog-title"},"Rename object"),input,row);dialog.append(form);d.append(trigger,dialog,out);
  trigger.addEventListener("click",()=>{dialog.returnValue="";set({open:true});});dialog.addEventListener("close",()=>{if(dialog.returnValue==="save"){set({name:input.value});out.textContent="Name: "+input.value;}set({open:false});});set({open:false,name:"Wall"});
}
function tooltipExample(d){
  // Upstream tooltip.js owns delay, focus, popover state and positioning.
  const b=button("Build",{"data-tooltip-trigger":"tip","data-delay":"0"}),tip=make("div",{class:"tooltip",id:"tip",role:"tooltip",popover:"hint","data-side":"bottom","data-align":"start"},"Build the active model"),wrap=make("div",{style:"width:max-content"});
  wrap.append(b,tip);d.append(wrap);tip.addEventListener("toggle",()=>set({visible:tip.matches(":popover-open")}));set({visible:false});
}
const handlers={button:buttonExample,inputs:inputsExample,select:selectExample,tabs:tabsExample,accordion:accordionExample,dialog:dialogExample,tooltip:tooltipExample};
function reset(){
  observer?.disconnect();root.replaceChildren();state={};events=[];mutations=0;
  const [,title,desc]=examples.find(x=>x[0]===example)||["","Unknown example",""];
  const d=make("section",{class:"demo"});d.append(make("h2",{},title),make("p",{},desc));root.append(d);
  if(handlers[example])handlers[example](d);else d.append(make("p",{class:"notice"},"Not implemented in this integration spike; no substitute is shown."));
  observer=new MutationObserver(records=>{mutations+=records.length;schedule();});observer.observe(root,{subtree:true,childList:true,attributes:true,characterData:true});schedule();
}
for(const type of ["click","input","change","keydown","focusin","toggle"]){document.addEventListener(type,e=>{events.push({type,detail:e.target.getAttribute?.("aria-label")||e.target.id||e.target.tagName,time:Math.round(performance.now())});if(events.length>50)events.shift();schedule();},true);}
window.addEventListener("message",e=>{if(e.origin!==location.origin||e.source!==parent)return;if(e.data?.type==="uilab:reset")reset();if(e.data?.type==="uilab:theme"){document.documentElement.dataset.theme=e.data.theme==="dark"?"dark":"light";schedule();}});reset();
