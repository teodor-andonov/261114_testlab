import {Vector3} from 'three';
const up=new Vector3(0,1,0);
export const eyeHeight=1.65;

export function firstPersonDirection(yaw,pitch){
  return new Vector3(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),-Math.cos(yaw)*Math.cos(pitch));
}
export function stepFirstPerson(pos,{yaw,pitch,forward,strafe,lift,dt,speed,walking},boxes){
  const ahead=firstPersonDirection(yaw,walking?0:pitch);
  const right=new Vector3().crossVectors(ahead,up).normalize();
  const move=ahead.multiplyScalar(forward).addScaledVector(right,strafe);
  if(!walking) move.y+=lift;
  if(move.lengthSq()>1) move.normalize();
  move.multiplyScalar(Math.min(.05,Math.max(0,dt))*speed);
  if(!walking) return pos.clone().add(move);
  const next=pos.clone();
  next.y=eyeHeight;
  const occupied=(x,z)=>boxes.some(({min,max})=>max.y>.15&&min.y<eyeHeight+.15&&
    x>min.x-.22&&x<max.x+.22&&z>min.z-.22&&z<max.z+.22);
  if(!occupied(next.x+move.x,next.z))next.x+=move.x;
  if(!occupied(next.x,next.z+move.z))next.z+=move.z;
  return next;
}
