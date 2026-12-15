export function createCad(rhino) {
  const owned = new Set();
  function body(native, lines, triangles = []) {
    if (!native?.isValid) {
      native?.delete();
      throw new Error('Could not construct valid Rhino geometry.');
    }
    owned.add(native);
    return Object.freeze({ native, lines, triangles });
  }
  function curve(points) {
    return body(new rhino.PolylineCurve(points), [points]);
  }
  function box(origin, size) {
    if (size.some(n => !Number.isFinite(n) || n <= 0)) throw new Error('Box dimensions must be positive.');
    const [x, y, z] = origin;
    const [w, d, h] = size;
    const base = [[x,y,z], [x+w,y,z], [x+w,y+d,z], [x,y+d,z]];
    const profile = new rhino.PolylineCurve([...base, base[0]]);
    let solid;
    try { solid = rhino.Extrusion.create(profile, h, true); }
    finally { profile.delete(); }
    const top = base.map(([a,b,c]) => [a,b,c+h]);
    const ring = [...base, ...top];
    const faces = [[3,2,1,0], [4,5,6,7], [0,1,5,4], [1,2,6,5], [2,3,7,6], [3,0,4,7]];
    const triangles = faces.flatMap(([a,b,c,d]) => [ring[a],ring[b],ring[c],ring[a],ring[c],ring[d]]);
    return body(solid, [[...base,base[0]], [...top,top[0]], ...base.map((p,i) => [p,top[i]])], triangles);
  }
  return {
    api: Object.freeze({ curve, box }),
    dispose() { for (const native of owned) native.delete(); owned.clear(); },
  };
}
