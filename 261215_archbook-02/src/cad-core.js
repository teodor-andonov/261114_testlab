const nativeBodies = new WeakMap();
export const nativeGeometry = body => nativeBodies.get(body);

export function createCad(rhino) {
  const owned = new Set();
  function body(native, lines, triangles = []) {
    if (!native?.isValid) {
      native?.delete();
      throw new Error('Could not construct valid Rhino geometry.');
    }
    const immutablePoints = points => Object.freeze(points.map(p => Object.freeze([...p])));
    const pointAt = native instanceof rhino.Curve ? u => {
      const [start, end] = native.domain;
      return native.pointAt(start + (end - start) * u);
    } : undefined;
    const item = Object.freeze({
      lines: Object.freeze(lines.map(immutablePoints)), triangles: immutablePoints(triangles), pointAt,
    });
    nativeBodies.set(item, native);
    owned.add(item);
    return item;
  }
  function curve(points) {
    return body(new rhino.PolylineCurve(points), [points]);
  }
  function sampledCurve(native) {
    if (!native) throw new Error('Could not construct a Rhino curve.');
    const [start, end] = native.domain;
    return body(native, [Array.from({ length: 65 }, (_, i) => native.pointAt(start + (end - start) * i / 64))]);
  }
  function spline(points, degree = 3) {
    return sampledCurve(rhino.NurbsCurve.create(false, degree, points));
  }
  function readCurves(bytes) {
    if (!(bytes instanceof Uint8Array)) throw new Error('Select a binary Rhino reference.');
    const doc = rhino.File3dm.fromByteArray(bytes);
    if (!doc) throw new Error('Could not open Rhino reference.');
    const objects = doc.objects();
    try {
      const curves = [];
      for (let i = 0; i < objects.count; i++) {
        const entry = objects.get(i);
        const geometry = entry.geometry();
        try {
          if (geometry instanceof rhino.Curve) curves.push(sampledCurve(geometry.duplicate()));
        } finally { geometry.delete(); entry.delete(); }
      }
      if (!curves.length) throw new Error('Rhino reference contains no curves.');
      return curves;
    } finally {
      // The table shadows Embind's delete() with deletion by Rhino object ID.
      Object.getPrototypeOf(rhino.File3dmObjectTable.prototype).delete.call(objects);
      doc.delete();
    }
  }
  function ruled(lower, upper) {
    const surface = rhino.NurbsSurface.createRuledSurface(nativeGeometry(lower), nativeGeometry(upper));
    if (!surface) throw new Error('Ruled surface requires compatible curves.');
    try {
      const count = 40;
      const [u0, u1] = surface.domain(0);
      const [v0, v1] = surface.domain(1);
      const edge = v => Array.from({ length: count + 1 }, (_, i) => surface.pointAt(u0 + (u1 - u0) * i / count, v));
      const a = edge(v0);
      const b = edge(v1);
      const triangles = a.slice(1).flatMap((point, i) => [a[i], point, b[i+1], a[i], b[i+1], b[i]]);
      return body(rhino.Brep.createFromSurface(surface), [a, b, [a[0], b[0]], [a.at(-1), b.at(-1)]], triangles);
    } finally { surface.delete(); }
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
    api: Object.freeze({ curve, box, spline, readCurves, ruled }),
    prune(values) {
      const keep = new WeakSet();
      function visit(data) {
        if (!data || typeof data !== 'object' || keep.has(data) || ArrayBuffer.isView(data)) return;
        keep.add(data);
        if (nativeBodies.has(data)) return;
        for (const child of data instanceof Map ? data.values() : Object.values(data)) visit(child);
      }
      visit(values);
      for (const item of owned) {
        if (keep.has(item)) continue;
        nativeBodies.get(item).delete();
        nativeBodies.delete(item);
        owned.delete(item);
      }
    },
  };
}
