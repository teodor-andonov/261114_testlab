import {Box3,BoxGeometry,Vector3} from 'three';

export function boxPart(id,name,group,center,dimensions,color,solid=false) {
  const g=new BoxGeometry(...dimensions).translate(...center);
  const p={id,name,group,color,solid,positions:g.attributes.position.array,
    normals:g.attributes.normal.array,indices:Uint32Array.from(g.index.array)};
  g.dispose();
  return p;
}

export function demo(kind='pavilion'){
  const parts=[];
  const add=(name,group,center,size,color,solid)=>parts.push(boxPart(parts.length+1,name,group,center,size,color,solid));
  const slab=[.70,.71,.73,1], aluminum=[.39,.43,.48,1], glass=[.53,.68,.76,1], walls=[.82,.81,.77,1];
  if(kind==='stress'){
    for(let level=0;level<5;level++)for(let z=0;z<20;z++)for(let x=0;x<20;x++){
      add(`Panel ${parts.length+1}`,`Tier ${level+1}`,[(x-9.5)*2,level*3.2,-(z-9.5)*2],[1.82,.32+(x+z)%7*.08,1.82],(x+z)%3===0?glass:slab);
    }
    return {name:'Panel array',parts,walk:false};
  }
  add('Ground slab','Structure',[0,-.16,0],[19,.32,15],slab);
  add('Upper slab','Structure',[0,3.5,-2],[15,.32,8],slab);
  add('Canopy','Structure',[0,7.1,-2],[16,.3,9],slab);
  add('Back wall','Envelope',[0,1.67,-6],[15,3.34,.3],walls,true);
  add('Left wall','Envelope',[-7.5,1.67,-2],[.3,3.34,8],walls,true);
  add('Right wall','Envelope',[7.5,1.67,-2],[.3,3.34,8],walls,true);
  for(const x of [-6,-3,0,3,6]) for(const z of [-4,2]){
    add(`Column ${x}/${z}`,'Structure',[x,1.67,z],[.32,3.34,.32],aluminum,true);
  }
  for(let i=0;i<10;i++){
    add(`Upper panel ${i+1}`,'Facade',[-6.75+i*1.5,5.35,2],[1.42,3.24,.10],glass);
  }
  for(let i=0;i<4;i++){
    add(`Partition ${i+1}`,'Interior',[1+i*1.15,1.15,-1],[1.15,2.3,.23],walls,true);
  }
  return {name:'Pavilion',parts,walk:true};
}

export function rhinoScene(imported, filename){
  const parts=imported.meshes.filter(m=>!m.hidden).map(m=>{
    const entity=imported.entities[m.entity];
    const positions=m.positions.slice(), normals=m.normals.slice();
    // Rhino/IFC Z-up to lab Y-up: a proper rotation, so triangle winding survives.
    for(let i=0;i<positions.length;i+=3){
      const y=positions[i+1]+m.origin[1], z=positions[i+2]+m.origin[2];
      positions[i]+=m.origin[0]; positions[i+1]=z; positions[i+2]=-y;
      const ny=normals[i+1]; normals[i+1]=normals[i+2]; normals[i+2]=-ny;
    }
    return {id:m.entity+1,name:entity.name,group:imported.layers[entity.layer]?.fullPath??'Objects',
      type:entity.ifcClass,properties:entity.propertySets,positions,normals,indices:m.indices,color:m.color};
  });
  const omitted=Object.values(imported.skipped??{}).reduce((a,b)=>a+b,0)
    +(imported.curves?.length??0)+(imported.pointClouds?.length??0)+(imported.textDots?.length??0)
    +(imported.meshes.length-parts.length);
  return {name:filename,parts,walk:false,omitted};
}

export function prepare(model){
  const bounds=new Box3(), point=new Vector3(), entities=new Map(), blockers=[];
  let triangles=0;
  for(const p of model.parts){
    const partBox=new Box3();
    for(let i=0;i<p.positions.length;i+=3) partBox.expandByPoint(point.fromArray(p.positions,i));
    bounds.union(partBox);
    if(p.solid) blockers.push(partBox);
    const e=entities.get(p.id);
    if(e) e.bounds.union(partBox);
    else entities.set(p.id,{...p,bounds:partBox.clone()});
    triangles+=p.indices.length/3;
  }
  if(bounds.isEmpty()) throw new Error('No visible triangle meshes in this file.');
  return {...model,bounds,entities,blockers,triangles};
}

export function rendererMeshes(parts){
  return parts.map(p=>({expressId:p.id,positions:p.positions,normals:p.normals,indices:p.indices,color:p.color}));
}
