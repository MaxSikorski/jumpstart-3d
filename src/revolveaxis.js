// Revolve: where the axis is. Shared by the Revolve tool (its preview and size read-out) and the
// document (what the engine builds), so what you see is what is made.
//
// The axis always lies in the sketch's plane (a revolve round an axis off the plane would make a
// lopsided, wrongly sized shape). It can be:
//   a sketch line (its id)                  the line itself
//   "E" with axisEdge { a, b } (world)      a straight edge of a body, laid onto the sketch plane
//   "X" / "Y" / "Z"                         that direction of the world (when it lies in the plane)
//   "H" / "V"                               the sketch's own across / up direction
//   "A" with axisAngle (degrees)            any direction in the plane, turned from the sketch's across
// A direction alone needs a place to go through (axisAt):
//   "origin"  the world origin's spot on the plane (the default, as before)
//   "side1"   touching the profile on one side (the shape's size is exactly twice the profile's width)
//   "side2"   touching it on the other side
//   "world"   (jumpstart-3d) X/Y/Z through the world origin itself, also when that is off the plane: designs saved before the original's 3.0.8.63
// and axisGap moves it that far away from the profile (a ring with a hole of twice the gap).

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const WORLD = { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] };

export function planeFrame(plane) {
  const n = norm(plane.n), x = norm(plane.x), y = cross(n, x);
  const o = plane.o;
  return { o, x, y, n, toWorld: (u, v) => [o[0] + u * x[0] + v * y[0], o[1] + u * x[1] + v * y[1], o[2] + u * x[2] + v * y[2]], toLocal: (p) => { const d = [p[0] - o[0], p[1] - o[1], p[2] - o[2]]; return [dot(d, x), dot(d, y)]; } };
}

// the profile's points (sketch coordinates), arcs and curves sampled, for its extent
export function regionPoints(regions, stretch) {
  const st = stretch || [1, 1], P = [];
  const add = (q) => { if (q) P.push([q[0] * st[0], q[1] * st[1]]); };
  const seg = (s) => {
    if (!s) return;
    if (s.t === "circle" && s.c) { for (let i = 0; i < 48; i++) { const a = (2 * Math.PI * i) / 48; add([s.c[0] + s.r * Math.cos(a), s.c[1] + s.r * Math.sin(a)]); } return; }
    if (s.t === "arc" && s.a && s.b && s.m) {
      // the circle through a, m, b; sampled from a through m to b
      const [ax, ay] = s.a, [mx, my] = s.m, [bx, by] = s.b;
      const d = 2 * (ax * (my - by) + mx * (by - ay) + bx * (ay - my));
      if (Math.abs(d) < 1e-12) { add(s.a); add(s.b); return; }
      const ux = ((ax * ax + ay * ay) * (my - by) + (mx * mx + my * my) * (by - ay) + (bx * bx + by * by) * (ay - my)) / d;
      const uy = ((ax * ax + ay * ay) * (bx - mx) + (mx * mx + my * my) * (ax - bx) + (bx * bx + by * by) * (mx - ax)) / d;
      const r = Math.hypot(ax - ux, ay - uy);
      const t0 = Math.atan2(ay - uy, ax - ux), tm = Math.atan2(my - uy, mx - ux), t1 = Math.atan2(by - uy, bx - ux);
      const ccw = (t, a, b) => { const tw = (v) => ((v % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI); return tw(t - a) <= tw(b - a); };
      const goesCcw = ccw(tm, t0, t1);
      let sweep = goesCcw ? (((t1 - t0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) : -((((t0 - t1) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI));
      for (let i = 0; i <= 32; i++) { const t = t0 + (sweep * i) / 32; add([ux + r * Math.cos(t), uy + r * Math.sin(t)]); }
      return;
    }
    if (s.t === "bez" && s.spans) { for (const b of s.spans) for (let i = 0; i <= 8; i++) { const t = i / 8, u = 1 - t; add([u * u * u * b[0][0] + 3 * u * u * t * b[1][0] + 3 * u * t * t * b[2][0] + t * t * t * b[3][0], u * u * u * b[0][1] + 3 * u * u * t * b[1][1] + 3 * u * t * t * b[2][1] + t * t * t * b[3][1]]); } return; }
    if (s.t === "bsp" && s.pts) { for (const q of s.pts) add(q); return; }
    add(s.a); add(s.b); add(s.m); add(s.c);
  };
  for (const r of regions || []) { for (const s of r.outer || []) seg(s); for (const h of r.holes || []) for (const s of h || []) seg(s); if (r.poly) for (const q of r.poly) add(q); }
  return P;
}

// the directions this plane offers (world axes only when they lie in it)
export function axisChoices(plane) {
  const f = planeFrame(plane);
  return Object.keys(WORLD).filter((k) => Math.abs(dot(f.n, WORLD[k])) < 1e-6);
}

// jumpstart-3d: where a saved revolve's axis goes. A world X/Y/Z saved without axisAt (older designs, the page API) goes through the world origin, as it
// always did; that only differs from "origin" when the sketch lies off the origin, so elsewhere the answer is plain "origin".
export function savedAxisAt(node, plane) {
  if (node.axisAt) return node.axisAt;
  if (!WORLD[node.axis] || node.axisGap > 0 || !plane) return "origin";
  return Math.abs(dot(plane.o, norm(plane.n))) > 1e-6 ? "world" : "origin";
}

// spec: { axis, axisAt, axisGap, axisAngle, axisEdge, axisLine: { a, b } (sketch coords) }
// pts: the profile's points (sketch coordinates). Returns { o, d } in world coordinates, or null.
export function revolveAxis(plane, spec, pts) {
  if (WORLD[spec.axis] && spec.axisAt === "world" && !(+spec.axisGap > 0)) return { o: [0, 0, 0], d: WORLD[spec.axis].slice() }; // jumpstart-3d: older designs
  const f = planeFrame(plane);
  let p0 = null, dl = null; // a point (sketch coords) and a direction (sketch coords)
  const ax = spec.axis;
  if (spec.axisLine && spec.axisLine.a && spec.axisLine.b) {
    p0 = spec.axisLine.a.slice(); dl = [spec.axisLine.b[0] - spec.axisLine.a[0], spec.axisLine.b[1] - spec.axisLine.a[1]];
  } else if (ax === "E" && spec.axisEdge) {
    // a body's edge, laid onto the plane
    const a = f.toLocal(spec.axisEdge.a), b = f.toLocal(spec.axisEdge.b);
    p0 = a; dl = [b[0] - a[0], b[1] - a[1]];
  } else {
    let d3 = null;
    if (WORLD[ax]) d3 = WORLD[ax];
    else if (ax === "H") d3 = f.x;
    else if (ax === "V") d3 = f.y;
    else if (ax === "A") { const t = ((+spec.axisAngle || 0) * Math.PI) / 180; dl = [Math.cos(t), Math.sin(t)]; }
    if (d3) dl = [dot(d3, f.x), dot(d3, f.y)];
    if (!dl) return null;
    p0 = f.toLocal([0, 0, 0]);
  }
  const L = Math.hypot(dl[0], dl[1]);
  if (!(L > 1e-9)) return null;
  dl = [dl[0] / L, dl[1] / L];
  // across the axis, in the plane
  const pp = [-dl[1], dl[0]];
  const directional = !(spec.axisLine && spec.axisLine.a) && ax !== "E";
  if (pts && pts.length) {
    let lo = Infinity, hi = -Infinity, sum = 0;
    for (const q of pts) { const s = (q[0] - p0[0]) * pp[0] + (q[1] - p0[1]) * pp[1]; lo = Math.min(lo, s); hi = Math.max(hi, s); sum += s; }
    let shift = 0;
    const at = directional ? spec.axisAt || "origin" : "origin";
    if (at === "side1") shift = lo;
    else if (at === "side2") shift = hi;
    // the gap: away from the profile
    const gap = Math.max(0, +spec.axisGap || 0);
    if (gap) {
      const profileSide = at === "side1" ? 1 : at === "side2" ? -1 : sum / pts.length - shift >= 0 ? 1 : -1;
      shift -= profileSide * gap;
    }
    p0 = [p0[0] + pp[0] * shift, p0[1] + pp[1] * shift];
  }
  const o = f.toWorld(p0[0], p0[1]);
  const e = f.toWorld(p0[0] + dl[0], p0[1] + dl[1]);
  return { o, d: [e[0] - o[0], e[1] - o[1], e[2] - o[2]] };
}

// the size of the revolved shape: its largest diameter and its length along the axis (and
// whether the profile crosses the axis)
export function revolveSize(plane, axisW, pts) {
  if (!axisW || !pts || !pts.length) return null;
  const f = planeFrame(plane);
  const o = f.toLocal(axisW.o), e = f.toLocal([axisW.o[0] + axisW.d[0], axisW.o[1] + axisW.d[1], axisW.o[2] + axisW.d[2]]);
  let dl = [e[0] - o[0], e[1] - o[1]]; const L = Math.hypot(dl[0], dl[1]) || 1; dl = [dl[0] / L, dl[1] / L];
  const pp = [-dl[1], dl[0]];
  const h = dot([axisW.o[0] - f.o[0], axisW.o[1] - f.o[1], axisW.o[2] - f.o[2]], f.n); // jumpstart-3d: how far the axis is off the plane (0, or an older design's "world" axis)
  let rMax = 0, rMin = Infinity, tLo = Infinity, tHi = -Infinity, pos = false, neg = false;
  for (const q of pts) {
    const v = [q[0] - o[0], q[1] - o[1]], s = v[0] * pp[0] + v[1] * pp[1], t = v[0] * dl[0] + v[1] * dl[1];
    rMax = Math.max(rMax, Math.hypot(s, h)); rMin = Math.min(rMin, Math.hypot(s, h));
    tLo = Math.min(tLo, t); tHi = Math.max(tHi, t);
    if (s > 1e-2) pos = true; if (s < -1e-2) neg = true;
  }
  return { dia: 2 * rMax, hole: rMin > 1e-3 ? 2 * rMin : 0, length: tHi - tLo, crosses: pos && neg };
}
