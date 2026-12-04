// Recognize a true vertical rectangular solid from six exact planar faces.
// No bounding-box approximation: all six boundary faces must match the cuboid.
const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0),sub=(a,b)=>a.map((v,i)=>v-b[i]),norm=a=>Math.hypot(...a),dist=(a,b)=>norm(sub(a,b));
export function rectangularWall(record,tol=1e-8){const faces=record.planarFaces;if(!record.nativeSolid||faces?.length!==6||faces.some(f=>f.length!==4))return null;const pts=faces.flat(),min=Math.min(...pts.map(p=>p[2])),max=Math.max(...pts.map(p=>p[2])),h=max-min;if(h<=tol)return null;
 const bottom=faces.find(f=>f.every(p=>Math.abs(p[2]-min)<=tol));if(!bottom)return null;const p=bottom[0],a=sub(bottom[1],p),b=sub(bottom[3],p),la=norm(a),lb=norm(b);if(la<=tol||lb<=tol||Math.abs(dot(a,b))>tol*Math.max(la,lb))return null;
 const expected=Array.from({length:8},(_,i)=>p.map((v,k)=>v+(i&1?a[k]:0)+(i&2?b[k]:0)+(i&4&&k===2?h:0)));
 const actualFaces=faces.map(f=>f.map(p=>expected.findIndex(q=>dist(p,q)<=tol)).sort((a,b)=>a-b).join(",")),wanted=["0,1,2,3","4,5,6,7","0,1,4,5","2,3,6,7","0,2,4,6","1,3,5,7"];if(new Set(actualFaces).size!==6||wanted.some(f=>!actualFaces.includes(f)))return null;
 const u=(la>=lb?a:b).map(v=>v/Math.max(la,lb)),length=Math.max(la,lb),width=Math.min(la,lb),center=p.map((v,i)=>v+(a[i]+b[i])/2),origin=center.map((v,i)=>v-u[i]*length/2);return {origin,u,length,width,height:h};}
