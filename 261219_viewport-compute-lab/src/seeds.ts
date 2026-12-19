export const lineSource = `// Two lines can share the same point without sharing their construction.
const A = point(-3, 0.35, 2);
const B = point(-0.5, 2, 2);
const C = point(-1, 1.3, 3.6);
const D = point(1, 0.55, 2.3);
const east = vector(1, 0.5, -0.35);

const span = line(A, /* shared end */ B);
const brace = line(C, B);
const ray = vectorLine(D, east, 3.4);

// These finite planes own the intersection, not the other way round.
const wallOrigin = point(0, 2, -1.4);
const floorOrigin = point(0.4, 1.25, -1.4);
const wall = plane(wallOrigin, "XY", 5.6, 3.5);
const datum = plane(floorOrigin, "XZ", 4.2, 2.6);
const seam = intersection(wall, datum);
`;
