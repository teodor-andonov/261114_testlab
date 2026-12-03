"use strict";
(()=>{
const K=RS,$=id=>document.getElementById(id),cases=K.cases,methods=K.METHODS;
const METRICS=[
 ["reference","Reference","%","RMS closest-point distance to independent dense reference mesh (radial distance for sphere/cylinder), divided by original boundary bounding-box diagonal."],
 ["cut","Cut","%","Symmetric sampled RMS distance between the original surface and independently rebuilt children."],
 ["normal","Seam normal","°","RMS tangent-plane angle between reconstructed children at between-knot seam samples. See coverage in tooltip."],
 ["near","Near seam","°","RMS angle at small offsets either side of seam; includes ordinary curvature as well as kinks."],
 ["repeat","Repeated cut","%","Symmetric distance between original surface and union after cutting the first child again."],
 ["extension","Extend","%","Original vertices to enlarged reconstructed surface. New ribbons are extracted outside the original boundary using its evaluator. Coverage reported separately."],
 ["adjacent","Join normal","°","Change a non-shared ribbon of one child by 18°; compare actual tangent planes along shared seam."],
 ["adjacentPos","Join position","%","RMS positional discrepancy at the shared edge of independently reconstructed adjacent patches."],
 ["join","Seam position","%","RMS positional discrepancy between child evaluators along sampled seam."],
 ["segment","Segment","%","Split every input edge into two ribbons, retaining samples and normals; measure symmetric surface distance."],
 ["boundary","Rim position","%","RMS difference at stored boundary knots, evaluated by the surface itself."],
 ["ribbon","Rim normal","°","RMS difference of evaluated normals from prescribed ribbon normals at stored boundary knots."],
 ["coord","Chart roundtrip","%","Encode sampled surface vertices as (edge,s,t), invert, and measure positional RMS. A shared discrete chart can roundtrip exactly without being an exact intrinsic coordinate system."],
 ["ambiguity","Chart overlaps","%","Percentage of tested vertices with more than one distinct inverse location."],
 ["missingChart","Chart misses","%","Percentage of tested vertices without an exact inverse in the sampled chart."],
 ["walk","Walk error","%","Triangle-interior arrival time compared with analytic great-circle, unwrapped cylinder or planar convex straight-line distance to the transported boundary location. Includes reconstruction and source interpolation error."],
 ["inset","Inset field","%","Triangle-interior distance field vs exact distance to projected boundary segments on flat convex domains. Other domains are not analytically verified."],
 ["valid","Mesh valid","","Finite nondegenerate triangle graph with projected-domain coverage checked. Not a general self-intersection certificate."]
];
const SHORT=["reference","cut","normal","extension","adjacent","segment","coord"];
const REQUIREMENTS=[
 ["R01","Boundary-defined","Implemented","Only sampled positions and tangent-plane normals derived from paired ribbon handles enter reconstruction."],
 ["R02","Universal construction","Experimental","One generic Ribbon Implicit procedure; no preset recognition. Explicitly labeled Hermite fallback when no compatible polynomial is found."],
 ["R03","Analytic precision","Measured","Reference test on plane, sphere, cylinder and quadratic graph."],
 ["R04","Freeform geometry","Measured","Trimmed bicubic and non-polynomial curved-with-hole test references."],
 ["R05","Cutting invariance","Measured","Independent child reconstruction, repeated cut, seam positions and angles. Hole-intersecting cuts unsupported."],
 ["R06","Extension invariance","Partial","15% radial exterior continuation where available; compare original-region deviation and coverage. Extrapolation may fail or leave the original region uncovered."],
 ["R07","Segmentation invariance","Measured","Same ribbon samples, regrouped into twice as many edges."],
 ["R08","Continuity","Partial","Match shared ribbon while tilting another edge; compare seam positions/normals. G2 matching not implemented."],
 ["R09","Intrinsic coordinates","Experimental","Triangle-interior distance relaxation, equal-distance edge-Voronoi seams, continuous transported boundary parameters and sampled medial reach."],
 ["R10","Differential evaluation","Partial","Point and tangent/normal probes, finite-difference principal curvature; derivatives near chart seams or the fallback are approximate."],
 ["R11","Arbitrary domains","Partial","12 test cases including holes, curved edges and concavity. A single graph projection is required."],
 ["R12","Lightweight representation","Implemented","Temporary meshes, charts and coefficients are rebuilt from ribbon data. No stored parent dependency."]
];
const COORD={medial:"In each edge territory, s is the transported boundary parameter; t is the distance divided by the estimated reach to the equal-distance frontier. The solver crosses triangle interiors and clips the fields at their equal-distance loci. Coordinate seams, missed inverse solutions and ambiguities remain explicit."};
const cache=new Map(),cuts=new Map(cases.map(c=>[c.id,c.cut??.43])),edits=new Map(),coordCache=new Map(),pointers=new Map();
let pairDraft=null,handleHits=[],handleDrag=null;
let domain="sphere",method="implicit",tab="surfaces",res=12,generation=0,job=0,active=null,worker=null,queueMode="one",raf=0,timer=0,probeTimer=0,probeId=0,probeLatest=null,probeResult=null,coordPoint=null,yaw=-.72,pitch=.42,zoom=1;
const currentCase=()=>cases.find(c=>c.id===domain),currentMethod=()=>methods.find(m=>m.id===method),key=(d=domain,m=method)=>d+"|"+m,result=()=>cache.get(key())?.result;
const fmt=(v,unit="%")=>v==null||!Number.isFinite(v)?"—":unit===""?(v?"Valid":"Invalid"):Math.abs(v)<.005?(v===0?"0.00"+unit:"<0.01"+unit):v.toFixed(2)+unit;
const vec=p=>p?p.map(x=>Number(x).toFixed(3)).join(", "):"—";
function color(v,unit){
 if(!Number.isFinite(v))return "";if(unit==="")return v?"hsl(143 40% 45% / .2)":"hsl(4 60% 50% / .35)";
 const x=v,stops=unit==="°"?[[0,143,.32],[.1,143,.32],[.5,120,.22],[3,44,.26],[10,4,.36]]:[[0,143,.32],[.1,143,.32],[.5,120,.22],[2,44,.26],[5,4,.36]];let j=1;while(j<stops.length-1&&x>stops[j][0])j++;
 const a=stops[j-1],b=stops[j],t=Math.max(0,Math.min(1,(x-a[0])/(b[0]-a[0])));return "hsl("+(a[1]+(b[1]-a[1])*t).toFixed(1)+" 50% 48% / "+(a[2]+(b[2]-a[2])*t).toFixed(3)+")";
}
function option(select,value,label){const o=document.createElement("option");o.value=value;o.textContent=label;select.append(o);}
function text(tag,value,className){const e=document.createElement(tag);e.textContent=value;if(className)e.className=className;return e;}
function showInfo(id=method){const m=methods.find(m=>m.id===id);$("dialogTitle").textContent=m.name;$("dialogBody").textContent=m.description;$("dialog").showModal();}
function setTab(name){tab=name;for(const b of document.querySelectorAll("[data-tab]")){const on=b.dataset.tab===name;b.classList.toggle("selected",on);b.setAttribute("aria-pressed",String(on));}
 for(const id of ["surfaces","coordinates","benchmarks","requirements"])$(id).hidden=id!==name;
 if(name==="coordinates"){updateCoords();}refresh();}
function createWorker(){worker=new Worker("worker.js");const w=worker;w.onmessage=({data:d})=>{
 if(worker!==w||d.generation!==generation)return;
 if(d.type==="probe"){if(d.id===probeId&&d.key===key()&&tab==="coordinates"){probeResult=d.result||null;$("probeStatus").textContent=d.error||(!d.result?"Outside evaluator":"Evaluator");updateProbe();requestDraw();}return;}
 if(!active||d.id!==active.id||d.key!==active.key)return;
 cache.set(d.key,{result:d.result,error:d.error});active=null;coordCache.delete(d.key);refresh();
 if(tab==="coordinates"&&d.key===key())updateCoords();pump();
 };w.onerror=e=>{if(worker!==w)return;if(active)cache.set(active.key,{error:e.message||"Worker failed"});active=null;worker.terminate();worker=null;refresh();pump();};}
function pump(){
 if(active)return;const domains=queueMode==="all"?[domain,...cases.map(c=>c.id).filter(x=>x!==domain)]:[domain],ms=[method,...methods.map(m=>m.id).filter(x=>x!==method)];
 for(const d of domains)for(const m of (queueMode==="one"?[method]:ms)){
  const k=key(d,m);if(cache.has(k))continue;if(!worker)createWorker();
  active={key:k,id:++job};worker.postMessage({type:"run",id:job,generation,key:k,domain:d,method:m,res,cut:cuts.get(d),edit:edits.get(d)||null});refresh();return;
 }
 refresh();
}
function invalidate(){generation++;if(worker){worker.terminate();worker=null;}active=null;cache.clear();coordCache.clear();probeResult=null;coordPoint=null;pairDraft=null;handleHits=[];probeId++;queueMode="one";refresh();pump();}
function select(d,m,go=false){if(!cases.some(c=>c.id===d)||!methods.some(x=>x.id===m))return;const change=d!==domain;domain=d;method=m;$("domain").value=d;$("method").value=m;$("cut").value=cuts.get(d);$("cutValue").textContent=Math.round(cuts.get(d)*100)+"%";if(change){$("edge").value="0";pairDraft=null;handleHits=[];}probeId++;probeResult=null;coordPoint=null;if(go)setTab("surfaces");refresh();if(tab==="coordinates")updateCoords();pump();}
function startQueue(mode){queueMode=mode;for(const [k,r] of cache)if(r.error&&(mode==="all"||k.startsWith(domain+"|")))cache.delete(k);refresh();pump();}
function note(r,id){if(!r)return "Not computed";if(r.error)return r.error;const n=r.result.notes||{};return n[id]||(["normal","join","near"].includes(id)?n.join:["adjacent","adjacentPos"].includes(id)?n.adjacent:id==="repeat"?n.repeat:id==="cut"?n.cut:null)||METRICS.find(x=>x[0]===id)?.[3]||"";}
function scoreCell(row,r,id){const metric=METRICS.find(x=>x[0]===id),v=r?.result?.tests?.[id],td=text("td",r?.error?"Error":fmt(v,metric[2]),v==null?"empty":"");td.style.backgroundColor=color(v,metric[2]);td.title=note(r,id);row.append(td);return td;}
function table(target,ids){
 const table=$(target),head=document.createElement("thead"),hr=document.createElement("tr");hr.append(text("th","Algorithm"));for(const id of ids){const m=METRICS.find(x=>x[0]===id),th=text("th",m[1]+(m[2]?" "+m[2]:""));th.title=m[3];hr.append(th);}head.append(hr);
 const body=document.createElement("tbody");for(const m of methods){const row=document.createElement("tr");row.className="selectable"+(m.id===method?" selected":"");row.tabIndex=0;row.onclick=()=>select(domain,m.id);row.onkeydown=e=>{if(e.target===row&&(e.key==="Enter"||e.key===" ")){e.preventDefault();select(domain,m.id);}};
  const td=document.createElement("td"),wrap=text("div","","rowname"),name=text("span",m.name),info=text("button","ⓘ","iconbtn");info.type="button";info.title="About "+m.name;info.setAttribute("aria-label",info.title);info.onclick=e=>{e.stopPropagation();showInfo(m.id);};wrap.append(name,info);td.append(wrap);row.append(td);const r=cache.get(key(domain,m.id));for(const id of ids)scoreCell(row,r,id);body.append(row);
 }table.replaceChildren(head,body);
}
function matrix(){
 const id=$("matrixMetric").value||"reference",metric=METRICS.find(m=>m[0]===id),head=document.createElement("thead"),hr=document.createElement("tr");hr.append(text("th","Domain"));for(const m of methods)hr.append(text("th",m.name));head.append(hr);const body=document.createElement("tbody");
 for(const c of cases){const row=document.createElement("tr");if(c.id===domain)row.className="selected";row.append(text("td",c.name));for(const m of methods){const td=scoreCell(row,cache.get(key(c.id,m.id)),id);td.classList.add("selectable");td.tabIndex=0;td.onclick=()=>select(c.id,m.id,true);td.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();select(c.id,m.id,true);}};td.setAttribute("aria-label",c.name+" "+m.name+" "+metric[1]+" "+td.textContent);}body.append(row);}$("matrix").replaceChildren(head,body);
}
function refresh(){
 const r=result(),count=cache.size,fail=[...cache.values()].filter(x=>x.error).length;const domainCount=methods.filter(m=>cache.has(key(domain,m.id))).length;
 $("status").textContent=count+" / "+(cases.length*methods.length)+" computed"+(active?" · "+cases.find(c=>active.key.startsWith(c.id+"|"))?.name:"")+(fail?" · "+fail+" errors":"");
 $("computeAll").disabled=queueMode==="all"&&!!active||count===cases.length*methods.length&&!fail;
 $("computeDomain").disabled=(queueMode==="domain"||queueMode==="all")&&!!active||domainCount===methods.length&&!methods.some(m=>cache.get(key(domain,m.id))?.error);
 $("resultTitle").textContent=currentCase().name+" · "+currentMethod().name;
 const error=cache.get(key())?.error;
 $("resultSummary").textContent=error||(!r?"Computing…":(r.degree?"Recovered degree "+r.degree:r.kind==="Hermite fallback"?"Hermite fallback":r.m.v.length+" vertices")+" · "+(r.elapsed/1000).toFixed(2)+" s · "+(r.children.length?"independent split":"split unavailable"));
 const edit=edits.get(domain);$("editStatus").textContent=edit?.loops?"Edited ribbon data":"Original ribbon data";
 table("shortTable",SHORT);if(tab==="benchmarks"){table("fullTable",METRICS.map(m=>m[0]));matrix();}requestDraw();
}
function getCoordinates(){const r=result();if(!r)return null;const k=key();if(!coordCache.has(k))coordCache.set(k,K.coordinates(r.m));return coordCache.get(k);}
function updateCoords(){
 if(tab!=="coordinates")return;const r=result(),c=getCoordinates(),mode=$("coordMode").value;
 $("coordNote").textContent=COORD[mode];$("coordTitle").textContent=currentCase().name+" · "+currentMethod().name;
 const absAllowed=mode==="geodesic"||mode==="medial";$("depthType").disabled=!absAllowed;if(!absAllowed)$("depthType").value="factor";const absolute=$("depthType").value==="distance";$("factorLabel").hidden=absolute;$("distanceLabel").hidden=!absolute;
 $("sValue").textContent=(+$("s").value).toFixed(2);$("tValue").textContent=(+$("t").value).toFixed(2);
 if(!r||!c){$("coordSummary").textContent="Computing…";$("probeStatus").textContent="";$("probeData").replaceChildren();coordPoint=null;requestDraw();return;}
 const m=r.m,E=m.C.E,old=+$("edge").value||0,edge=Math.max(0,Math.min(E.length-1,old));
 if($("edge").options.length!==E.length||$("edge").dataset.domain!==domain){$("edge").replaceChildren();E.forEach((e,i)=>option($("edge"),i,(e.loop?"Hole "+e.loop+" · ":"")+"Edge "+(i+1)));$("edge").value=edge;$("edge").dataset.domain=domain;}
 const s=+$("s").value;let t=+$("t").value,clamped=false;
 if(absolute){const max=c.depth(edge,s),wanted=Math.max(0,+$("distance").value||0);t=Math.min(1,wanted/max);clamped=wanted>max;}
 syncEditor();
 coordPoint=c.point(edge,mode,s,t);probeResult=null;probeId++;const token=probeId,k=key();
 $("insetValue").textContent=(Math.max(...c.distances)*(+$("inset").value)).toFixed(3);$("coordSummary").textContent=coordPoint?((coordPoint.interpolated?"Interpolated chart":"Nearest available chart sample")+(coordPoint.ambiguity?" · "+coordPoint.ambiguity+" alternative locations":"")+(clamped?" · requested distance exceeds reach":"")+(coordPoint.pathComplete?"":" · incomplete chart path")):"No valid chart point";
 $("probeStatus").textContent=coordPoint?"Mesh estimate":"Unavailable";updateProbe();requestDraw();clearTimeout(probeTimer);
 if(coordPoint&&worker){const xy=coordPoint.xy.slice();probeTimer=setTimeout(()=>{if(token===probeId&&k===key()&&worker)worker.postMessage({type:"probe",id:token,generation,key:k,xy,chartPath:coordPoint.chartPath});},70);}
}
function updateProbe(){
 const p=coordPoint,r=probeResult,data=$("probeData");data.replaceChildren();
 if(!p)return;const rows=[["Position",vec(r?.p||p.p)],["Normal",vec(r?.n||p.n)],["Tangent",vec(r?.tangent)],["Intrinsic distance",p.distance.toFixed(4)+" units"],["Chart path length",r?.pathLength!=null?r.pathLength.toFixed(4)+" units":"—"],["Chart s / t",p.s.toFixed(3)+" / "+p.t.toFixed(3)],["Chart residual",p.error.toFixed(4)],["Principal curvatures",r?.curvature?r.curvature.k1.toFixed(4)+" / "+r.curvature.k2.toFixed(4):"—"],["Gaussian curvature",r?.curvature?r.curvature.gaussian.toFixed(4):"—"]];
 for(const [name,value] of rows){const d=document.createElement("div");d.append(text("span",name),text("strong",value));data.append(d);}
}
function currentRibbon(){const r=result();if(!r)return null;const edge=Math.max(0,Math.min(r.m.C.E.length-1,+$("edge").value||0));return {edge,ribbon:r.m.loops.flat()[edge]};}
function syncEditor(){
 const c=currentRibbon();if(!c)return;const e=c.ribbon,sel=$("pointIndex"),n=e.p.length;
 if(sel.options.length!==n||sel.dataset.edge!==domain+":"+c.edge){sel.replaceChildren();for(let i=0;i<n;i++)option(sel,i,"Point "+(i+1)+(i===0||i===n-1?" · corner":""));sel.value=Math.floor((n-1)/2);sel.dataset.edge=domain+":"+c.edge;}
 const index=Math.max(0,Math.min(n-1,+sel.value||0));
 if(pairDraft&&pairDraft.edge===c.edge&&pairDraft.index===index&&pairDraft.domain===domain)return;
 const Q=e.q?.[index]||K.controlLoops(result().m.loops).flat()[c.edge].q[index];pairDraft={domain,edge:c.edge,index,P:e.p[index].slice(),Q:Q.slice()};writePair();
}
function writePair(){if(!pairDraft)return;for(const [prefix,arr] of [["p",pairDraft.P],["q",pairDraft.Q]])for(const [i,a] of ["x","y","z"].entries())$(prefix+a).value=Number(arr[i].toPrecision(12));}
function readPair(which){if(!pairDraft)return;const p=["x","y","z"].map(a=>Number($("p"+a).value)),q=["x","y","z"].map(a=>Number($("q"+a).value));if(![...p,...q].every(Number.isFinite))return;if(which==="p"){pairDraft.Q=K.add(pairDraft.Q,K.sub(p,pairDraft.P));pairDraft.P=p;writePair();}else pairDraft.Q=q;}
function init(){
 cases.forEach(c=>option($("domain"),c.id,c.name));methods.forEach(m=>option($("method"),m.id,m.name));METRICS.forEach(m=>option($("matrixMetric"),m[0],m[1]));$("domain").value=domain;$("method").value=method;$("matrixMetric").value="cut";$("cut").value=cuts.get(domain);
 for(const b of document.querySelectorAll("[data-tab]"))b.onclick=()=>setTab(b.dataset.tab);
 const req=$("requirementsTable"),thead=document.createElement("thead"),tr=document.createElement("tr");["ID","Requirement","State","Current implementation"].forEach(x=>tr.append(text("th",x)));thead.append(tr);const body=document.createElement("tbody");REQUIREMENTS.forEach(row=>{const t=document.createElement("tr");row.forEach(x=>t.append(text("td",x)));body.append(t);});req.append(thead,body);
 cases.forEach(c=>{const b=document.createElement("button");b.append(text("span",c.name),text("small",c.type));b.onclick=()=>select(c.id,method,true);$("domainList").append(b);});
 METRICS.forEach(m=>{const p=document.createElement("p");p.append(text("strong",m[1]+": "),document.createTextNode(m[3]));$("metricNotes").append(p);});
 $("domain").onchange=()=>select($("domain").value,method);$("method").onchange=()=>select(domain,$("method").value);
 $("res").onchange=()=>{res=+$("res").value;invalidate();};$("cut").oninput=()=>{$("cutValue").textContent=Math.round(+$("cut").value*100)+"%";};$("cut").onchange=()=>{cuts.set(domain,+$("cut").value);invalidate();};
 $("computeDomain").onclick=()=>startQueue("domain");$("computeAll").onclick=()=>startQueue("all");$("matrixMetric").onchange=matrix;
 $("info").onclick=()=>showInfo();$("reset").onclick=()=>{yaw=-.72;pitch=.42;zoom=1;requestDraw();};
 for(const id of ["operation","wire","ribbons","normals","shading"])$(id).onchange=requestDraw;
 for(const id of ["coordMode","edge","depthType","s","t","distance","inset","contours","editHandles"])$(id).oninput=updateCoords;
 $("pointIndex").onchange=()=>{pairDraft=null;syncEditor();requestDraw();};
 for(const id of ["px","py","pz","qx","qy","qz"])$(id).oninput=()=>{readPair(id[0]);requestDraw();};
 $("coincident").onclick=()=>{if(pairDraft){pairDraft.Q=pairDraft.P.slice();writePair();requestDraw();}};
 $("applyPair").onclick=()=>{if(!pairDraft||!result())return;try{const {edge,index,P,Q}=pairDraft;const loops=K.editPair(result().m.loops,edge,index,P,Q);edits.set(domain,{loops});invalidate();}catch(e){$("editStatus").textContent=e.message;}};
 $("clearTilt").onclick=()=>{edits.delete(domain);pairDraft=null;invalidate();};
 for(const canvas of [$("view"),$("coordView")]){
  canvas.addEventListener("pointerdown",e=>{canvas.setPointerCapture(e.pointerId);
   if(canvas===$("coordView")&&$("editHandles").checked){const b=canvas.getBoundingClientRect(),x=e.clientX-b.left,y=e.clientY-b.top,hit=handleHits.reduce((best,h)=>Math.hypot(h.x-x,h.y-y)<Math.min(12,best?Math.hypot(best.x-x,best.y-y):Infinity)?h:best,null);if(hit){$("pointIndex").value=hit.index;pairDraft=null;syncEditor();handleDrag={id:e.pointerId,kind:hit.kind,x:e.clientX,y:e.clientY,scale:hit.scale};requestDraw();return;}}
   pointers.set(e.pointerId,[e.clientX,e.clientY]);});
  canvas.addEventListener("pointermove",e=>{if(handleDrag?.id===e.pointerId&&pairDraft){const h=handleDrag,dx=(e.clientX-h.x)/h.scale,dy=-(e.clientY-h.y)/h.scale,vy=-Math.sin(pitch)*dy,dz=Math.cos(pitch)*dy,d=[Math.cos(yaw)*dx+Math.sin(yaw)*vy,-Math.sin(yaw)*dx+Math.cos(yaw)*vy,dz];if(h.kind==="P"){pairDraft.P=K.add(pairDraft.P,d);pairDraft.Q=K.add(pairDraft.Q,d);}else pairDraft.Q=K.add(pairDraft.Q,d);h.x=e.clientX;h.y=e.clientY;writePair();requestDraw();return;}const p=pointers.get(e.pointerId);if(!p)return;const q=[e.clientX,e.clientY];if(pointers.size===2){const o=[...pointers].find(([k])=>k!==e.pointerId)[1],a=Math.hypot(p[0]-o[0],p[1]-o[1]),b=Math.hypot(q[0]-o[0],q[1]-o[1]);if(a>1)zoom=Math.max(.3,Math.min(5,zoom*b/a));}else{yaw-=(q[0]-p[0])*.009;pitch=Math.max(-1.5,Math.min(1.5,pitch+(q[1]-p[1])*.009));}pointers.set(e.pointerId,q);requestDraw();});
  for(const event of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(event,e=>{pointers.delete(e.pointerId);if(handleDrag?.id===e.pointerId)handleDrag=null;});
  canvas.addEventListener("wheel",e=>{e.preventDefault();zoom=Math.max(.3,Math.min(5,zoom*Math.exp(-e.deltaY*.0015)));requestDraw();},{passive:false});new ResizeObserver(requestDraw).observe(canvas);
 }
 window.addEventListener("testlab:themechange",requestDraw);refresh();pump();
}
function requestDraw(){if(!raf)raf=requestAnimationFrame(()=>{raf=0;if(tab==="surfaces")drawSurfaces();else if(tab==="coordinates")drawCoordinates();});}
function render(canvas,panels,overlay){
 const W=canvas.clientWidth,H=canvas.clientHeight;if(!W||!H)return;
 const ctx=canvas.getContext("2d"),dpr=Math.min(devicePixelRatio||1,1.5,2200/W),bw=Math.max(1,Math.round(W*dpr)),bh=Math.max(1,Math.round(H*dpr));
 if(canvas.width!==bw||canvas.height!==bh){canvas.width=bw;canvas.height=bh;}ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,W,H);
 const css=getComputedStyle(document.documentElement),ink=css.getPropertyValue("--ink").trim()||"#ddd",muted=css.getPropertyValue("--muted").trim()||"#888",border=css.getPropertyValue("--border").trim()||"#444",accent=css.getPropertyValue("--accent").trim()||"#88a6b8";
 const image=ctx.createImageData(bw,bh),pixels=image.data,depth=new Float32Array(bw*bh);depth.fill(-Infinity);const wire=$("wire").checked,light=K.unit([.5,-.7,1]);const shade=canvas===$("coordView")?"clay":$("shading").value;
 function normals(m){
  if(m.normals)return m.normals;
  const a=m.v.map(()=>[0,0,0]);for(const f of m.faces){const n=K.cross(K.sub(m.v[f[1]],m.v[f[0]]),K.sub(m.v[f[2]],m.v[f[0]]));for(const i of f)a[i]=K.add(a[i],n);}
  return m.normals=a.map(K.unit);
 }
 function raster(a,b,c,na,nb,nc,k,clip){
  const ax=a[0]*dpr,ay=a[1]*dpr,bx=b[0]*dpr,by=b[1]*dpr,cx=c[0]*dpr,cy=c[1]*dpr;
  const det=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy);if(Math.abs(det)<1e-8)return;
  const x0=Math.max(clip[0],Math.floor(Math.min(ax,bx,cx))),x1=Math.min(clip[2],Math.ceil(Math.max(ax,bx,cx))),y0=Math.max(clip[1],Math.floor(Math.min(ay,by,cy))),y1=Math.min(clip[3],Math.ceil(Math.max(ay,by,cy)));
  const ha=Math.hypot(bx-cx,by-cy)/Math.abs(det),hb=Math.hypot(cx-ax,cy-ay)/Math.abs(det),hc=Math.hypot(ax-bx,ay-by)/Math.abs(det);
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const u=((by-cy)*(x+.5-cx)+(cx-bx)*(y+.5-cy))/det,v=((cy-ay)*(x+.5-cx)+(ax-cx)*(y+.5-cy))/det,w=1-u-v;
   if(u< -1e-7||v< -1e-7||w< -1e-7)continue;
   const z=u*a[2]+v*b[2]+w*c[2],idx=y*bw+x;if(z<depth[idx])continue;depth[idx]=z;
   const nx=u*na[0]+v*nb[0]+w*nc[0],ny=u*na[1]+v*nb[1]+w*nc[1],nz=u*na[2]+v*nb[2]+w*nc[2],nlen=Math.hypot(nx,ny,nz)||1;
   let g=95+105*Math.abs((nx*light[0]+ny*light[1]+nz*light[2])/nlen);
   if(shade!=="clay"){let a=(Math.cos(yaw)*nx-Math.sin(yaw)*ny)/nlen,b=(Math.sin(yaw)*nx+Math.cos(yaw)*ny)/nlen,c=nz/nlen,sy=Math.cos(pitch)*c-Math.sin(pitch)*b,sz=Math.cos(pitch)*b+Math.sin(pitch)*c;if(sz<0){a=-a;sy=-sy;sz=-sz;}const rx=2*sz*a,ry=2*sz*sy,rz=2*sz*sz-1;
    if(shade==="zebra"){const band=.5+.5*Math.cos(18*(rx*.82+ry*.36)+2*rz);g=35+210*Math.max(0,Math.min(1,(band-.35)/.30));}
    else{const strip=Math.exp(-((rx+.35)**2)*28)*Math.exp(-((ry-.25)**2)*2),soft=Math.exp(-((rx-.55)**2+(ry+.35)**2)*6),rim=(1-Math.abs(sz))**3;g=52+102*(.5+.5*ry)+112*strip+62*soft+45*rim;}
   }
   if(wire){const edge=Math.min(u/(ha||1),v/(hb||1),w/(hc||1));g*=1-.35*Math.max(0,1-edge/(.85*dpr));}
   const q=idx*4;pixels[q]=pixels[q+1]=pixels[q+2]=g;pixels[q+3]=255;
  }
 }


 const stacked=W<650&&panels.length>1,pw=stacked?W:W/panels.length,ph=stacked?H/panels.length:H,layout=[];
 for(const [i,panel] of panels.entries()){
  const l=stacked?0:i*pw,t=stacked?i*ph:0,x=l+pw/2,y=t+ph*.53,model=panel.models[0],base=panel.base||model,points=base?.v||[],center=points.length?K.avg(points):[0,0,0],extent=points.length?Math.max(...points.map(p=>K.dist(p,center)),1e-9):1,s=Math.min(pw,ph)*.37*zoom/extent;
  const project=p=>{let [a,b,c]=K.sub(p,center);if(panel.flat)return [x+s*a,y-s*b,c];let u=Math.cos(yaw)*a-Math.sin(yaw)*b,v=Math.sin(yaw)*a+Math.cos(yaw)*b;return [x+s*u,y-s*(Math.cos(pitch)*c-Math.sin(pitch)*v),Math.cos(pitch)*v+Math.sin(pitch)*c];};
  const clip=[Math.max(0,Math.round(l*dpr)),Math.max(0,Math.round(t*dpr)),Math.min(bw-1,Math.round((l+pw)*dpr)-1),Math.min(bh-1,Math.round((t+ph)*dpr)-1)];
  panel.models.forEach((m,k)=>{const p=m.v.map(project),n=normals(m);for(const f of m.faces)raster(p[f[0]],p[f[1]],p[f[2]],n[f[0]],n[f[1]],n[f[2]],k,clip);});
  layout.push({panel,project,l,t,pw,ph,x,y,s});
 }
 ctx.putImageData(image,0,0);
 for(const [i,p] of layout.entries()){const {panel,project,l,t,x,y}=p;ctx.save();ctx.beginPath();ctx.rect(l,t,pw,ph);ctx.clip();
  const path=(arr,stroke=ink,width=1,dash=[])=>{if(arr.length<2)return;ctx.beginPath();arr.forEach((q,k)=>{const z=project(q);k?ctx.lineTo(z[0],z[1]):ctx.moveTo(z[0],z[1]);});ctx.strokeStyle=stroke;ctx.lineWidth=width;ctx.setLineDash(dash);ctx.stroke();ctx.setLineDash([]);};
  const dot=(point,fill=accent,r=3)=>{const q=project(point);ctx.beginPath();ctx.arc(q[0],q[1],r,0,2*Math.PI);ctx.fillStyle=fill;ctx.fill();};
  ctx.fillStyle=ink;ctx.font="12px system-ui";ctx.textAlign="center";ctx.textBaseline="middle";ctx.fillText(panel.label,x,t+17);
  if(!panel.models.length){ctx.fillStyle=muted;ctx.font="11px system-ui";ctx.fillText(panel.empty||"Unavailable",x,y);}
  for(const m of panel.models){
   for(const loop of m.loops||[])for(const e of loop){path(e.p,ink,1.25);
    if($("ribbons").checked&&!panel.flat){const stride=Math.max(1,Math.floor((e.p.length-1)/6)),s=(m.C?.frame.scale||K.scaleOf(m.v))*.045;for(let j=0;j<e.p.length;j+=stride){const tangent=K.unit(K.sub(e.p[Math.min(j+1,e.p.length-1)],e.p[Math.max(0,j-1)])),dir=K.unit(K.cross(e.n[j],tangent));path([e.p[j],K.add(e.p[j],K.mul(dir,s))],accent,1);}}
   }
   if($("normals").checked&&!panel.flat){const stride=Math.max(1,Math.floor(m.v.length/40)),s=(m.C?.frame.scale||K.scaleOf(m.v))*.055;for(let j=0;j<m.v.length;j+=stride)path([m.v[j],K.add(m.v[j],K.mul(m.normals[j],s))],accent,1);}
  }
  if(overlay)overlay(i,p,path,dot,accent,ink);
  ctx.restore();if(i){ctx.strokeStyle=border;ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(l,t);ctx.lineTo(stacked?l+pw:l,stacked?t:t+ph);ctx.stroke();}
 }
}
function drawSurfaces(){
 const r=result(),op=$("operation").value,e=cache.get(key())?.error;
 if(!r){render($("view"),[{label:"Original",models:[],empty:e||"Computing…"}]);return;}
 let panels=[{label:"Original",models:[r.m],base:r.m}],models=[],label,empty;
 if(op==="cut"){models=r.children;label="Independently rebuilt children";empty=r.notes.cut;}
 if(op==="repeat"){models=r.repeated;label="Repeated cut";empty=r.notes.repeat;}
 if(op==="extend"){models=r.extension?[r.extension]:[];label="Exterior continuation + rebuild";empty=r.notes.extension;}
 if(op==="join"){models=r.joined?[r.children[0],r.joined]:[];label="Adjacent patch · ribbon matched";empty=r.notes.adjacent;}
 if(op==="reference"){models=[r.ref];label="Independent reference";}
 panels.push({label,models,base:r.m,empty:empty?.slice(0,70)});
 render($("view"),panels,(i,p,path,dot,accent)=>{if(op==="cut"||op==="repeat"||op==="join"){if(r.seam)path(r.seam.p,accent,2);}if(op==="extend"&&i===1)for(const l of r.m.loops)for(const e of l)path(e.p,accent,1.2,[3,3]);});
}
function drawCoordinates(){
 handleHits=[];const r=result(),co=getCoordinates(),point=coordPoint;if(!r||!co){render($("coordView"),[{label:"Surface",models:[],empty:"Computing…"}]);return;}
 const m=r.m,edge=Math.max(0,Math.min(m.C.E.length-1,+$("edge").value||0)),mode=$("coordMode").value,V=co.chartValues(edge,mode),flat={...m,v:m.p.map(q=>[...q,0]),normals:m.p.map(()=>[0,0,1]),loops:m.rings.map(ids=>[{p:ids.concat(ids[0]).map(i=>[...m.p[i],0]),n:ids.concat(ids[0]).map(()=>[0,0,1])}])};
 const panels=[{label:"Intrinsic surface",models:[m]},{label:"Derived projected chart",models:[flat],flat:true}];
 render($("coordView"),panels,(i,p,path,dot,accent,ink)=>{
  const mesh=i?flat:m;
  const selected=m.C.E[edge].ids.map(k=>mesh.v[k]);path(selected,accent,2.5);
  const lines=(field,levels,stroke,width,dash=[])=>K.isolines(mesh,field,levels).forEach(a=>path(a,stroke,width,dash));
  if($("contours").checked){const max=Math.max(...co.distances),level=max*(+$("inset").value);lines(co.distances,[.15,.3,.45,.6,.75,.9].map(t=>t*max),ink,.6,[2,3]);if(level>0)lines(co.distances,[level],accent,1.8);}
  if(mode==="medial"){const segments=i?co.medialXY.map(a=>a.map(p=>[...p,0])):co.medial;segments.forEach(a=>path(a,accent,1.5,[3,2]));}
  // Draw isolines in the clipped coordinate chart itself. This avoids
  // throwing away every triangle that straddles a medial boundary.
  for(const tri of co.chartTriangles(edge))for(const field of ["s","t"])for(const level of [.2,.4,.6,.8]){const hits=[];for(let k=0;k<3;k++){const a=tri[k],b=tri[(k+1)%3];if((a[field]<level)!==(b[field]<level)){const t=(level-a[field])/(b[field]-a[field]),x=i?[...a.xy,0]:a.p,y=i?[...b.xy,0]:b.p;hits.push(K.add(x,K.mul(K.sub(y,x),t)));}}if(hits.length===2)path(hits,accent,.8);}
  if(point){let q;if(i){q=[...point.xy,0];path(point.chartPath.map(x=>[...x,0]),accent,2);}else{q=probeResult?.p||point.p;path(probeResult?.path||point.path,accent,2);const n=probeResult?.n||point.n;path([q,K.add(q,K.mul(n,m.C.frame.scale*.14))],ink,2);}dot(q,accent,4.5);}
  if(!i&&$("editHandles").checked){const r=currentRibbon();if(r){const e=r.ribbon,P=e.p.map(x=>x.slice()),Q=(e.q||K.controlLoops(m.loops).flat()[edge].q).map(x=>x.slice()),j=pairDraft?.index;if(pairDraft?.edge===edge){P[j]=pairDraft.P;Q[j]=pairDraft.Q;}
   path(P,ink,1.6);path(Q,accent,1.6,[4,2]);for(let k=0;k<P.length;k++){path([P[k],Q[k]],accent,.9);dot(P[k],ink,k===j?4.5:2.7);dot(Q[k],accent,k===j?5:3.2);for(const [kind,pts] of [["P",P],["Q",Q]]){const [x,y]=p.project(pts[k]);handleHits.push({kind,index:k,x,y,scale:p.s});}}}}

 });
}
init();
})();