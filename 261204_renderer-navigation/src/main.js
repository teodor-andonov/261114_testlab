import * as T from 'three';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {demo,prepare,rhinoScene} from './model.js';
import {geometry,makeEngine} from './engines.js';
import {eyeHeight,firstPersonDirection,stepFirstPerson} from './navigation.js';
import themeCss from '../testlab-theme.css?inline';
import './style.css';
const themeStyle=document.createElement('style'); themeStyle.textContent=themeCss; document.head.append(themeStyle);

const $=id=>document.getElementById(id);
const viewport=$('viewport'), surface=$('renderSurface'), notice=$('notice');
const perspective=new T.PerspectiveCamera(48,1,.01,1e5);
const ortho=new T.OrthographicCamera(-10,10,10,-10,.01,1e5);
const orbit=new OrbitControls(perspective,viewport);
orbit.enableDamping=true; orbit.dampingFactor=.14; orbit.zoomToCursor=true;
orbit.minDistance=.06; orbit.maxDistance=1e5; orbit.maxPolarAngle=Math.PI-.02;
let camera=perspective, target=orbit.target;
let model, objects=[], engine, engineAttempt=0, loadAttempt=0, selected=null, yaw=0,pitch=0;
let installMs=0, last=performance.now(), metricsAt=last, intervals=[], cpu=[], draws=null, background='#e8e8e6';
const keys=new Set(), ray=new T.Raycaster(), ndc=new T.Vector2();
const canvas=()=>surface.querySelector('canvas');
const mode=()=>$('navigation').value;
let pointer=null;

function theme(){background=getComputedStyle(document.documentElement).getPropertyValue('--view').trim()||'#e8e8e6';}
window.addEventListener('testlab:themechange',theme);
matchMedia('(prefers-color-scheme: dark)').addEventListener('change',theme);theme();

function size(){
  const w=Math.max(1,viewport.clientWidth),h=Math.max(1,viewport.clientHeight);
  perspective.aspect=w/h; perspective.updateProjectionMatrix();
  const half=ortho.top;
  ortho.left=-half*w/h;ortho.right=half*w/h;ortho.updateProjectionMatrix();
  engine?.resize(w,h);
}
new ResizeObserver(size).observe(viewport);

function setProjection(kind){
  const previous=camera;
  camera=kind==='orthographic'&&mode()==='orbit'?ortho:perspective;
  if(previous!==camera){
    camera.position.copy(previous.position);
    if(camera===ortho){
      const half=Math.max(.01,previous.position.distanceTo(target)*Math.tan(T.MathUtils.degToRad(perspective.fov/2)));
      ortho.top=half;ortho.bottom=-half;ortho.zoom=1;
    }else{
      const distance=ortho.top/ortho.zoom/Math.tan(T.MathUtils.degToRad(perspective.fov/2));
      perspective.position.copy(target).addScaledVector(previous.position.clone().sub(target).normalize(),distance);
    }
    orbit.object=camera;camera.lookAt(target);size();
  }
}

function fit(bounds=model.bounds){
  const center=bounds.getCenter(new T.Vector3()), span=bounds.getSize(new T.Vector3());
  const radius=Math.max(.04,span.length()/2);
  const vertical=T.MathUtils.degToRad(perspective.fov/2), horizontal=Math.atan(Math.tan(vertical)*perspective.aspect);
  const distance=1.16*radius/Math.sin(Math.min(vertical,horizontal));
  target.copy(center);
  camera.position.copy(center).addScaledVector(new T.Vector3(1,.65,1.15).normalize(),distance);
  perspective.near=Math.max(.001,radius/10000); perspective.far=Math.max(1e3,distance*30);
  const half=1.14*radius/Math.min(1,perspective.aspect);
  ortho.top=half;ortho.bottom=-half;ortho.zoom=1;
  ortho.near=perspective.near;ortho.far=perspective.far;size();
  camera.lookAt(target);orbit.update();
}

function updateHints(){
  const m=mode();
  $('preset').disabled=m!=='orbit';$('projection').disabled=m!=='orbit';
  $('reticle').hidden=m==='orbit';$('motion').hidden=m==='orbit';
  for(const b of $('motion').querySelectorAll('button')) b.hidden=m==='walk'&&['KeyQ','KeyE'].includes(b.dataset.key);
  $('hints').textContent=m==='orbit'
    ? ($('preset').value==='cad'?'Drag to orbit · right-drag to pan · scroll/pinch to zoom · double-click an object to set its pivot.':'Drag to orbit · right-drag to pan · scroll/pinch to zoom around the centre.')
    : m==='walk'?'Drag to look · WASD / arrows to walk · Shift to move faster. Pavilion uses simple walls and columns as colliders.'
    :'Drag to look · WASD / arrows to move · Q/E down/up · Shift to move faster.';
}

function navigation(next){
  const old=orbit.enabled;
  if(next==='walk'&&!model?.walk){next='fly';notice.textContent='Walk collision is only available in the pavilion. Using Fly.';}
  $('navigation').value=next;
  orbit.enabled=next==='orbit';
  setProjection($('projection').value);
  if(next==='walk'){
    camera.position.set(-2,eyeHeight,6.8);yaw=0;pitch=0;
  }else if(next==='fly'){
    const d=target.clone().sub(camera.position).normalize();
    yaw=Math.atan2(d.x,-d.z);
    pitch=Math.max(-1.52,Math.min(1.52,Math.asin(d.y)));
  }else if(!old){
    target.copy(camera.position).addScaledVector(firstPersonDirection(yaw,pitch),6);
    camera.lookAt(target);orbit.update();
  }
  keys.clear();pointer=null;updateHints();
}

function hit(event){
  if(!engine)return;
  const r=viewport.getBoundingClientRect();
  ndc.set(2*(event.clientX-r.left)/r.width-1,1-2*(event.clientY-r.top)/r.height);
  camera.updateMatrixWorld(true);ray.setFromCamera(ndc,camera);
  return ray.intersectObjects(objects,false)[0];
}
function pick(event){
  const item=hit(event);select(item?.object.userData.id??null);
  return item;
}
viewport.addEventListener('contextmenu',e=>e.preventDefault());
viewport.addEventListener('pointerdown',e=>{
  if(e.target.closest('button')||(e.button!==0&&mode()!=='orbit'))return;
  if(pointer){pointer.multi=true;return;}
  pointer={id:e.pointerId,x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY,button:e.button,moved:false};
  if(mode()!=='orbit')viewport.setPointerCapture(e.pointerId);
});
viewport.addEventListener('pointermove',e=>{
  if(pointer?.id!==e.pointerId)return;
  if(Math.hypot(e.clientX-pointer.sx,e.clientY-pointer.sy)>5)pointer.moved=true;
  if(mode()!=='orbit'){
    yaw-=(e.clientX-pointer.x)*.0038;
    pitch=T.MathUtils.clamp(pitch-(e.clientY-pointer.y)*.0038,-1.52,1.52);
    pointer.x=e.clientX;pointer.y=e.clientY;
  }
});
viewport.addEventListener('pointerup',e=>{
  if(pointer?.id!==e.pointerId)return;
  if(!pointer.moved&&!pointer.multi&&pointer.button===0)pick(e);
  pointer=null;
});
viewport.addEventListener('pointercancel',()=>pointer=null);
viewport.addEventListener('dblclick',e=>{
  if(mode()!=='orbit'||$('preset').value!=='cad')return;
  const item=pick(e);
  if(item){target.copy(item.point);camera.lookAt(target);orbit.update();}
});

const groupRows=new Map();
function renderTree(){
  const root=$('tree');root.replaceChildren();groupRows.clear();
  for(const e of model.entities.values()){
    let entry=groupRows.get(e.group);
    if(!entry){
      const details=document.createElement('details'), summary=document.createElement('summary');
      summary.textContent=e.group.replaceAll('::',' › ');
      details.open=model.entities.size<100&&groupRows.size<4;
      details.append(summary);root.append(details);entry={details,summary,entities:[],built:false};
      groupRows.set(e.group,entry);
      details.addEventListener('toggle',()=>details.open&&buildRows(entry));
    }
    entry.entities.push(e);
  }
  for(const entry of groupRows.values()){
    entry.summary.textContent+=` (${entry.entities.length})`;
    if(entry.details.open)buildRows(entry);
  }
}
function buildRows(entry){
  if(entry.built)return;entry.built=true;
  const chunk=document.createDocumentFragment();
  for(const e of entry.entities){
    const b=document.createElement('button');b.type='button';b.className='row';b.dataset.id=e.id;
    b.textContent=e.name;b.setAttribute('aria-pressed',String(e.id===selected));
    b.onclick=()=>select(e.id); b.ondblclick=()=>frameSelection();chunk.append(b);
  }
  entry.details.append(chunk);
}
function select(id){
  selected=id;
  for(const b of $('tree').querySelectorAll('button[data-id]'))b.setAttribute('aria-pressed',String(Number(b.dataset.id)===id));
  const inspector=$('inspector');inspector.replaceChildren();
  const e=model?.entities.get(id);
  if(!e){inspector.textContent='Select an object.';return;}
  const title=document.createElement('strong');title.textContent=e.name;inspector.append(title);
  const list=(pairs,parent)=>{
    const dl=document.createElement('dl');
    for(const [key,val] of pairs){
      const a=document.createElement('dt'),b=document.createElement('dd');a.textContent=key;b.textContent=val;dl.append(a,b);
    }
    parent.append(dl);
  };
  list([['ID',e.id],['Class',e.type??'Mesh'],['Layer',e.group]],inspector);
  for(const p of e.properties??[]){
    const d=document.createElement('details'),s=document.createElement('summary');s.textContent=p.name;
    d.open=p.name.startsWith('Pset_')||p.name==='Archbook';d.append(s);list(p.properties,d);inspector.append(d);
  }
}

function frameSelection(){
  if(mode()!=='orbit')navigation('orbit');
  fit(model.entities.get(selected)?.bounds??model.bounds);
}
function switchEngine(requested){
  const run=++engineAttempt;
  engine?.dispose();engine=null;
  surface.replaceChildren(document.createElement('canvas'));
  const stage=canvas(), referenceModel=model, referenceObjects=objects;
  notice.textContent=requested==='ifc'?'Starting IFClite WebGPU…':'Starting Three.js WebGL…';
  const start=performance.now();
  async function startEngine(){
    try{
      const built=await makeEngine(requested,stage,referenceObjects,referenceModel);
      if(run!==engineAttempt){built.dispose();return;}
      engine=built;installMs=performance.now()-start;intervals=[];cpu=[];draws=null;size();
      notice.textContent=referenceModel.omitted?`${referenceModel.omitted} unsupported or hidden items omitted.`:'';
    }catch(e){
      if(run!==engineAttempt)return;
      const reason=e instanceof Error?e.message:String(e);
      if(requested==='ifc'){
        $('engine').value='three';
        const after=await switchEngine('three');
        if(after&&run+1===engineAttempt)
          notice.textContent=`IFClite could not start (${reason}). Showing Three.js WebGL instead.`;
      }else notice.textContent=`Three.js WebGL could not start (${reason}). The project and inspector still work.`;
    }
    return run===engineAttempt&&!!engine;
  }
  return startEngine();
}

function setModel(next){
  model=prepare(next);
  engine?.dispose();engine=null;
  for(const m of objects){m.geometry.dispose();m.userData.base.dispose();}
  objects=model.parts.map(p=>{
    const base=new T.MeshStandardMaterial({
      color:new T.Color().setRGB(...p.color.slice(0,3),T.SRGBColorSpace),
      roughness:.86,side:T.DoubleSide,opacity:p.color[3],transparent:p.color[3]<1,
    });
    const m=new T.Mesh(geometry(p),base);
    m.userData={id:p.id,base};m.updateMatrixWorld();return m;
  });
  $('navigation').querySelector('[value=walk]').disabled=!model.walk;
  navigation('orbit');fit();renderTree();select(null);
  return switchEngine($('engine').value);
}

let activeScene='pavilion';
async function loadScene(kind,file){
  const run=++loadAttempt;
  if(kind==='pavilion'||kind==='stress'){
    activeScene=kind;await setModel(demo(kind));return;
  }
  try{
    notice.textContent='Reading Rhino meshes locally…';
    const {readRhino3dm}=await import('@ifc-lite/rhino3dm');
    const bytes=file?await file.arrayBuffer():await fetch(new URL('rhino-demo.3dm',new URL(import.meta.env.BASE_URL,location.href))).then(r=>{
      if(!r.ok)throw new Error('Could not fetch the bundled demo.');
      return r.arrayBuffer();
    });
    const result=await readRhino3dm(new Uint8Array(bytes),{bakeInstances:true,maxTriangles:3_000_000});
    if(run!==loadAttempt)return;
    await setModel(rhinoScene(result,file?.name??'Rhino mapping demo'));
    if(run===loadAttempt)activeScene=kind;
  }catch(e){if(run===loadAttempt){notice.textContent=e.message;$('scene').value=activeScene;}}
}
$('engine').onchange=()=>switchEngine($('engine').value);
$('scene').onchange=()=>loadScene($('scene').value);
$('navigation').onchange=()=>{navigation($('navigation').value);viewport.focus();};
$('preset').onchange=()=>{orbit.zoomToCursor=$('preset').value==='cad';updateHints();};
$('projection').onchange=()=>setProjection($('projection').value);
$('file').onchange=()=>{
  const file=$('file').files[0];
  if(file){
    let option=$('scene').querySelector('[value=local]');
    if(!option){option=new Option('Local Rhino file','local');option.disabled=true;$('scene').append(option);}
    option.textContent=file.name;$('scene').value='local';loadScene('local',file);
  }
  $('file').value='';
};

const palette=$('palette'), search=$('search');
const actions={
  'Open local Rhino .3dm':()=>$('file').click(),
  'Fit model':()=>{if(mode()!=='orbit')navigation('orbit');fit();},
  'Frame selection':frameSelection,
  'Reset orbit':()=>{navigation('orbit');fit();},
  'Walk pavilion':()=>navigation('walk'),
  'Fly':()=>navigation('fly'),
};
function showActions(){
  const dest=$('actions');dest.replaceChildren();
  for(const [name,fn] of Object.entries(actions)){
    if(!name.toLowerCase().includes(search.value.trim().toLowerCase()))continue;
    if(name==='Walk pavilion'&&!model.walk)continue;
    const b=document.createElement('button');b.textContent=name;b.onclick=()=>{palette.close();fn();};dest.append(b);
  }
}
$('commands').onclick=()=>{search.value='';showActions();palette.showModal();search.focus();};search.oninput=showActions;
search.onkeydown=e=>{if(e.key==='Enter')$('actions').querySelector('button')?.click();};
const movement=['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight'];
window.addEventListener('keydown',e=>{
  if(e.target.closest('input,select,button,textarea')||palette.open)return;
  if(e.code==='KeyK'&&(e.metaKey||e.ctrlKey||!e.altKey)){e.preventDefault();$('commands').click();return;}
  if(mode()!=='orbit'&&movement.includes(e.code)){e.preventDefault();keys.add(e.code);}
  if(e.code==='KeyF')frameSelection();
});
window.addEventListener('keyup',e=>keys.delete(e.code));
window.addEventListener('blur',()=>keys.clear());
for(const b of $('motion').querySelectorAll('button')){
  b.addEventListener('pointerdown',e=>{e.stopPropagation();b.setPointerCapture(e.pointerId);keys.add(b.dataset.key);});
  for(const ev of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(ev,e=>{e.stopPropagation();keys.delete(b.dataset.key);});
}
const held=(...options)=>+options.some(k=>keys.has(k));
function tick(now){
  requestAnimationFrame(tick);
  const dt=(now-last)/1000;last=now;
  if(mode()==='orbit')orbit.update();
  else if(model){
    const walking=mode()==='walk';
    const pos=stepFirstPerson(camera.position,{yaw,pitch,walking,dt,
      forward:held('KeyW','ArrowUp')-held('KeyS','ArrowDown'),
      strafe:held('KeyD','ArrowRight')-held('KeyA','ArrowLeft'),
      lift:held('KeyE')-held('KeyQ'),speed:(walking?3.2:5)*(held('ShiftLeft','ShiftRight')?2.4:1)},model.blockers);
    camera.position.copy(pos);target.copy(pos).add(firstPersonDirection(yaw,pitch));camera.lookAt(target);
  }
  if(engine){
    const start=performance.now();
    try{
      draws=engine.draw(camera,target,selected,background);
      if(dt<.25){intervals.push(dt*1000);cpu.push(performance.now()-start);}
    }catch(e){
      engine.dispose();engine=null;
      if($('engine').value==='ifc'){
        $('engine').value='three';switchEngine('three').then(ok=>{
          if(ok)notice.textContent=`IFClite rendering stopped (${e.message}). Showing Three.js WebGL instead.`;
        });
      }else notice.textContent=e.message;
    }
  }
  if(model&&now-metricsAt>500){
    const mean=a=>a.length?a.reduce((x,y)=>x+y,0)/a.length:NaN;
    const f=mean(intervals),c=mean(cpu);
    $('metrics').textContent=`${model.entities.size.toLocaleString()} elements · ${model.triangles.toLocaleString()} triangles\n`
      +(engine?`${Math.round(1000/f)||'–'} fps · ${Number.isFinite(c)?c.toFixed(2):'–'} ms CPU/frame\n${draws??'–'} draw calls · ${Math.round(installMs)} ms startup`:'Renderer inactive');
    intervals=[];cpu=[];metricsAt=now;
  }
}
loadScene('pavilion');requestAnimationFrame(tick);
if(import.meta.env.PROD&&'serviceWorker' in navigator)
  navigator.serviceWorker.register(new URL('offline.js',new URL(import.meta.env.BASE_URL,location.href))).catch(()=>{});
