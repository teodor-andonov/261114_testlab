"use strict";
importScripts("geometry.js");
const models=new Map(),refs=new Map();
self.onmessage=({data:d})=>{
 const {type,id,generation}=d;
 try{
  if(type==="probe"){
   const m=models.get(d.key);if(!m)throw Error("Evaluator not cached");
   const r=RS.differential(m,...d.xy);if(r&&Array.isArray(d.chartPath)){r.path=d.chartPath.map(p=>m.evaluate(...p)).filter(Boolean);r.pathLength=r.path.reduce((s,p,i)=>i?s+RS.dist(p,r.path[i-1]):0,0);}self.postMessage({type,id,generation,key:d.key,result:r});return;
  }
  if(type!=="run")return;
  const c=RS.cases.find(c=>c.id===d.domain);if(!c)throw Error("Unknown domain");
  const refKey=c.id+"|"+d.res;
  if(!refs.has(refKey))refs.set(refKey,RS.reference(c,Math.max(26,d.res*2)));
  const start=performance.now(),r=RS.run(c,d.method,d.res,d.cut,d.edit,refs.get(refKey)),co=RS.coordinates(r.m),coord=RS.coordinateTests(c,r.m,co);
  models.set(d.key,r.m);
  const packed={m:RS.serial(r.m),children:r.children.map(RS.serial),extension:RS.serial(r.extension),repeated:r.repeated.map(RS.serial),joined:RS.serial(r.joined),ref:{v:r.ref.v,faces:r.ref.faces,normals:r.ref.normals,loops:RS.sourceLoops(c,12)},seam:r.seam,tests:{...r.tests,...coord},notes:r.notes,kind:r.kind,degree:r.degree,elapsed:performance.now()-start};
  self.postMessage({type,id,generation,key:d.key,result:packed});
 }catch(e){self.postMessage({type,id,generation,key:d.key,error:e.message||String(e)});}
};