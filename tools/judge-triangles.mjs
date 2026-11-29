// Exact signs for IEEE-754 coordinates: scale every coordinate to a common dyadic integer.
function integers(points) {
  const view = new DataView(new ArrayBuffer(8));
  const parts = points.flat().map(x => {
    if (!Number.isFinite(x)) throw Error('nonfinite coordinate');
    view.setFloat64(0, x);
    const bits = view.getBigUint64(0), exponent = Number((bits >> 52n) & 2047n);
    const mantissa = (bits & ((1n << 52n) - 1n)) | (exponent ? 1n << 52n : 0n);
    return [(bits >> 63n ? -mantissa : mantissa), exponent ? exponent - 1075 : -1074];
  });
  const min = Math.min(...parts.filter(([n]) => n !== 0n).map(([, e]) => e), 0);
  const values = parts.map(([n, e]) => n << BigInt(e - min));
  return points.map((_, i) => values.slice(i * 3, i * 3 + 3));
}
const sub = (a, b) => a.map((v, i) => v - b[i]);
const cross = (a, b) => [a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0]];
const dot = (a, b) => a.reduce((s, v, i) => s + v*b[i], 0n);
const sign = n => n < 0n ? -1 : n > 0n ? 1 : 0;
// Ratios of possibly huge determinants, without converting either one to Infinity.
function ratio(a, b) {
  const bits = n => (n < 0n ? -n : n).toString(2).length;
  const shift = Math.max(0, bits(a) - 900, bits(b) - 900);
  return Number(a >> BigInt(shift)) / Number(b >> BigInt(shift));
}
const distance = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// Returns the longest crossing segment in mm; edge/point contact is zero.
// Plane and projected separating-axis predicates use exact integer arithmetic.
export function triangleCrossingLength(a, b) {
  if (![a, b].every(t => Array.isArray(t) && t.length === 3 && t.every(p => Array.isArray(p) && p.length === 3))) throw Error('invalid triangles');
  // Canonical order makes interpolation and clipping independent of input ordering.
  const compare = (p, q) => { for (let i = 0; i < p.length; i++) { if (p[i] < q[i]) return -1; if (p[i] > q[i]) return 1; } return 0; };
  a = [...a].sort(compare); b = [...b].sort(compare);
  if (compare(a.flat(), b.flat()) > 0) [a, b] = [b, a];
  const ints = integers([...a, ...b]), A = ints.slice(0, 3), B = ints.slice(3);
  const normal = t => cross(sub(t[1], t[0]), sub(t[2], t[0]));
  const na = normal(A), nb = normal(B);
  if (!na.some(x => x !== 0n) || !nb.some(x => x !== 0n)) throw Error('degenerate triangle');
  const da = A.map(p => dot(nb, sub(p, B[0]))), db = B.map(p => dot(na, sub(p, A[0])));
  if (da.every(x => x === 0n) && db.every(x => x === 0n)) {
    const abs = x => x < 0n ? -x : x;
    const axis = na.reduce((best, x, i) => abs(x) > abs(na[best]) ? i : best, 0), dims = [0, 1, 2].filter(i => i !== axis);
    const orient = (p, q, r) => (q[dims[0]]-p[dims[0]])*(r[dims[1]]-p[dims[1]])-(q[dims[1]]-p[dims[1]])*(r[dims[0]]-p[dims[0]]);
    // Strict overlap on every edge axis distinguishes an area from an edge touch.
    for (const [t, u] of [[A, B], [B, A]]) for (let i = 0; i < 3; i++) {
      const s = sign(orient(t[i], t[(i+1)%3], t[(i+2)%3]));
      if (!u.some(p => sign(orient(t[i], t[(i+1)%3], p)) === s)) return 0;
    }
    // Coplanar overlap exists. Clip in double precision; ambiguous numerical results fail closed.
    let polygon = a.map(p => [...p]);
    const orientFloat = (p, q, r) => (q[dims[0]]-p[dims[0]])*(r[dims[1]]-p[dims[1]])-(q[dims[1]]-p[dims[1]])*(r[dims[0]]-p[dims[0]]);
    const winding = sign(orient(B[0], B[1], B[2]));
    for (let i = 0; i < 3; i++) {
      const p = b[i], q = b[(i+1)%3], next = [];
      for (let j = 0; j < polygon.length; j++) {
        const x = polygon[j], y = polygon[(j+1)%polygon.length], dx = orientFloat(p,q,x)*winding, dy = orientFloat(p,q,y)*winding;
        if (dx >= 0) next.push(x);
        if ((dx < 0 && dy > 0) || (dx > 0 && dy < 0)) next.push(mix(x, y, dx/(dx-dy)));
      }
      polygon = next;
    }
    if (polygon.length < 3) throw Error('uncertain coplanar overlap');
    return Math.max(...polygon.flatMap(p => polygon.map(q => distance(p,q))));
  }
  const separated = d => d.every(x => x > 0n) || d.every(x => x < 0n);
  if (separated(da) || separated(db)) return 0;
  // A shared edge is ordinary mesh adjacency; an edge through a facet is a crossing.
  if (da.filter(x => x === 0n).length === 2 && db.filter(x => x === 0n).length === 2) return 0;
  const section = (t, d) => {
    const points = [];
    for (let i = 0; i < 3; i++) {
      const j = (i+1)%3;
      if (d[i] === 0n) points.push(t[i]);
      if (sign(d[i])*sign(d[j]) < 0) points.push(mix(t[i], t[j], ratio(d[i], d[i]-d[j])));
    }
    if (points.length === 1) return [points[0], points[0]];
    if (points.length !== 2) throw Error('uncertain triangle section');
    return points;
  };
  const sections = [section(a, da), section(b, db)].sort((x, y) => distance(...x) - distance(...y));
  const [s, t] = sections, dir = s[1].map((v,i) => v-s[0][i]);
  const axis = dir.reduce((best, v, i) => Math.abs(v) > Math.abs(dir[best]) ? i : best, 0);
  if (!dir[axis]) return 0;
  const u = s.map(p => p[axis]).sort((x,y) => x-y), v = t.map(p => p[axis]).sort((x,y) => x-y);
  const overlap = Math.min(u[1], v[1]) - Math.max(u[0], v[0]);
  return overlap > 0 ? overlap * (distance(...s) / Math.abs(dir[axis])) : 0;
}
