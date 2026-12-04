import * as THREE from 'three';

export function geometry(p){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(p.positions,3));
  g.setIndex(new THREE.BufferAttribute(p.indices,1));
  if(p.normals.length===p.positions.length)g.setAttribute('normal',new THREE.BufferAttribute(p.normals,3));
  else g.computeVertexNormals();
  return g;
}

export function makeEngine(canvas,objects){
  const r=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
  r.setPixelRatio(Math.min(devicePixelRatio||1,1.5));
  const scene=new THREE.Scene();
  scene.add(new THREE.HemisphereLight(0xffffff,0x777d85,2.1));
  for(const object of objects)scene.add(object);
  const sun=new THREE.DirectionalLight(0xfff5e9,2.2);sun.position.set(5,12,7);scene.add(sun);
  const bg=new THREE.Color();
  let selected=null;
  const selectedMaterial=new THREE.MeshStandardMaterial({color:0x5088ca,roughness:.8,side:THREE.DoubleSide});
  return {
    resize:(w,h)=>r.setSize(w,h,false),
    setObjects(next){
      for(const m of objects)scene.remove(m);
      objects=next;for(const object of objects)scene.add(object);selected=null;
    },
    draw(camera,id,background){
      if(selected!==id){
        for(const m of objects)m.material=m.userData.id===id?selectedMaterial:m.userData.base;
        selected=id;
      }
      scene.background=bg.setStyle(background);
      r.render(scene,camera);
      return r.info.render.calls;
    },
    dispose(){selectedMaterial.dispose();r.dispose();r.forceContextLoss();},
  };
}
