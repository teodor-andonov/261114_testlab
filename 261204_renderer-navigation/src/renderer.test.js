import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3} from 'three';
import {backendOrder} from './engines.js';
import {boxPart} from './model.js';
import {createCollision,flyStep,firstPersonDirection,lookAngles,walkerFromEye,walkStep} from './navigation.js';

test('WebGPU prefers WebGPU then WebGL; the explicit WebGL switch only tries WebGL',()=>{
  assert.deepEqual(backendOrder('webgpu'),['webgpu','webgl']);
  assert.deepEqual(backendOrder('webgl'),['webgl']);
});
test('rightward look and rightward strafe agree at neutral heading',()=>{
  assert.ok(firstPersonDirection(lookAngles(0,0,20,0).yaw,0).x>0);
  assert.ok(firstPersonDirection(lookAngles(0,0,-20,0).yaw,0).x<0);
  const pos=new Vector3();
  assert.ok(flyStep(pos,{yaw:0,pitch:0,forward:0,strafe:1,lift:0,dt:.02,speed:2}).x>0);
  assert.ok(flyStep(pos,{yaw:0,pitch:0,forward:0,strafe:-1,lift:0,dt:.02,speed:2}).x<0);
});
test('switching to Walk keeps the eye position, then falls onto the surface directly below',()=>{
  const eye=new Vector3(3,7,2);
  const parts=[boxPart(1,'Platform','Layer',[3,1.9,2],[4,.2,4],[1,1,1,1])];
  const w=walkerFromEye(eye,createCollision(parts),0);
  assert.deepEqual(w.feet.clone().add(new Vector3(0,w.eye,0)).toArray(),eye.toArray());
  const args={yaw:0,forward:0,strafe:0,dt:1/60,speed:3.2,crouch:false,jump:false};
  let pos=walkStep(w,args);
  assert.ok(pos.y<7&&pos.y>6.99);
  for(let i=0;i<140;i++)pos=walkStep(w,args);
  assert.ok(Math.abs(pos.y-3.65)<.01);
  assert.equal(pos.x,3);assert.equal(pos.z,2);assert.ok(w.grounded);
});
