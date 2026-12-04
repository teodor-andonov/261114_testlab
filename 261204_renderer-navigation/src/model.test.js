import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readRhino3dm} from '@ifc-lite/rhino3dm';
import {Box3,Vector3} from 'three';
import {demo,prepare,rendererMeshes,rhinoScene} from './model.js';
import {eyeHeight,stepFirstPerson} from './navigation.js';

test('both renderers receive the same indexed geometry and stable identities',()=>{
  const scene=prepare(demo());
  assert.equal(scene.entities.size,30);
  assert.equal(scene.triangles,360);
  assert.ok(scene.blockers.length>0);
  const meshes=rendererMeshes(scene.parts);
  assert.ok(meshes.every((m,i)=>m.expressId===scene.parts[i].id&&m.positions===scene.parts[i].positions&&m.indices===scene.parts[i].indices));
  assert.equal(prepare(demo('stress')).triangles,24000);
});
test('Rhino reader preserves grouping and metadata through the neutral mesh adapter',async()=>{
  const raw=await readFile(new URL('../public/rhino-demo.3dm',import.meta.url));
  const r=await readRhino3dm(raw,{bakeInstances:true});
  const scene=prepare(rhinoScene(r,'demo'));
  assert.equal(scene.parts.length,20);
  assert.equal(scene.entities.size,18);
  assert.equal(scene.triangles,240);
  assert.equal(scene.omitted,0);
  assert.equal(scene.bounds.min.z,-6);
  assert.ok(scene.bounds.max.y>6);
  const windows=scene.parts.filter(x=>x.name==='Window-00');
  assert.equal(windows.length,2);
  assert.equal(windows[0].id,windows[1].id);
  const wall=[...scene.entities.values()].find(x=>x.name==='Wall-00-A');
  assert.deepEqual(wall.properties.find(p=>p.name==='Pset_WallCommon').properties,[['FireRating','REI60'],['IsExternal','true']]);
});
test('walk stays at eye height and stops at a wall that fly can cross',()=>{
  const wall=new Box3(new Vector3(-5,0,-1.2),new Vector3(5,3,-1));
  const options={yaw:0,pitch:0,forward:1,strafe:0,lift:0,dt:.05,speed:3.2,walking:true};
  let p=new Vector3(0,eyeHeight,0);
  for(let i=0;i<30;i++) p=stepFirstPerson(p,options,[wall]);
  assert.equal(p.y,eyeHeight);
  assert.ok(p.z>-.79&&p.z<-.5);
  for(let i=0;i<30;i++) p=stepFirstPerson(p,{...options,walking:false},[wall]);
  assert.ok(p.z < -1.2);
});
