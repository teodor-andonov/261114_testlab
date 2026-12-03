"use strict";
// Experimental analytic subdivision. No model-type detection in refiners.
const AS=(()=>{
const {add,sub,mul,dot,cross,unit,len,dist,avg,scaleOf}=RS,clamp=(x,a=-1,b=1)=>Math.max(a,Math.min(b,x)),mix=(a,b,t)=>add(mul(a,1-t),mul(b,t)),edgeKey=(a,b)=>a<b?a+":"+b:b+":"+a;
const cases=[...RS.cases.map(c=>({id:c.id,name:c.name})),
 {id:"corner",name:"Two-arm corner",curve:true},
 {id:"square",name:"Closed quadrilateral",curve:true},
 {id:"octahedron",name:"Octahedron"},
 {id:"cylinder-cage",name:"Cylinder cage"},
 {id:"two-quads",name:"Two perpendicular quads"},
 {id:"cube",name:"Cube"},
 {id:"twisted-grid",name:"Twisted quad grid"}
];
function rationalCorner(a,b,c){
 const u=unit(sub(a,b)),v=unit(sub(c,b)),w=Math.sqrt(Math.max(1e-8,(1-dot(u,v))/2));
 // All corners use the same angle-dependent rational weight.
 // The symmetric tangent polygon is an exact circular arc; unequal
 // arms produce a different conic without any circle/fillet classifier.
 const H=[ [...a,1],[...mul(b,w),w],[...c,1] ];
 return {H,w};
}
function dehom(q){return q.slice(0,3).map(x=>x/q[3]);}
function subdivideBezier(H,level){
 let pieces=[H];
 for(let i=0;i<level;i++){const out=[];for(const [a,b,c] of pieces){const x=mix(a,b,.5),y=mix(b,c,.5),z=mix(x,y,.5);out.push([a,x,z],[z,y,c]);}pieces=out;}
 return pieces;
}
function curvePoint(H,t){const [a,b,c]=H;return dehom(add(add(mul(a,(1-t)**2),mul(b,2*t*(1-t))),mul(c,t*t)));}
function polygonCurve(p,closed,level){
 const n=p.length,segments=[];
 for(let i=0;i<(closed?n:n-1);i++){const j=(i+1)%n,t=unit(sub(p[j],p[i]));segments.push({p:mix(p[i],p[j],.5),n:unit([-t[1],t[0],0])});}
 let q=closed?segments:[{p:p[0],n:segments[0].n},...segments.slice(1,-1),{p:p.at(-1),n:segments.at(-1).n}];
 // All new positions use exactly the same geometric normalAverage as
 // surface refinement. Connectivity is 1D. The dual polygon is only
 // initialization; old internal vertices are also updated.
 for(let l=0;l<level+3;l++){const out=[];for(let i=0;i<q.length;i++){
  const a=q[i],prev=q[(i+q.length-1)%q.length],next=q[(i+1)%q.length];
  out.push(!closed&&(i===0||i===q.length-1)?a:normalAverage([prev.p,a.p,next.p],[prev.n,a.n,next.n],[.125,.75,.125]));
  if(closed||i<q.length-1)out.push(normalAverage([a.p,next.p],[a.n,next.n]));
 }q=out;}
 const curve=q.map(x=>x.p),refined=curve.slice(0,-1).map((x,i)=>[x,curve[i+1]]);if(closed)refined.push([curve.at(-1),curve[0]]);
 return {curve,refined,corners:[],normals:q.map(x=>x.n)};
}
// Derive vertex normals from incident oriented polygon faces using
// angle weights. Input is positions and connectivity only.
function cageNormals(v,faces){
 const n=v.map(()=>[0,0,0]);
 for(const f of faces){let normal=[0,0,0];for(let i=0;i<f.length;i++)normal=add(normal,cross(v[f[i]],v[f[(i+1)%f.length]]));normal=unit(normal);
  for(let i=0;i<f.length;i++){const a=v[f[i]],b=v[f[(i+f.length-1)%f.length]],c=v[f[(i+1)%f.length]],w=Math.acos(clamp(dot(unit(sub(b,a)),unit(sub(c,a)))));n[f[i]]=add(n[f[i]],mul(normal,w));}}
 return n.map(q=>len(q)>1e-10?unit(q):[0,0,1]);
}
// Nonlinear normal average. Fit a common local signed curvature radius
// to point/normal differences, then move the linear average by the change
// in the normalized average normal. Exact for consistent sphere/cylinder
// point-normal data. This is an original experimental stencil, not the
// published Yang subdivision scheme.
function normalAverage(points,normals,weights=null){
 const W=weights||points.map(()=>1/points.length),mean=ps=>ps.reduce((a,p,i)=>add(a,mul(p,W[i])),[0,0,0]),p=mean(points),n=mean(normals),N=len(n)>1e-9?unit(n):normals[0].slice();
 let num=0,den=0;for(let i=0;i<points.length;i++){const dn=sub(normals[i],n);num+=W[i]*dot(sub(points[i],p),dn);den+=W[i]*dot(dn,dn);}
 const radius=den>1e-10?num/den:0,delta=mul(sub(N,n),radius),span=Math.max(...points.map(q=>dist(q,p)),1e-12),correction=len(delta)>span*.8?mul(unit(delta),span*.8):delta;
 return {p:add(p,correction),n:N};
}
function refine(m){
 const v=m.v.map(p=>p.slice()),normals=m.normals.map(n=>n.slice()),edges=new Map(),faces=[],neighbors=m.v.map(()=>new Set()),boundary=m.v.map(()=>[]),counts=new Map();
 for(const f of m.faces)for(let i=0;i<f.length;i++){const a=f[i],b=f[(i+1)%f.length],k=edgeKey(a,b);neighbors[a].add(b);neighbors[b].add(a);counts.set(k,(counts.get(k)||0)+1);}
 for(const [k,count] of counts)if(count===1){const [a,b]=k.split(":").map(Number);boundary[a].push(b);boundary[b].push(a);}
 for(let i=0;i<m.v.length;i++){const ids=boundary[i].length===2?boundary[i]:[...neighbors[i]];if(!ids.length)continue;const alpha=boundary[i].length===2?.25:ids.length===3?.5625:.375;const I=[i,...ids],w=[1-alpha,...ids.map(()=>alpha/ids.length)],q=normalAverage(I.map(j=>m.v[j]),I.map(j=>m.normals[j]),w);v[i]=q.p;normals[i]=q.n;}
 function make(ids){const r=normalAverage(ids.map(i=>m.v[i]),ids.map(i=>m.normals[i])),id=v.length;v.push(r.p);normals.push(r.n);return id;}
 function edge(a,b){const k=edgeKey(a,b);if(!edges.has(k))edges.set(k,make([a,b]));return edges.get(k);}
 for(const f of m.faces){const mid=f.map((a,i)=>edge(a,f[(i+1)%f.length]));
  if(f.length===3){const [a,b,c]=f,[x,y,z]=mid;faces.push([a,x,z],[x,b,y],[z,y,c],[x,y,z]);}
  else{const center=make(f);for(let i=0;i<f.length;i++)faces.push([f[i],mid[i],center,mid[(i+f.length-1)%f.length]]);}
 }return {v,normals,faces};
}
function initial(id,stretch=1){
 if(id==="sphere")id="octahedron";if(id==="cylinder")id="cylinder-cage";
 let v,faces;
 if(id==="octahedron"){v=[[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];faces=[];for(const a of [0,1])for(const b of [2,3])for(const c of [4,5])faces.push([a,b,c]);}
 else if(id==="cylinder-cage"){const n=8;v=[];faces=[];for(const z of [-.75,.75])for(let i=0;i<n;i++){const t=2*Math.PI*i/n;v.push([Math.cos(t),Math.sin(t),z]);}for(let i=0;i<n;i++)faces.push([i,(i+1)%n,(i+1)%n+n,i+n]);}
 else if(id==="two-quads"){v=[[-1,0,0],[0,0,0],[0,1,0],[-1,1,0],[0,0,1],[0,1,1]];faces=[[0,1,2,3],[1,4,5,2]];}
 else if(id==="cube"){v=[[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]];faces=[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];}
 else if(id==="twisted-grid"){v=[];faces=[];for(let j=0;j<3;j++)for(let i=0;i<3;i++){const x=i-1,y=j-1;v.push([x,y,.6*x*y+.2*Math.sin(3*x+y)]);}for(let j=0;j<2;j++)for(let i=0;i<2;i++){const k=j*3+i;faces.push([k,k+1,k+4,k+3]);}}
 else {const c=RS.cases.find(c=>c.id===id);if(!c)throw Error("Unknown polygon cage");const paths=c.curves.map(l=>l.flatMap(fn=>Array.from({length:2},(_,i)=>fn(i/2)))),T=RS.triangulate(paths,4);v=T.p.map(p=>RS.source(c,...p));faces=T.faces;}
 v=v.map(([x,y,z])=>[x*stretch,y,z]);
 if(id==="octahedron")faces=faces.map(f=>dot(cross(sub(v[f[1]],v[f[0]]),sub(v[f[2]],v[f[0]])),avg(f.map(i=>v[i])))<0?[f[0],f[2],f[1]]:f);
 return {v,faces,normals:cageNormals(v,faces)};
}
function display(m){return {v:m.v,normals:m.normals,faces:m.faces.flatMap(f=>{const out=[];for(let i=1;i<f.length-1;i++)out.push([f[0],f[i],f[i+1]]);return out;}),loops:[]};}
function lines(m){const E=new Map();for(const f of m.faces)for(let i=0;i<f.length;i++){const a=f[i],b=f[(i+1)%f.length];E.set(edgeKey(a,b),[m.v[a],m.v[b]]);}return [...E.values()];}
function evaluate(id,level=4,armA=1,armB=1,angle=90,stretch=1,custom=null){
 level=Math.max(0,Math.min(5,Math.round(level)));
 if(id==="corner"||id==="square"){
  const rad=angle*Math.PI/180,p=custom?.curve?custom.p.map(p=>p.slice()):id==="corner"?[[0,-armA,0],[0,0,0],[armB*Math.sin(rad),-armB*Math.cos(rad),0]]:[[-stretch,-1,0],[stretch,-1,0],[stretch,1,0],[-stretch,1,0]],closed=custom?.curve?custom.closed:id==="square",r=polygonCurve(p,closed,level),size=scaleOf(p);
  let circle=null,err=null,facet=null;
  // Independent test of the symmetric circular case. Not used in construction.
  if(!custom&&!closed&&Math.abs(armA-armB)<1e-8){const a=p[0],b=p[1],c=p[2],bis=unit(add(unit(sub(a,b)),unit(sub(c,b)))),center=add(b,mul(bis,armA/Math.cos(rad/2))),radius=dist(center,a);circle={center,radius};err=100*Math.max(...r.curve.map(q=>Math.abs(dist(q,center)-radius)))/radius;facet=100*Math.max(...r.curve.slice(1).map((q,i)=>Math.abs(dist(mix(q,r.curve[i],.5),center)-radius)))/radius;}
  const m={v:p.concat(r.curve),normals:p.concat(r.curve).map(()=>[0,0,1]),faces:[],loops:[]};
  return {id,curve:true,cage:p,closed,...r,model:m,vertexError:err,facetError:facet,vertices:r.curve.length,polygons:r.refined.length,weight:null,size};
 }
 const cage=custom?{v:custom.v.map(p=>p.slice()),faces:custom.faces.map(f=>f.slice()),normals:cageNormals(custom.v,custom.faces)}:initial(id,stretch);let m=cage;for(let i=0;i<level;i++)m=refine(m);const model=display(m),reference=!custom&&Math.abs(stretch-1)<1e-8?(["octahedron","sphere"].includes(id)?p=>Math.abs(len(p)-1):["cylinder-cage","cylinder","convex-cylinder","concave-cylinder"].includes(id)?p=>Math.abs(Math.hypot(p[0],p[1])-1):null):null;
 let vertexError=null,facetError=null;if(reference){vertexError=100*Math.max(...m.v.map(reference));facetError=100*Math.max(...model.faces.map(f=>reference(avg(f.map(i=>m.v[i])))));}
 let referenceError=null;const c=RS.cases.find(c=>c.id===id);if(!custom&&c&&Math.abs(stretch-1)<1e-8){const ref=RS.reference(c,26);referenceError=RS.referenceScore(c,{...model,C:{frame:{scale:scaleOf(cage.v)}}},ref);}return {id,curve:false,cage,model,refined:lines(m),cageLines:lines(cage),vertexError,facetError,referenceError,vertices:m.v.length,polygons:m.faces.length};
}
return {cases,evaluate,refine,initial,normalAverage,polygonCurve};
})();