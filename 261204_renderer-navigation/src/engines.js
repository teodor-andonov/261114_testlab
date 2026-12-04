import * as THREE from 'three';
import {rendererMeshes} from './model.js';

export function geometry(p){
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(p.positions,3));
  g.setAttribute('normal',new THREE.BufferAttribute(p.normals,3));
  g.setIndex(new THREE.BufferAttribute(p.indices,1));
  return g;
}

export async function makeEngine(kind,canvas,objects,model){
  const bg=new THREE.Color();
  if(kind==='three'){
    const r=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
    r.setPixelRatio(Math.min(devicePixelRatio||1,1.5));
    const scene=new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xffffff,0x777d85,2.1),...objects);
    const sun=new THREE.DirectionalLight(0xfff5e9,2.2);
    sun.position.set(5,12,7);scene.add(sun);
    let selected=null;
    const selectedMaterial=new THREE.MeshStandardMaterial({color:0x5088ca,roughness:.8,side:THREE.DoubleSide});
    return {
      resize:(w,h)=>r.setSize(w,h,false),
      draw(camera,target,id,background){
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
  if(!navigator.gpu)throw new Error('WebGPU is not exposed by this browser.');
  const {Renderer}=await import('@ifc-lite/renderer/core');
  const r=new Renderer(canvas,{rasterHdr:false});
  try{
    await r.init();
    r.setMaxPixelRatio(1.5);
    const result=r.loadGeometry(rendererMeshes(model.parts));
    if(!result.ok)throw new Error(`Mesh upload failed: ${result.reason}`);
    r.getCamera().setUp(0,1,0);
  }catch(error){r.destroy();throw error;}
  const c=r.getCamera();
  return {
    resize:(w,h)=>r.resize(w,h),
    draw(camera,target,id,background){
      c.setPosition(...camera.position.toArray()); c.setTarget(...target.toArray());
      c.setAspect(camera.isPerspectiveCamera?camera.aspect:(camera.right-camera.left)/(camera.top-camera.bottom));
      c.setProjectionMode(camera.isOrthographicCamera?'orthographic':'perspective');
      if(camera.isOrthographicCamera)c.setOrthoSize(camera.top/camera.zoom);
      else c.setFOV(THREE.MathUtils.degToRad(camera.fov));
      bg.setStyle(background); const color=bg.toArray();
      if(!r.renderWithResult({clearColor:[...color,1],...(id==null?{}:{selectedId:id})}))
        throw new Error('IFClite did not complete a WebGPU frame.');
      return r.getFrameStats()?.drawCalls;
    },
    dispose:()=>r.destroy(),
  };
}
