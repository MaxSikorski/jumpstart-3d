// Bender maths (shared by the kernel's "bend" step and the Bender tool's live preview).
// A shape's triangles are cut finer where it bends, then every point is moved:
//  - fold: like sheet metal on a brake. A straight bend line; the part on one side stays put, the
//    other swings round an inner radius by the angle. Material on the inside of the bend is
//    squeezed and the outside stretched; the middle (the neutral line) keeps its length, so a part
//    folded and unfolded again is the same size.
//  - curve: the whole length (or the part between two lines) is rolled into an arc of the angle
//    (360° closes it into a ring), centred so the middle stays where it was.
//  - twist: turned round the length (u) through its middle, up to ten turns, narrowing toward the far end by taper %.
// Directions: "u" is the axis the bend runs along (x or y, local), "n" the axis it bends toward
// (z: up or down; or the other flat axis: left or right), sgn +1 or -1 (up / down).
// Parameters (all in the body's own coordinates, mm and degrees):
//   { kind: "fold"|"curve"|"twist", u: 0|1|2, n: 0|1|2, sgn: 1|-1, angle, r (fold: inner radius),
//     f (fold: bend line, 0-1 along the length) or pos (its coordinate), side: 1|-1 (fold: which side moves), a, b (curve: the range, optional) }

const AX = { x: 0, y: 1, z: 2 };
// jumpstart-3d: only 0, 1, 2 or a known axis name; any other number (u: -1e12 from a saved file) made extent() loop for hours, and "constructor" read the prototype
export function axisIndex(a) { return a === 0 || a === 1 || a === 2 ? a : typeof a === "string" && Object.hasOwn(AX, a) ? AX[a] : 0; }

// jumpstart-3d: a saved bend step comes from a file (or a shared link, or Class Quest's convert service), so its fields are checked before the kernel
// jumpstart-3d: meshes anything: a friendly error for a damaged step instead of a hang, NaN points or the object prototype. Everything the Bender writes passes.
const BEND_LEVELS = ["standard", "fine", "extra"]; // jumpstart-3d: the export levels a bend may mesh at
const BEND_LIMIT = 1e6; // jumpstart-3d: mm, a kilometre; any real part is far inside it
export function checkBendStep(mod) { // jumpstart-3d: the whole function is ours
  const bad = (what) => { throw new Error(`Bend: this step's ${what} is damaged. Edit the bend, or delete it.`); };
  if (!mod || typeof mod !== "object") bad("data");
  if (mod.kind != null && mod.kind !== "fold" && mod.kind !== "curve" && mod.kind !== "twist") bad("kind");
  const axis = (a) => a == null || a === 0 || a === 1 || a === 2 || a === "x" || a === "y" || a === "z";
  if (!axis(mod.u)) bad("direction (u)");
  if (!axis(mod.n)) bad("direction (n)");
  if (mod.kind !== "twist" && axisIndex(mod.u) === axisIndex(mod.n)) bad("direction"); // a twist turns round u only
  const num = (v, max) => v == null || (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= max);
  if (!num(mod.angle, 3600)) bad("angle");
  if (!num(mod.taper, 100) || mod.taper < 0) bad("taper"); // the JumpStart original 3.0.8.73's twist: 0 to 95 % in the Bender
  if (!num(mod.r, BEND_LIMIT)) bad("radius");
  if (!num(mod.f, 1e3)) bad("bend line");
  if (!num(mod.pos, BEND_LIMIT)) bad("position");
  if (!num(mod.a, BEND_LIMIT) || !num(mod.b, BEND_LIMIT)) bad("range");
  if (mod.sgn != null && mod.sgn !== 1 && mod.sgn !== -1) bad("direction (up or down)");
  if (mod.side != null && mod.side !== 1 && mod.side !== -1) bad("moving end");
  if (mod.q != null && !BEND_LEVELS.includes(mod.q)) bad("detail");
  return mod;
}

// the extent of the points along an axis
function extent(V, k) {
  let lo = Infinity, hi = -Infinity;
  for (let i = k; i < V.length; i += 3) { const v = V[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
  return [lo, hi];
}

// What the bend works out from the shape: thickness range across n, the zone that bends along u,
// the neutral radius. Shared so the tool's overlay shows exactly what the kernel builds.
export function bendSetup(V, P) {
  const u = axisIndex(P.u), n = axisIndex(P.n), sgn = P.sgn < 0 ? -1 : 1;
  const [n0, n1] = extent(V, n), [u0, u1] = extent(V, u);
  if (P.kind === "twist") {
    // twist: turned round the length (u) through its middle, from nothing at one end to the
    // angle at the other (or between a and b)
    const v = (u + 1) % 3, w = (u + 2) % 3, [v0, v1] = extent(V, v), [w0, w1] = extent(V, w);
    const th = (Math.min(3600, Math.abs(+P.angle || 0)) * Math.PI) / 180;
    const a = P.a != null && P.b != null ? Math.min(P.a, P.b) : u0, b = P.a != null && P.b != null ? Math.max(P.a, P.b) : u1;
    // taper: the shape narrows toward the far end (to taper% smaller), like a soft-serve swirl
    const taper = Math.max(0, Math.min(0.98, (+P.taper || 0) / 100));
    return { kind: "twist", u, n, v, w, sgn, th, taper, a, b, cv: (v0 + v1) / 2, cw: (w0 + w1) / 2, u0, u1, n0, n1, t: n1 - n0, zoneLo: a, zoneHi: b };
  }
  const t = Math.max(1e-6, n1 - n0);
  const th = (Math.min(360, Math.abs(+P.angle || 0)) * Math.PI) / 180;
  if (P.kind === "curve") {
    const a = P.a != null && P.b != null ? Math.min(P.a, P.b) : u0, b = P.a != null && P.b != null ? Math.max(P.a, P.b) : u1;
    const L = Math.max(1e-6, b - a), Rn = th > 1e-9 ? L / th : Infinity;
    // the neutral line runs through the middle of the thickness
    const nN = (n0 + n1) / 2;
    return { kind: "curve", u, n, sgn, th, a, b, mid: (a + b) / 2, L, Rn, nN, t, n0, n1, u0, u1, zoneLo: a, zoneHi: b };
  }
  // the bend line: f, a fraction of the length (so it stays in place when the shape is resized), or pos
  const r = Math.max(0, +P.r || 0), side = P.side < 0 ? -1 : 1, pos = P.f != null ? u0 + Math.max(0, Math.min(1, +P.f)) * (u1 - u0) : P.pos != null ? +P.pos : (u0 + u1) / 2;
  const Rn = r + t / 2, L = th * Rn;
  const lo = side > 0 ? pos : pos - L, hi = side > 0 ? pos + L : pos;
  return { kind: "fold", u, n, sgn, th, r, side, pos, Rn, L, t, n0, n1, u0, u1, zoneLo: lo, zoneHi: hi };
}

// one point (x, y, z) moved by the bend (S from bendSetup); out gets the result
export function bendPoint(S, p, out) {
  out[0] = p[0]; out[1] = p[1]; out[2] = p[2];
  if (!(S.th > 1e-9)) return out;
  const uu = p[S.u], nn = p[S.n];
  if (S.kind === "twist") {
    const f = Math.max(0, Math.min(1, (uu - S.a) / Math.max(1e-9, S.b - S.a))), phi = S.sgn * S.th * f;
    const sc = 1 - (S.taper || 0) * f;
    const dv = (p[S.v] - S.cv) * sc, dw = (p[S.w] - S.cw) * sc, c = Math.cos(phi), s = Math.sin(phi);
    out[S.v] = S.cv + dv * c - dw * s;
    out[S.w] = S.cw + dv * s + dw * c;
    return out;
  }
  if (S.kind === "curve") {
    // around a centre line at the neutral radius, toward +n (sgn 1) or -n
    const s = uu - S.mid, phi = s / S.Rn;
    const nc = S.nN + S.sgn * S.Rn, r = S.sgn * (nc - nn); // distance from the centre (> 0 inside)
    out[S.u] = S.mid + r * Math.sin(phi);
    out[S.n] = nc - S.sgn * r * Math.cos(phi);
    return out;
  }
  // fold: s along the moving side from the bend line
  const s = (uu - S.pos) * S.side;
  if (s <= 0) return out;
  // the inside of the bend faces +n for up (sgn 1): the centre is the inside face plus the radius
  const c = S.sgn > 0 ? S.n1 + S.r : S.n0 - S.r;
  const r = S.sgn * (c - nn); // > 0 for material (it is on the far side of the centre)
  let du, dn;
  if (s <= S.L) { const phi = s / S.Rn; du = r * Math.sin(phi); dn = -r * Math.cos(phi); }
  else { const q = s - S.L; du = r * Math.sin(S.th) + q * Math.cos(S.th); dn = -r * Math.cos(S.th) + q * Math.sin(S.th); }
  out[S.u] = S.pos + S.side * du;
  out[S.n] = c + S.sgn * dn;
  return out;
}

// Cut triangles finer across the bend zone so the bent surface is smooth: every triangle is
// sliced by planes across u (the zone's two ends, and steps of about 4° between them). A slice
// point on an edge is made once for that edge and plane, so the triangles on both sides of the
// edge share it and the surface stays closed (no cracks). Points already on a plane are used as
// they are.
// jumpstart-3d: the triangle cap (maxTris, for the whole result) is checked before cutting: when every cut would not fit, the
// jumpstart-3d: planes are spaced wider across the whole zone. The JumpStart original stopped cutting part-way through the triangle
// jumpstart-3d: list instead, so a triangle cut on one side of an edge met an uncut one on the other (cracks, no solid). When not even
// jumpstart-3d: the zone's two ends fit, nothing is cut and the result says capped: true (the kernel refuses such a bend).
export function refineForBend(V0, I0, S, maxTris = 600000) {
  const zoneLen = S.zoneHi - S.zoneLo;
  if (!(zoneLen > 1e-9) || !(S.th > 1e-9)) return { V: Float32Array.from(V0), I: Uint32Array.from(I0), capped: false }; // jumpstart-3d: capped
  const u = S.u, V = Array.from(V0), out = [], eps = 1e-7 * Math.max(1, Math.abs(S.zoneHi), Math.abs(S.zoneLo));
  const U = (i) => V[i * 3 + u];
  // jumpstart-3d: the planes for a number of steps, and the first plane index above x in them
  const planesFor = (n) => { const p = []; for (let k = 0; k <= n; k++) p.push(S.zoneLo + (zoneLen * k) / n); return p; };
  const aboveIn = (pl, x) => { let lo = 0, hi = pl.length; while (lo < hi) { const m = (lo + hi) >> 1; if (pl[m] <= x) lo = m + 1; else hi = m; } return lo; };
  // jumpstart-3d: does the result fit the cap at this many steps? A triangle crossed by k planes becomes at most 1 + 2k triangles
  // jumpstart-3d: (each plane adds one strip and two boundary points), so the count is an upper bound of what the loop below makes
  const spanLo = new Float64Array(I0.length / 3), spanHi = new Float64Array(I0.length / 3);
  for (let t = 0; t < I0.length; t += 3) {
    const a = U(I0[t]), b = U(I0[t + 1]), c = U(I0[t + 2]);
    spanLo[t / 3] = Math.min(a, b, c); spanHi[t / 3] = Math.max(a, b, c);
  }
  const fits = (n) => {
    const pl = planesFor(n);
    let total = 0;
    for (let t = 0; t < spanLo.length; t++) {
      const k = Math.max(0, aboveIn(pl, spanHi[t] - eps) - aboveIn(pl, spanLo[t] + eps));
      total += 1 + 2 * k;
      if (total > maxTris) return false;
    }
    return true;
  };
  // (a twist needs more slices: every 3°, at least 24, at most 400 for many turns)
  const deg = (S.th * 180) / Math.PI;
  let steps = S.kind === "twist" ? Math.min(400, Math.max(24, Math.ceil(Math.min(720, deg) / 3 + Math.max(0, deg - 720) / 6), S.taper ? 40 : 0)) : Math.max(12, Math.ceil(deg / 4));
  const least = S.kind === "twist" ? Math.max(1, Math.ceil(deg / 30)) : 1; // jumpstart-3d: over 30° a slice, a twist folds through itself: refused, not made coarse
  if (!fits(steps)) { // jumpstart-3d: the most steps (fewer than wanted) that fit, or none
    let lo = 0, hi = steps - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (fits(m)) lo = m; else hi = m - 1; }
    if (lo < least || !fits(lo)) return { V: Float32Array.from(V0), I: Uint32Array.from(I0), capped: true };
    steps = lo;
  }
  const planes = planesFor(steps); // jumpstart-3d: planesFor
  const cuts = new Map();
  // the point where edge (a, b) meets plane k (a or b itself when it lies on the plane)
  const cut = (a, b, k) => {
    const P = planes[k];
    if (Math.abs(U(a) - P) <= eps) return a;
    if (Math.abs(U(b) - P) <= eps) return b;
    const lo = Math.min(a, b), hi = Math.max(a, b), key = lo * 4096 + k + "|" + hi;
    let m = cuts.get(key);
    if (m === undefined) {
      const t = (P - U(lo)) / (U(hi) - U(lo));
      m = V.length / 3;
      V.push(V[lo * 3] + (V[hi * 3] - V[lo * 3]) * t, V[lo * 3 + 1] + (V[hi * 3 + 1] - V[lo * 3 + 1]) * t, V[lo * 3 + 2] + (V[hi * 3 + 2] - V[lo * 3 + 2]) * t);
      V[m * 3 + u] = P;
      cuts.set(key, m);
    }
    return m;
  };
  // the first plane index above x
  const above = (x) => aboveIn(planes, x); // jumpstart-3d: shared with fits
  for (let t = 0; t < I0.length; t += 3) {
    const tri = [I0[t], I0[t + 1], I0[t + 2]];
    const us = tri.map(U), mn = Math.min(...us), mx = Math.max(...us);
    // planes strictly inside the triangle's span
    const k0 = above(mn + eps), k1 = above(mx - eps) - 1;
    if (k1 < k0) { out.push(...tri); continue; } // jumpstart-3d: the cap is checked before the loop (fits), never part-way
    // the boundary with every slice point on it, in order round the triangle
    const ring = [];
    for (let e = 0; e < 3; e++) {
      const a = tri[e], b = tri[(e + 1) % 3];
      ring.push(a);
      const ua = U(a), ub = U(b);
      if (Math.abs(ua - ub) <= eps) continue;
      const ks = [];
      for (let k = k0; k <= k1; k++) { const P = planes[k]; if (P > Math.min(ua, ub) + eps && P < Math.max(ua, ub) - eps) ks.push(k); }
      if (ub < ua) ks.reverse();
      for (const k of ks) ring.push(cut(a, b, k));
    }
    // each strip between two planes (and the ends): the ring points inside it, in ring order
    const bounds = [-Infinity, ...planes.slice(k0, k1 + 1), Infinity];
    for (let j = 0; j + 1 < bounds.length; j++) {
      const lo = bounds[j] - eps, hi = bounds[j + 1] + eps;
      const poly = [];
      for (const v of ring) { const x = U(v); if (x >= lo && x <= hi && poly[poly.length - 1] !== v) poly.push(v); }
      if (poly.length > 1 && poly[0] === poly[poly.length - 1]) poly.pop();
      for (let q = 1; q + 1 < poly.length; q++) out.push(poly[0], poly[q], poly[q + 1]);
    }
  }
  return { V: Float32Array.from(V), I: Uint32Array.from(out), capped: false }; // jumpstart-3d: capped
}

// the whole bend: finer triangles, then every point moved. Returns { V, I, S, capped }.
export function bendMesh(V0, I0, P) {
  const S = bendSetup(V0, P);
  const { V, I, capped } = refineForBend(V0, I0, S); // jumpstart-3d: capped
  const p = [0, 0, 0], o = [0, 0, 0];
  for (let i = 0; i < V.length; i += 3) {
    p[0] = V[i]; p[1] = V[i + 1]; p[2] = V[i + 2];
    bendPoint(S, p, o);
    V[i] = o[0]; V[i + 1] = o[1]; V[i + 2] = o[2];
  }
  return { V, I, S, capped }; // jumpstart-3d: capped (too many triangles to cut the bend zone at all)
}
