// Marble Run Maker: the parts. Every printable part is one closed, watertight mesh that prints
// without supports, because every part is built from shapes with nothing hanging in the air:
//   - blocks with a flat bottom whose top is a height map along a path (tracks, curves, gates,
//     spinners, the bases): carved lanes, walls and posts all rise straight up from the bed;
//   - a tube whose inside is carved (the spiral), standing on pointed 45° arches;
//   - flat shapes pushed up (gate plates, wheels, flippers, pins), printed lying down.
// Pieces snap together at ports (the ends of the lanes). Supports (columns with a cradle on top,
// like a roller coaster's) are made for every joint, tall ones cut into stacking sections.
// Sizes follow the marble: lanes are carved for it, and the grid cell grows with the track.
import * as THREE from "three";
import { textShapes } from "./textgeo.js";
import { pointInPoly, polyArea } from "./regions.js";

export const MARBLES = [
  { d: 12.7, label: '½" (12.7 mm)' }, { d: 14, label: "14 mm" }, { d: 16, label: '⅝" (16 mm)' }, { d: 22, label: '⅞" (22 mm)' }, { d: 25, label: '1" (25 mm)' },
];
export const MARBLE_COLORS = ["#e53935", "#1e88e5", "#43a047", "#fdd835", "#8e24aa", "#fb8c00", "#00acc1", "#ec407a", "#f5f5f5", "#37474f", "#c0ca33", "#6d4c41"];
const CLR = 0.4; // fit clearance between parts that slot together

// ------------------------------------------------------------------ sizes from the marble
export function dims(run) {
  const D = run.marble || 16, N = Math.max(1, Math.min(6, run.lanes || 1));
  const rg = D / 2 + 1.0;                     // lane groove radius (1 mm play round the marble)
  const ridge = Math.max(2.4, D * 0.16);      // between lanes
  const side = 4;                             // side walls
  const W = 2 * side + N * 2 * rg + (N - 1) * ridge;
  const f = 3;                                // floor under the lane
  const gd = Math.min(rg * 0.92, D * 0.5);    // lane depth (ridges between lanes)
  const wallH = D * 0.62 + 2.5;               // side walls above the lane bottom
  const C = Math.max(40, Math.ceil((W + 14) / 10) * 10); // grid cell
  const pitch = 2 * rg + ridge;
  const laneU = (k) => (k - (N - 1) / 2) * pitch;
  return { D, N, rg, ridge, side, W, f, gd, wallH, C, pitch, laneU };
}

// ------------------------------------------------------------------ paths in plan (horizontal)
// a path: { L, at(s) -> [x, y, tx, ty] }
export function linePath(L) { return { L, at: (s) => [s, 0, 1, 0] }; }
export function arcPath(R, ang, dir) { // dir 1: left, -1: right
  return { L: R * ang, R, at: (s) => { const a = s / R; return [R * Math.sin(a), dir * (R - R * Math.cos(a)), Math.cos(a), dir * Math.sin(a)]; } };
}
// a path that follows y = yOf(x) for x in 0..X (by arc length)
export function curvePath(yOf, X) {
  const n = Math.max(60, Math.ceil(X / 1.5)), xs = [0], ss = [0];
  let L = 0, py = yOf(0);
  for (let i = 1; i <= n; i++) { const x = (X * i) / n, y = yOf(x); L += Math.hypot(X / n, y - py); xs.push(x); ss.push(L); py = y; }
  const xAt = (s) => {
    if (s <= 0) return 0; if (s >= L) return X;
    let lo = 0, hi = n; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ss[m] < s) lo = m; else hi = m; }
    return xs[lo] + ((s - ss[lo]) / (ss[hi] - ss[lo])) * (xs[hi] - xs[lo]);
  };
  return { L, at: (s) => { const x = xAt(s), e = 1e-3, dy = (yOf(Math.min(X, x + e)) - yOf(Math.max(0, x - e))) / (Math.min(X, x + e) - Math.max(0, x - e)), l = Math.hypot(1, dy); return [x, yOf(x), 1 / l, dy / l]; } };
}
// a smooth S from (0,0) heading +x to (L, dy) heading +x (as a lane shift along a straight base)
const smooth = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

// ------------------------------------------------------------------ the lane field
// height of the top above the lane bottom at lateral offset u, for lanes centred at cs (sorted)
function laneField(dm, cs, u, wall) {
  const { rg, gd } = dm;
  let lo = Infinity, hi = -Infinity;
  for (const c of cs) { lo = Math.min(lo, c); hi = Math.max(hi, c); }
  if (u < lo - rg - 1e-9 || u > hi + rg + 1e-9) return wall;
  let z = gd;
  for (const c of cs) { const d = Math.abs(u - c); if (d < rg) z = Math.min(z, rg - Math.sqrt(rg * rg - d * d)); }
  return Math.min(z, gd);
}
// the lateral samples: fine across lanes, exact at wall edges
function uSamples(dm, uMin, uMax, centersList, extra = []) {
  const us = new Set([uMin, uMax]);
  const add = (v) => { if (v > uMin + 1e-6 && v < uMax - 1e-6) us.add(+v.toFixed(4)); };
  for (const cs of centersList) for (const c of cs) {
    const k = dm.N > 3 ? 7 : 10;
    for (let i = -k; i <= k; i++) add(c + (i / k) * dm.rg);
    add(c - dm.rg - 0.05); add(c + dm.rg + 0.05);
  }
  for (const v of extra) add(v);
  const step = 4;
  for (let v = uMin; v < uMax; v += step) add(v);
  return [...us].sort((a, b) => a - b);
}

// ------------------------------------------------------------------ mesh builders
// a block: flat-ish bottom bot(s,u), top top(s,u), over a strip along a plan path (or a closed loop)
export function sweptBlock({ path, ss, us, top, bot = () => 0, closed = false, z0 = 0, hole = null }) {
  const ni = ss.length, nj = us.length;
  const V = [], I = [];
  const T = [], B = [];
  for (let i = 0; i < ni; i++) {
    const [x, y, tx, ty] = path.at(ss[i]);
    const nx = -ty, ny = tx;
    const tr = [], br = [];
    for (let j = 0; j < nj; j++) {
      const u = us[j];
      let zt = top(ss[i], u), zb = bot(ss[i], u);
      if (zt < zb + 0.3) zt = zb + 0.3;
      tr.push(V.length / 3); V.push(x + nx * u, y + ny * u, zt + z0);
      br.push(V.length / 3); V.push(x + nx * u, y + ny * u, zb + z0);
    }
    T.push(tr); B.push(br);
  }
  const quad = (a, b, c, d) => { I.push(a, b, c, a, c, d); };
  const last = closed ? ni : ni - 1;
  // cells cut right through (holes), with walls round them; never on the outside edge
  const H = hole ? Array.from({ length: last }, (_, i) => Array.from({ length: nj - 1 }, (_, j) => i > 0 && i < last - 1 && j > 0 && j < nj - 2 && hole((ss[i] + ss[(i + 1) % ni]) / 2, (us[j] + us[j + 1]) / 2))) : null;
  const isH = (i, j) => !!(H && H[i] && H[i][j]);
  for (let i = 0; i < last; i++) {
    const i2 = (i + 1) % ni;
    for (let j = 0; j < nj - 1; j++) {
      if (isH(i, j)) {
        if (!isH(i, j - 1)) quad(T[i][j], T[i2][j], B[i2][j], B[i][j]);
        if (!isH(i, j + 1)) quad(T[i][j + 1], B[i][j + 1], B[i2][j + 1], T[i2][j + 1]);
        if (!isH(i - 1, j)) quad(T[i][j], B[i][j], B[i][j + 1], T[i][j + 1]);
        if (!isH(i + 1, j)) quad(T[i2][j], T[i2][j + 1], B[i2][j + 1], B[i2][j]);
        continue;
      }
      quad(T[i][j], T[i2][j], T[i2][j + 1], T[i][j + 1]);
      quad(B[i][j], B[i][j + 1], B[i2][j + 1], B[i2][j]);
    }
    quad(T[i][0], B[i][0], B[i2][0], T[i2][0]);
    quad(T[i][nj - 1], T[i2][nj - 1], B[i2][nj - 1], B[i][nj - 1]);
  }
  if (!closed) {
    for (let j = 0; j < nj - 1; j++) {
      quad(T[0][j], T[0][j + 1], B[0][j + 1], B[0][j]);
      quad(T[ni - 1][j], B[ni - 1][j], B[ni - 1][j + 1], T[ni - 1][j + 1]);
    }
  }
  return { V: new Float32Array(V), I: new Uint32Array(I) };
}
// a flat shape (outline [[x,y]...], holes) pushed up h: printed lying flat
export function extruded(outline, holes, h) {
  const ccw = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1]; } return a > 0; };
  const o = ccw(outline) ? outline : outline.slice().reverse();
  const hs = (holes || []).map((h0) => (ccw(h0) ? h0.slice().reverse() : h0));
  const tris = THREE.ShapeUtils.triangulateShape(o.map(([x, y]) => new THREE.Vector2(x, y)), hs.map((h0) => h0.map(([x, y]) => new THREE.Vector2(x, y))));
  const all = [o, ...hs], V = [], I = [];
  const base = [];
  for (const loop of all) for (const [x, y] of loop) { base.push(V.length / 3); V.push(x, y, 0); }
  const n = base.length;
  for (const loop of all) for (const [x, y] of loop) V.push(x, y, h);
  for (const [a, b, c] of tris) { I.push(c, b, a); I.push(a + n, b + n, c + n); }
  let off = 0;
  for (const loop of all) {
    const m = loop.length;
    for (let i = 0; i < m; i++) { const a = off + i, b = off + ((i + 1) % m); I.push(a, b, b + n, a, b + n, a + n); }
    off += m;
  }
  return { V: new Float32Array(V), I: new Uint32Array(I) };
}
export const circlePts = (r, n = 40, cx = 0, cy = 0) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i / n) * Math.PI * 2), cy + r * Math.sin((i / n) * Math.PI * 2)]);
// a tube standing up whose inside radius rIn(θ, z) is carved, on a bottom zb(θ) and top zt(θ)
export function carvedTube({ Ro, rIn, zb, zt, nθ = 180, nz = 160 }) {
  const V = [], I = [], inn = [], out = [];
  for (let i = 0; i < nθ; i++) {
    const th = (i / nθ) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
    const z0 = zb(th), z1 = zt(th), ir = [], or = [];
    for (let k = 0; k <= nz; k++) {
      const z = z0 + ((z1 - z0) * k) / nz, r = Math.min(Ro - 1.2, rIn(th, z));
      ir.push(V.length / 3); V.push(r * c, r * s, z);
      or.push(V.length / 3); V.push(Ro * c, Ro * s, z);
    }
    inn.push(ir); out.push(or);
  }
  const quad = (a, b, c, d) => { I.push(a, b, c, a, c, d); };
  for (let i = 0; i < nθ; i++) {
    const i2 = (i + 1) % nθ;
    for (let k = 0; k < nz; k++) {
      quad(out[i][k], out[i2][k], out[i2][k + 1], out[i][k + 1]);
      quad(inn[i][k], inn[i][k + 1], inn[i2][k + 1], inn[i2][k]);
    }
    quad(inn[i][0], inn[i2][0], out[i2][0], out[i][0]);
    quad(inn[i][nz], out[i][nz], out[i2][nz], inn[i2][nz]);
  }
  return { V: new Float32Array(V), I: new Uint32Array(I) };
}
// mesh helpers
export function transformMesh(m, M) {
  const V = new Float32Array(m.V.length), v = new THREE.Vector3();
  for (let i = 0; i < m.V.length; i += 3) { v.set(m.V[i], m.V[i + 1], m.V[i + 2]).applyMatrix4(M); V[i] = v.x; V[i + 1] = v.y; V[i + 2] = v.z; }
  const flip = M.determinant() < 0;
  let I = m.I;
  if (flip) { I = new Uint32Array(m.I.length); for (let t = 0; t < m.I.length; t += 3) { I[t] = m.I[t]; I[t + 1] = m.I[t + 2]; I[t + 2] = m.I[t + 1]; } }
  return { V, I };
}
export function meshBox(m) {
  const b = new THREE.Box3();
  for (let i = 0; i < m.V.length; i += 3) b.expandByPoint(new THREE.Vector3(m.V[i], m.V[i + 1], m.V[i + 2]));
  return b;
}
export function toGeometry(m) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(m.V, 3));
  g.setIndex(new THREE.BufferAttribute(m.I, 1));
  g.computeVertexNormals();
  return g;
}
// every edge used by exactly two triangles, once each way: closed and consistently wound
export function isWatertight(m) {
  const e = new Map();
  const key = (a, b) => a + "_" + b;
  for (let t = 0; t < m.I.length; t += 3) for (const [a, b] of [[m.I[t], m.I[t + 1]], [m.I[t + 1], m.I[t + 2]], [m.I[t + 2], m.I[t]]]) { const k = key(a, b); e.set(k, (e.get(k) || 0) + 1); }
  for (const [k, n] of e) { if (n !== 1) return false; const [a, b] = k.split("_"); if (e.get(key(b, a)) !== 1) return false; }
  return true;
}
export function meshVolume(m) {
  let v = 0; const V = m.V;
  for (let t = 0; t < m.I.length; t += 3) {
    const a = m.I[t] * 3, b = m.I[t + 1] * 3, c = m.I[t + 2] * 3;
    v += (V[a] * (V[b + 1] * V[c + 2] - V[b + 2] * V[c + 1]) - V[a + 1] * (V[b] * V[c + 2] - V[b + 2] * V[c]) + V[a + 2] * (V[b] * V[c + 1] - V[b + 1] * V[c])) / 6;
  }
  return v;
}

// ------------------------------------------------------------------ the catalog
// p: the piece's own settings. Every piece is described in its own frame: the lane(s) come in
// at (0, 0) heading +x, with the lane bottom at height 0 there.
export const DROPS = [[0, "Level"], [1, "Gentle"], [2, "Medium"], [4, "Steep"], [7, "Very steep"]]; // mm per 10 mm of run × …
const dropPer = (dm, k) => k * dm.C * 0.025; // per cell: gentle ≈ 1.4°, steep ≈ 5.7°

export const CATS = [
  ["track", "Straights"], ["curve", "Curves & turns"], ["fun", "Hills, jumps & drops"], ["drop", "Spirals & funnels"], ["action", "Gates, switches & spinners"], ["ends", "Start & finish"],
];
export const PIECES = {
  start: { cat: "ends", name: "Start gate", tip: "Holds up to 6 marbles behind a lift gate. Press Play (or click the gate) to let them go.", root: true, p: { len: 2 } },
  straight: { cat: "track", name: "Straight", tip: "A straight run, 1 to 8 squares long, level or sloping down.", p: { len: 2, drop: 1 } },
  curveL: { cat: "curve", name: "Curve left", tip: "A quarter turn to the left.", p: { r: 1, drop: 1, bank: 0 } },
  curveR: { cat: "curve", name: "Curve right", tip: "A quarter turn to the right.", p: { r: 1, drop: 1, bank: 0 } },
  uturnL: { cat: "curve", name: "U-turn left", tip: "Turns all the way round, to the left.", p: { drop: 1, bank: 1 } },
  uturnR: { cat: "curve", name: "U-turn right", tip: "Turns all the way round, to the right.", p: { drop: 1, bank: 1 } },
  sbendL: { cat: "curve", name: "S-bend left", tip: "Moves the track one square to the left.", p: { len: 2, drop: 1 } },
  sbendR: { cat: "curve", name: "S-bend right", tip: "Moves the track one square to the right.", p: { len: 2, drop: 1 } },
  zigzag: { cat: "fun", name: "Wiggle", tip: "The track wiggles side to side.", p: { len: 3, drop: 1 } },
  wave: { cat: "fun", name: "Hills", tip: "Roller coaster hills: the marbles need speed to get over them.", p: { len: 3, hills: 2, height: 1, drop: 3 } },
  step: { cat: "fun", name: "Drop step", tip: "The lane drops straight down a step.", p: { height: 2 } },
  jump: { cat: "fun", name: "Jump", tip: "A ramp, a gap and a landing: fast marbles fly across, slow ones fall short.", p: { gap: 1, kick: 1 } },
  spiral: { cat: "drop", name: "Spiral tower", tip: "Marbles spiral down inside a tube, then roll out at the bottom. One lane.", one: true, p: { turns: 2, size: 1 } },
  vortex: { cat: "drop", name: "Spiral funnel", tip: "Marbles spiral round a funnel, faster and faster, and drop through the middle. Four sizes. One lane.", one: true, p: { size: 2 } },
  droptower: { cat: "drop", name: "Drop tower", tip: "A tower of sections that stack and snap together: add sections to drop the track lower wherever you like. One lane.", one: true, p: { segs: 3 } },
  loop: { cat: "fun", name: "Loop", tip: "A loop-the-loop with its own steep run-in, so marbles have the speed to go round upside down. One lane.", one: true, p: { size: 1 } },
  pegs: { cat: "fun", name: "Peg board", tip: "A wide sloping board full of pegs: marbles bounce off them like a pinball game and come out in any lane.", p: { len: 3, drop: 4, rows: 2 } },
  trapdoor: { cat: "fun", name: "Shortcut hole", tip: "A hole in one lane: fast marbles jump over it, slow ones drop through to a track underneath (add pieces at its lower arrow).", p: { side: 1 } },
  gate: { cat: "action", name: "Gate", tip: "A lift gate: closed, it holds the marbles; open it to let them through.", p: { open: 0 } },
  switchY: { cat: "action", name: "Switch", tip: "Splits the track in two. A flipper sends marbles left and right in turn. One lane.", one: true, p: { mode: "alt" } },
  merge: { cat: "action", name: "Merge", tip: "Joins two tracks into one. One lane.", one: true, p: {} },
  paddle: { cat: "action", name: "Paddle wheel", tip: "A wheel the marbles push round as they pass under it.", p: {} },
  pinwheel: { cat: "action", name: "Pinwheel", tip: "A spinner beside the track: marbles hit its blades and spin it.", p: { side: 1 } },
  finish: { cat: "ends", name: "Finish", tip: "Catches the marbles at the end and shows who won the race.", p: {} },
};

// ------------------------------------------------------------------ one piece: geometry and lanes
// returns { L, ins: [{x,y,h,z}], outs: [...], routes: [{ from, to, lanes: [[x,y,z]…][], events }],
//           parts: [{ name, mesh (in the piece's frame), print: Matrix (to lie on the bed) }],
//           seats: [{ x, y, h, z, end }]  (where supports hold it: z = the underside there) }
const cacheP = new Map();
export function pieceGeom(run, pc) {
  const dm = dims(run);
  const key = JSON.stringify([pc.type, pc.p, dm.D, dm.N]);
  let g = cacheP.get(key);
  if (!g) {
    g = build(dm, pc.type, { ...PIECES[pc.type].p, ...pc.p });
    cacheP.set(key, g);
    if (cacheP.size > 300) cacheP.delete(cacheP.keys().next().value);
  }
  return g;
}

function build(dm, type, p) {
  const sec = p._sec; // [a, b]: only this stretch of the track (a piece cut to fit the bed)
  const { C, W, f, wallH, D, N, laneU } = dm;
  const lanes0 = Array.from({ length: N }, (_, k) => laneU(k));
  const res = { ins: [{ x: 0, y: 0, h: 0, z: 0 }], outs: [], routes: [], parts: [], seats: [] };
  // a plain track block along a path: floor(s) (lane bottom, from the in end's 0), lane centres cs(s)
  const trackBlock = ({ path, floor, cs = () => lanes0, half = W / 2, u0 = -half, u1 = half, uExtra = [], topMod, ss, name, botMod, extraCenters = [], hole = null }) => {
    const L = path.L;
    // lowest lane bottom: the block's flat bottom sits f below it
    let minF = Infinity; const sN = Math.max(8, Math.ceil(L / 2));
    const sSamples = ss || Array.from({ length: sN + 1 }, (_, i) => (L * i) / sN);
    for (const s of sSamples) minF = Math.min(minF, floor(s));
    const base = minF - f;
    const centersList = [lanes0, ...extraCenters];
    const us = uSamples(dm, u0, u1, centersList, uExtra);
    res.ext = [u0, u1];
    const top = (s, u) => {
      let z = floor(s) - base + laneField(dm, cs(s), u, wallH);
      if (topMod) z = topMod(s, u, z, base);
      return z;
    };
    const ssUse = sec ? [...new Set([sec[0], sec[1], ...sSamples.filter((v) => v > sec[0] && v < sec[1])])].sort((a, b) => a - b) : sSamples;
    const mesh = sweptBlock({ path, ss: ssUse, us, top, bot: botMod ? (s, u) => botMod(s, u) : undefined, z0: base, hole });
    res.path = path;
    return { mesh, base, name };
  };
  const laneRoute = (path, floor, cs = () => lanes0, extra = {}) => {
    const n = Math.max(6, Math.ceil(path.L / 3));
    const lanes = cs(0).map((_, k) => {
      const pts = [];
      for (let i = 0; i <= n; i++) {
        const s = (path.L * i) / n, [x, y, tx, ty] = path.at(s), c = cs(s)[k];
        pts.push([x - ty * c, y + tx * c, floor(s) + D / 2 + (extra.bankAt ? extra.bankAt(s, c) : 0)]);
      }
      return pts;
    });
    return lanes;
  };
  const endAt = (path, z) => { const [x, y, tx, ty] = path.at(path.L); return { x, y, h: Math.atan2(ty, tx), z }; };
  const seatsFor = (path, base) => { const a = path.at(0), b = path.at(path.L), e = res.ext || [-W / 2, W / 2]; res.seats.push({ x: a[0], y: a[1], h: Math.atan2(a[3], a[2]), z: base, end: "in", u0: e[0], u1: e[1] }, { x: b[0], y: b[1], h: Math.atan2(b[3], b[2]), z: base, end: "out", u0: e[0], u1: e[1] }); };
  const flat = new THREE.Matrix4(); // printed as it stands

  if (type === "straight" || type === "start" || type === "finish" || type === "gate" || type === "paddle" || type === "pinwheel" || type === "zigzag") {
    let len = type === "gate" || type === "paddle" || type === "pinwheel" ? 1 : type === "finish" ? 2 : Math.max(1, Math.min(8, p.len || 1));
    if (type === "start" || type === "finish") len = Math.max(len, Math.ceil((Math.ceil(6 / N) * (D + 1) + 24) / C));
    const L = len * C;
    let path = linePath(L);
    const per = type === "start" ? dm.C * 0.08 : type === "finish" ? 0 : dropPer(dm, p.drop ?? 1);
    const drop = per * len;
    let floor = (s) => -drop * (s / L);
    let cs = () => lanes0;
    let topMod = null, u0 = -W / 2, u1 = W / 2, uExtra = [];
    const sExtra = [];
    if (type === "zigzag") {
      // the whole track wiggles (a sine wave along it), straight again at both ends
      // one wave per piece; small enough that the outside lanes never fold over themselves
      const waves = 1, kw = (2 * Math.PI * waves) / L, A = Math.min(C * 0.22, D * 1.4, 0.55 / (kw * kw * (W / 2 + 8)));
      const yOf = (x) => A * Math.sin((x / L) * waves * Math.PI * 2) * smooth(Math.min(x, L - x) / (C * 0.25));
      path = curvePath(yOf, L);
    }
    if (type === "start") {
      // a hopper: tall walls, the gate slot near the out end
      const gs = L - 10;
      topMod = (s, u, z, base) => (s < 3 ? floor(s) - base + D * 1.6 + 4 : Math.abs(u) > W / 2 - dm.side - 0.01 ? Math.max(z, floor(s) - base + D * 1.6 + 4) : z);
      gateSlot(gs);
      res.events = [{ s: gs, type: "gate", id: "start" }];
      res.isStart = true;
    }
    if (type === "finish") {
      // the finish line, then a pocket a step down that the marbles drop into and stay in
      const pk = L - 4 - Math.ceil(6 / N) * (D + 1);
      floor = (s) => (s < pk ? -(s / pk) * D * 0.15 : -D * 0.15 - D * 0.55);
      topMod = (s, u, z, base) => (s > L - 4 ? floor(s) - base + wallH + 2 : z);
      res.events = [{ s: Math.min(C * 0.5, pk - D), type: "finish" }];
      sExtra.push(pk - 0.05, pk + 0.05);
      res.pocket = pk;
    }
    if (type === "gate") { gateSlot(L / 2); res.events = [{ s: L / 2 - 2, type: "gate", id: "gate" }]; }
    if (type === "paddle") {
      const Rw = D * 1.35, za = D * 0.45 + Rw; // axle height above the lane bottom
      const post = [L / 2 - 6, L / 2 + 6];
      topMod = (s, u, z, base) => {
        if (Math.abs(u) < W / 2 - dm.side - 0.01 && Math.abs(s - L / 2) < Rw + 2) z = Math.min(z, floor(s) - base + D * 0.38);
        if (Math.abs(u) > W / 2 - dm.side - 0.01 && s > post[0] && s < post[1]) {
          const notch = Math.abs(s - L / 2) < 1.6 + CLR / 2 ? za - 1.6 : za + 4;
          return Math.max(z, floor(s) - base + notch);
        }
        return z;
      };
      uExtra = [W / 2 - dm.side, -(W / 2 - dm.side)];
      res.events = [{ s: L / 2, type: "spinner", id: "paddle", r: Rw }];
      // the wheel: 6 paddles round a hub with a hole for the axle (a 3 mm pin or 1.75 mm filament)
      const pts = [];
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2, w = 0.22;
        for (const [r, da] of [[D * 0.42, -w * 1.6], [Rw, -w * 0.4], [Rw, w * 0.4], [D * 0.42, w * 1.6]]) pts.push([r * Math.cos(a + da), r * Math.sin(a + da)]);
      }
      const span = W - 2 * dm.side - 1.2;
      uExtra.push(...lanes0.map((c) => c + dm.rg + dm.ridge / 2));
      res.parts.push({ name: "Paddle wheel", kind: "moving", mesh: extruded(pts, [circlePts(1.6 + CLR / 2, 24)], span), place: new THREE.Matrix4().makeRotationX(Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(L / 2, span / 2, floor(L / 2) + za)), axle: { x: L / 2, z: floor(L / 2) + za }, spin: "y" });
      const oct = Array.from({ length: 8 }, (_, i) => { const a = Math.PI / 8 + (i * Math.PI) / 4, r = 1.5 / Math.cos(Math.PI / 8); return [r * Math.cos(a), r * Math.sin(a)]; });
      res.parts.push({ name: "Axle pin", kind: "pin", print: new THREE.Matrix4().makeRotationX(Math.PI / 2), mesh: extruded(oct, [], W + 2), place: new THREE.Matrix4().makeRotationX(-Math.PI / 2).premultiply(new THREE.Matrix4().makeTranslation(L / 2, -(W + 2) / 2, floor(L / 2) + za)) });
    }
    if (type === "pinwheel") {
      // a peg beside the track (on a widened side) carries a fan whose blades reach over the outer lane
      const sd = p.side >= 0 ? 1 : -1, off = W / 2 + D * 0.75, Rf = D * 1.25 + 6;
      if (sd > 0) u1 = W / 2 + D * 0.75 + 9; else u0 = -(W / 2 + D * 0.75 + 9);
      const cu = sd * off;
      topMod = (s, u, z, base) => {
        const fl = floor(s) - base;
        if (sd * u > W / 2 - 0.01) {
          const d = Math.hypot(s - L / 2, u - cu);
          if (d < 2.4) return fl + D * 0.25 + 12;                    // the peg
          if (d < 6) return fl + D * 0.25;                           // a shoulder the fan sits on
          return fl + D * 0.12;                                      // the side shelf, under the blades
        }
        if (sd * u > W / 2 - dm.side - 0.01 && Math.abs(s - L / 2) < Rf + 2) return Math.min(z, fl + D * 0.12); // a gap in the wall for the blades
        return z;
      };
      uExtra = [cu - 2.4, cu + 2.4, cu - 6, cu + 6, sd * (W / 2), sd * (W / 2 - dm.side)];
      const pts = [];
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        for (const [r, da] of [[4.5, -0.55], [Rf, -0.12], [Rf, 0.12], [4.5, 0.55]]) pts.push([r * Math.cos(a + da), r * Math.sin(a + da)]);
      }
      res.parts.push({ name: "Pinwheel", kind: "moving", mesh: extruded(pts, [circlePts(2.4 + CLR / 2, 24)], 3), place: new THREE.Matrix4().makeTranslation(L / 2, cu, floor(L / 2) + D * 0.25 + 0.3), hub: { x: L / 2, y: cu }, spin: "z" });
      res.pin = { s: L / 2, u: cu, r: Rf, lane: sd > 0 ? N - 1 : 0 };
      res.events = [{ s: L / 2, type: "spinner", id: "pinwheel", r: Rf }];
    }
    function gateSlot(gs) {
      // posts each side with a slot the gate plate slides down in
      const prev = topMod;
      topMod = (s, u, z, base) => {
        if (prev) z = prev(s, u, z, base);
        if (Math.abs(u) > W / 2 - dm.side - 0.01 && s > gs - 7 && s < gs + 7) {
          const inSlot = Math.abs(s - gs) < 1.0 + CLR / 2;
          return inSlot ? floor(s) - base + 0.6 : Math.max(z, floor(s) - base + D * 1.6 + 6);
        }
        return z;
      };
      uExtra.push(W / 2 - dm.side, -(W / 2 - dm.side));
      const hgt = D * 1.6 + 14, wid = W - 2 * dm.side + 2 * (dm.side - 1.2);
      // the plate: across the lanes and into both slots, with a pull tab on top
      const plate = [[-wid / 2, 0], [wid / 2, 0], [wid / 2, hgt - 8], [8, hgt - 8], [8, hgt], [-8, hgt], [-8, hgt - 8], [-wid / 2, hgt - 8]];
      res.parts.push({ name: "Gate plate", kind: "moving", mesh: extruded(plate, [circlePts(2.5, 20, 0, hgt - 4)], 2.0 - 0.2), place: new THREE.Matrix4().set(0, 0, 1, gs - 0.9, 1, 0, 0, 0, 0, 1, 0, floor(gs) + (N > 1 ? dm.gd : 0.6), 0, 0, 0, 1), gate: { s: gs, w: wid, h: hgt }, lift: D * 1.25 });
    }
    const blk = trackBlock({ path, floor, cs, u0, u1, uExtra, topMod, ss: sampleS(L, type === "zigzag" ? 1.5 : 4, [L / 2 - 6, L / 2 + 6, L / 2 - 1.6 - CLR, L / 2 + 1.6 + CLR, L - 17, L - 3, L - 11, L - 9, L / 2 - 3, L / 2 + 3, L / 2 - 1, L / 2 + 1, L * 0.55, L * 0.75, L - 5, L - 4.05, L - 3.95, ...sExtra]) });
    res.parts.unshift({ name: PIECES[type].name, kind: "track", mesh: blk.mesh, print: flat });
    res.L = L;
    if (type !== "finish") res.outs.push(endAt(path, floor(L)));
    res.routes.push({ from: 0, to: type === "finish" ? -1 : 0, lanes: laneRoute(path, floor, cs), L, events: res.events || [] });
    seatsFor(path, blk.base);
    res.base = blk.base;
    return res;
  }
  if (type === "curveL" || type === "curveR" || type === "uturnL" || type === "uturnR") {
    const dir = type.endsWith("L") ? 1 : -1, u180 = type.startsWith("uturn");
    const R = u180 ? C : (p.r === 2 ? 2.5 : 1.5) * C, ang = u180 ? Math.PI : Math.PI / 2;
    const path = arcPath(R, ang, dir);
    const cells = u180 ? 3 : p.r === 2 ? 3 : 2;
    const drop = dropPer(dm, p.drop ?? 1) * cells;
    const floor = (s) => -drop * (s / path.L);
    // banked: the outside of the turn higher
    const bank = p.bank ? Math.tan((12 * Math.PI) / 180) : 0;
    const nearC = (u) => lanes0.reduce((b, c) => (Math.abs(u - c) < Math.abs(u - b) ? c : b), lanes0[0]);
    const bankAt = (s, u) => -dir * (u - nearC(u)) * bank * smooth(Math.min(s, path.L - s) / (C * 0.4));
    const blk = trackBlock({ path, floor, ss: sampleS(path.L, Math.min(4, Math.max(1.5, R * 0.045))), topMod: bank ? (s, u, z, base) => Math.max(floor(s) - base - 1, z + bankAt(s, u)) : null });
    res.parts.push({ name: PIECES[type].name, kind: "track", mesh: blk.mesh, print: flat });
    res.L = path.L;
    res.outs.push(endAt(path, floor(path.L)));
    res.routes.push({ from: 0, to: 0, lanes: laneRoute(path, floor), L: path.L, events: [], R });
    seatsFor(path, blk.base);
    res.base = blk.base;
    return res;
  }
  if (type === "sbendL" || type === "sbendR") {
    const dir = type === "sbendL" ? 1 : -1, len = Math.max(2, Math.min(4, p.len || 2)), L = len * C;
    const path = curvePath((x) => dir * C * smooth(x / L), L);
    const drop = dropPer(dm, p.drop ?? 1) * len, floor = (s) => -drop * (s / path.L);
    const blk = trackBlock({ path, floor, ss: sampleS(path.L, 2.5) });
    res.parts.push({ name: PIECES[type].name, kind: "track", mesh: blk.mesh, print: flat });
    res.L = path.L;
    res.outs.push(endAt(path, floor(path.L)));
    res.routes.push({ from: 0, to: 0, lanes: laneRoute(path, floor), L: path.L, events: [] });
    seatsFor(path, blk.base);
    res.base = blk.base;
    return res;
  }
  if (type === "wave") {
    const len = Math.max(2, Math.min(6, p.len || 3)), L = len * C, path = linePath(L), hills = Math.max(1, Math.min(4, p.hills || 2));
    const amp = (p.height || 1) * D * 0.3, drop = dropPer(dm, p.drop ?? 3) * len;
    const floor = (s) => -drop * (s / L) + amp * Math.pow(Math.sin((s / L) * hills * Math.PI), 2);
    const blk = trackBlock({ path, floor, ss: sampleS(L, 3) });
    res.parts.push({ name: PIECES[type].name, kind: "track", mesh: blk.mesh, print: flat });
    res.L = L; res.outs.push({ x: L, y: 0, h: 0, z: floor(L) });
    res.routes.push({ from: 0, to: 0, lanes: laneRoute(path, floor), L, events: [] });
    seatsFor(path, blk.base); res.base = blk.base;
    return res;
  }
  if (type === "step") {
    const L = 2 * C, path = linePath(L), H = Math.max(1, Math.min(4, p.height || 2)) * D * 0.75;
    const per = dropPer(dm, 1);
    const floor = (s) => (s < L / 2 ? -per * (s / C) : -per * (s / C) - H);
    const blk = trackBlock({ path, floor, ss: sampleS(L, 3, [L / 2 - 0.05, L / 2 + 0.05]) });
    res.parts.push({ name: PIECES[type].name, kind: "track", mesh: blk.mesh, print: flat });
    res.L = L; res.outs.push({ x: L, y: 0, h: 0, z: floor(L) });
    res.routes.push({ from: 0, to: 0, lanes: laneRoute(path, floor), L, events: [{ s: L / 2, type: "drop" }] });
    seatsFor(path, blk.base); res.base = blk.base;
    return res;
  }
  if (type === "jump") {
    // a ramp with a kicker, a gap over a thin floor plate, and a landing that catches
    const gapCells = Math.max(1, Math.min(2, p.gap || 1)), L = (2 + gapCells) * C, path = linePath(L);
    const kick = (p.kick || 1) * D * 0.22, k0 = C * 0.4, k1 = C, g0 = C, g1 = C * (1 + 0.6 * gapCells);
    const per = dropPer(dm, 4);
    const floor = (s) => {
      if (s < k0) return -per * (s / C);
      if (s < k1) { const t = (s - k0) / (k1 - k0); return -per * (s / C) + kick * t * t; }
      if (s < g1) return -per * (g1 / C) - f; // (the gap: plate only)
      const t = Math.min(1, (s - g1) / (C * 0.6));
      return -per * (s / C) - D * 0.35 * (1 - t);
    };
    const blk = trackBlock({ path, floor, ss: sampleS(L, 2, [g0 - 0.05, g0 + 0.05, g1 - 0.05, g1 + 0.05]), topMod: (s, u, z, base) => (s > g0 && s < g1 ? 2.2 : s >= g1 && s < g1 + C * 0.5 ? Math.max(z, floor(s) - base + (Math.abs(u) > W / 2 - dm.side ? wallH + D * 0.4 : 0)) : z) });
    res.parts.push({ name: "Jump", kind: "track", mesh: blk.mesh, print: flat });
    res.L = L; res.outs.push({ x: L, y: 0, h: 0, z: floor(L) });
    res.routes.push({ from: 0, to: 0, lanes: laneRoute(path, floor), L, events: [{ s: k1, type: "jump", land: g1, landZ: (s) => floor(s) }] });
    seatsFor(path, blk.base); res.base = blk.base;
    return res;
  }
  if (type === "switchY" || type === "merge") {
    // one lane splitting in two (a flipper decides), or two joining
    const L = 2 * C, path = linePath(L), per = dropPer(dm, 1) * 2, floor = (s) => -per * (s / L);
    const split = type === "switchY";
    const b = (s) => C * smooth(split ? (s - L * 0.3) / (L * 0.7) : 1 - s / (L * 0.7));
    const cs = (s) => [0, b(s)];
    const ap = split ? L * 0.3 + 6 : L * 0.7 - 6; // the fork's point
    let pegAt = null;
    const blk = trackBlock({ path, floor, cs, u0: -W / 2, u1: C + W / 2, ss: sampleS(L, 2), extraCenters: [[C]], uExtra: [C / 2 - 2.4, C / 2 + 2.4], topMod: split ? (s, u, z, base) => {
      // the peg the flipper turns on, at the fork
      const d = Math.hypot(s - ap, u - b(ap) / 2);
      if (d < 2.4) return floor(s) - base + D + 6;
      return z;
    } : null });
    if (split) pegAt = { x: ap, y: b(ap) / 2 };
    // the whole block is offset so the two lanes sit at y = 0 and y = C (the second out one square left)
    res.parts.push({ name: PIECES[type].name, kind: "track", mesh: blk.mesh, print: flat });
    res.L = L;
    if (split) {
      res.outs.push({ x: L, y: 0, h: 0, z: floor(L) }, { x: L, y: C, h: 0, z: floor(L) });
      const r0 = laneRoute(path, floor, (s) => [0]), r1 = laneRoute(path, floor, (s) => [b(s)]);
      res.routes.push({ from: 0, to: 0, lanes: r0, L, events: [{ s: ap - 8, type: "switch" }] }, { from: 0, to: 1, lanes: r1, L, events: [] });
      // the flipper: a pointed lever on the peg
      const lev = [[-3.6, -3.6], [3.6, -3.6], [D * 1.6, -0.9], [D * 1.6, 0.9], [3.6, 3.6], [-3.6, 3.6]];
      res.parts.push({ name: "Flipper", kind: "moving", mesh: extruded(lev, [circlePts(2.4 + CLR / 2, 24)], D * 0.6), place: new THREE.Matrix4().makeTranslation(pegAt.x, pegAt.y, floor(pegAt.x) + 1.5), hub: { x: pegAt.x, y: pegAt.y }, spin: "z" });
    } else {
      res.ins.push({ x: 0, y: C, h: 0, z: 0 });
      res.outs.push({ x: L, y: 0, h: 0, z: floor(L) });
      res.routes.push({ from: 0, to: 0, lanes: laneRoute(path, floor, (s) => [0]), L, events: [] }, { from: 1, to: 0, lanes: laneRoute(path, floor, (s) => [b(s)]), L, events: [] });
    }
    res.seats.push({ x: 0, y: 0, h: 0, z: blk.base, end: "in", u0: -W / 2, u1: C + W / 2 }, { x: L, y: 0, h: 0, z: blk.base, end: "out", u0: -W / 2, u1: C + W / 2 });
    res.base = blk.base;
    return res;
  }
  if (type === "spiral" || type === "vortex" || type === "droptower") return dropTower(dm, type, p, res);
  if (type === "loop") return loopPiece(dm, p, res);
  if (type === "pegs") {
    // a wide flat board: the lanes open out into it, pegs stand on it, and it narrows back to the lanes
    const len = Math.max(2, Math.min(5, p.len || 3)), L = len * C, path = linePath(L);
    const drop = dropPer(dm, p.drop ?? 4) * len, floor = (s) => -drop * (s / L);
    const Wt = Math.max(W + 2 * D, 6 * D), side = dm.side;
    const xIn = Math.min(C * 0.4, L * 0.15), xOut = L - Math.max(C * 0.35, D * 2), xF = xOut - Math.max(C * 0.8, Wt * 0.6);
    const inner = (x) => { const a = W / 2 - side, b = Wt / 2 - side; if (x < xIn) return a + (b - a) * smooth(x / xIn); if (x < xF) return b; if (x < xOut) return b + (a - b) * ((x - xF) / (xOut - xF)); return a; };
    const topMod = (s, u, z, base) => {
      const fl = floor(s) - base, w = inner(s);
      if (Math.abs(u) > w) return fl + wallH;
      if (s < xIn * 0.4) return z;
      if (s > xOut) return Math.min(z, fl + Math.max(0, (s - xOut) / D) * dm.gd);
      return fl;
    };
    const blk = trackBlock({ path, floor, u0: -Wt / 2, u1: Wt / 2, topMod, ss: sampleS(L, 2.5, [xIn, xF, xOut]), uExtra: [-Wt / 2 + side, Wt / 2 - side] });
    // the pegs: staggered rows, round, standing straight up (they print as they are)
    const rp = Math.max(2.2, D * 0.17), pegs = [], rowStep = D * (p.rows === 1 ? 2.4 : p.rows === 3 ? 1.3 : 1.7), colStep = D * 2.3;
    let row = 0;
    for (let x = xIn + D * 0.8; x < xF + (xOut - xF) * 0.35; x += rowStep, row++) {
      const lim = inner(x) - D - rp - 2;
      for (let y = -Math.floor(lim / colStep) * colStep + (row % 2 ? colStep / 2 : 0); y <= lim + 1e-6; y += colStep) if (Math.abs(y) <= lim) pegs.push([x, y]);
    }
    const pm = extruded(circlePts(rp, 20), [], D * 0.9 + 1);
    const meshes = [blk.mesh, ...pegs.map(([x, y]) => transformMesh(pm, new THREE.Matrix4().makeTranslation(x, y, floor(x) - 1)))];
    res.parts.push({ name: PIECES[type].name, kind: "track", mesh: joinMeshes(meshes), print: flat });
    res.L = L; res.outs.push({ x: L, y: 0, h: 0, z: floor(L) });
    res.board = { L, xIn: xIn * 0.4, xOut, inner, floor, pegs, rp };
    res.routes.push({ from: 0, to: 0, lanes: laneRoute(path, floor), L, events: [{ s: xIn * 0.4, type: "board" }] });
    seatsFor(path, blk.base); res.base = blk.base;
    return res;
  }
  if (type === "trapdoor") {
    // a hole in one lane: slow marbles drop through it onto a track underneath (the second way out)
    const L = 2 * C, path = linePath(L), floor = (s) => -dropPer(dm, 1) * 2 * (s / L);
    const left = (p.side ?? 1) >= 0, k = left ? N - 1 : 0, c = laneU(k), sh = L * 0.5, gl = D * 1.1;
    const hole = (s, u) => Math.abs(s - sh) < gl / 2 && Math.abs(u - c) < dm.rg - 0.6;
    const blk = trackBlock({ path, floor, ss: sampleS(L, 3, [sh - gl / 2, sh + gl / 2]), uExtra: [c - dm.rg + 0.6, c + dm.rg - 0.6], hole });
    res.parts.push({ name: PIECES[type].name, kind: "track", mesh: blk.mesh, print: flat });
    res.L = L;
    res.outs.push({ x: L, y: 0, h: 0, z: floor(L) });
    // under the hole, heading out sideways, low enough for its walls to clear this piece
    const zLow = blk.base - 2 - wallH - 2;
    res.outs.push(left ? { x: sh + laneU(0), y: c - D, h: Math.PI / 2, z: zLow, under: true } : { x: sh - laneU(0), y: c + D, h: -Math.PI / 2, z: zLow, under: true });
    res.routes.push({ from: 0, to: 0, lanes: laneRoute(path, floor), L, events: [{ s: sh - gl / 2, type: "hole", lane: k, gap: gl, port: 1 }] });
    seatsFor(path, blk.base); res.base = blk.base;
    return res;
  }
  throw new Error("Unknown piece " + type);
}
function sampleS(L, step, extra = []) {
  const s = new Set([0, L]);
  for (let v = step; v < L; v += step) s.add(+v.toFixed(4));
  for (const v of extra) if (v > 0 && v < L) s.add(+v.toFixed(4));
  return [...s].sort((a, b) => a - b);
}

// ------------------------------------------------------------------ spiral tower and funnel
// Both drop the marble onto a base that rolls it out: the base is a short track block with a
// tilted floor under the tower and a ring that keeps the tower in place. The marble comes in
// over the top edge (the last track overhangs a notch in the rim).
function dropTower(dm, type, p, res) {
  const { C, W, f, wallH, D, rg } = dm;
  const spiral = type === "spiral", shaft = type === "droptower", funnel = type === "vortex";
  const SPIRAL_K = [1, 1.35, 1.75], FUNNEL_K = [1, 1.25, 1.6, 2.0];
  const gdep = D / 2;
  // the marble's circle (spiral, funnel); a drop tower has a plain round shaft
  const Rh = spiral ? Math.max(C * 0.55, D * 1.9) * SPIRAL_K[Math.max(1, Math.min(3, p.size || 1)) - 1] : funnel ? FUNNEL_K[Math.max(1, Math.min(4, p.size || 2)) - 1] * C : 0;
  const Ri = shaft ? D * 0.85 : Rh + D / 2 + 0.5 - gdep, Ro = shaft ? Ri + 5 : Ri + gdep + 3.2;
  // spiral / funnel: placed so the in point (0,0) heading +x is on the marble's circle;
  // drop tower: just ahead of the in point, so the marble rolls off the track into the shaft
  const towerX = shaft ? Ri - D / 2 + 2 : 0, towerY = spiral ? -Rh : funnel ? Rh : 0;
  const archH = D + 6;
  const turns = spiral ? Math.max(1, Math.min(3, p.turns || 2)) : 0;
  const pitch = Math.max(D * 1.9, D + 10);
  const segs = shaft ? Math.max(1, Math.min(8, p.segs || 3)) : 0, segH = Math.max(32, Math.round(D * 2.2));
  const rimZ = -1.5; // the tower's top, just under the lane coming in
  const fRh = D / 2 + 3, fRr = Rh + D / 2 + 3, fDepth = Math.max(D * 1.4, fRr * 0.32), fH = archH + fDepth + 8; // the funnel's sizes
  const topH = spiral ? archH + turns * pitch + D * 1.2 : shaft ? segs * segH : fH;
  const towerBase = spiral ? rimZ - topH : shaft ? -4 - topH : -2 - (fH - 8);
  // the base under the tower: from behind it to the way out, its floor tilted 1 in 20 toward the way out
  const sTower = Ro + 6, exitS = sTower + Ro + C, Lb = exitS;
  const exitX = towerX + exitS - sTower;
  const floorBase = (s) => towerBase - Math.max(0, s - 6) * 0.05;
  const half = Math.max(W / 2, Ro + 4);
  const topMod = (s, u, z, baseZ) => {
    const d = Math.hypot(s - sTower, u);
    const fl = floorBase(s) - baseZ;
    if (d < Ro + 0.6) return fl;                                                       // under the tower: the tilted plate
    const gapOut = s > sTower && Math.abs(u) < D / 2 + 2.5;                            // the way out, through the front arch
    if (d < Ro + 3.4) return gapOut ? z : fl + (s < sTower ? 4 : 0) + 3;               // the ring that holds the tower
    if (s >= sTower && Math.abs(u) <= W / 2) return z;                                // the lane out
    return fl;                                                                         // a plain plate round the rest
  };
  let minF = Infinity; for (let i = 0; i <= 40; i++) minF = Math.min(minF, floorBase((Lb * i) / 40));
  const baseZ = minF - f;
  const bus = uSamples(dm, -half, half, [[0]], [Ro + 0.6, -(Ro + 0.6), Ro + 3.4, -(Ro + 3.4), D / 2 + 2.5, -(D / 2 + 2.5)]);
  const bmesh = sweptBlock({ path: { L: Lb, at: (s) => [s - sTower, 0, 1, 0] }, ss: sampleS(Lb, 2), us: bus, top: (s, u) => topMod(s, u, floorBase(s) - baseZ + laneField(dm, [0], u, wallH), baseZ), z0: baseZ });
  const NAMES = { spiral: ["Spiral base", "Spiral tube"], vortex: ["Funnel base", "Funnel bowl"], droptower: ["Tower base", "Tower section"] };
  res.parts.push({ name: NAMES[type][0], kind: "track", mesh: transformMesh(bmesh, new THREE.Matrix4().makeTranslation(towerX, towerY, 0)), print: new THREE.Matrix4() });
  res.outs.push({ x: exitX, y: towerY, h: 0, z: floorBase(Lb) });
  res.base = baseZ;
  // the tower
  const ent = Math.atan2(0 - towerY, 0 - towerX); // where the marble comes in
  const angD = (a, b) => Math.abs(((a - b + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
  const notch = (th) => Math.max(0, D + 6 - Math.max(0, angD(th, ent) * Ro - (D / 2 + 3)));
  // three pointed (45°) arches round the bottom, the first one facing the way out
  const arches = (th, r = Ro) => { let z = 0; for (let k = 0; k < 3; k++) { const dth = th - k * (Math.PI * 2 / 3); if (Math.cos(dth) <= 0) continue; z = Math.max(z, archH - Math.abs(r * Math.sin(dth)) * (k ? 1 : 0.62)); } return Math.max(0, z); };
  const place = (z) => new THREE.Matrix4().makeTranslation(towerX, towerY, towerBase + z);
  let path;
  if (spiral) {
    const H = topH, sgn = -1, thTop = ent, zTop = H - D * 0.6;
    const zc = (th) => { let dth = sgn * (th - thTop); dth = ((dth % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2); return zTop - (dth / (Math.PI * 2)) * pitch; };
    const rIn = (th, z) => {
      let best = 0;
      for (let k = -1; k <= turns + 1; k++) {
        const c = zc(th) - k * pitch;
        if (c < archH + D * 0.4 || c > zTop + 0.01) continue;
        const dz = z - c;
        let dep = 0;
        if (dz >= 0) dep = Math.max(0, gdep - dz);                       // 45° above (no overhang)
        else { const q = rg * rg - dz * dz; dep = q > 0 ? Math.max(0, Math.sqrt(q) - (rg - gdep)) : 0; }
        best = Math.max(best, dep);
      }
      return Ri + best;
    };
    res.parts.push({ name: NAMES[type][1], kind: "tower", mesh: carvedTube({ Ro, rIn, zb: arches, zt: (th) => H - notch(th) * 0.6, nθ: Math.max(160, Math.round(Ro * 3)), nz: Math.ceil(H / 0.7) }), place: place(0), print: new THREE.Matrix4() });
    path = [];
    const n = Math.ceil(turns * 72);
    for (let i = 0; i <= n; i++) { const th = thTop + sgn * (i / 72) * Math.PI * 2, z = zTop - (i / 72) * pitch; path.push([towerX + Rh * Math.cos(th), towerY + Rh * Math.sin(th), z + towerBase + D / 2 - gdep * 0.2]); }
  } else if (funnel) {
    const rh = fRh, Rr = fRr, depth = fDepth, H = fH;
    const bowl = (r) => (r <= rh ? 0 : Math.pow((r - rh) / (Rr - rh), 0.55)); // 0 at the hole … 1 at the rim
    const top = (th, r) => (r > Rr ? H - notch(th) * 0.9 : H - 8 - depth * (1 - bowl(r)));
    const nθ = Math.max(120, Math.round(Ro * 1.6));
    const ss = Array.from({ length: nθ }, (_, i) => (i / nθ) * Math.PI * 2);
    const us = []; for (let r = rh; r <= Ro + 1e-9; r += Ro > 90 ? 1.8 : 1.2) us.push(+r.toFixed(3)); if (us[us.length - 1] < Ro) us.push(Ro);
    us.push(Rr - 0.05, Rr + 0.05); us.sort((a, b) => a - b);
    res.parts.push({ name: NAMES[type][1], kind: "tower", mesh: polarBlock({ ss, rs: us, top, bot: (th, r) => Math.min(arches(th, r), top(th, r) - 2) }), place: place(0), print: new THREE.Matrix4() });
    path = [];
    const laps = Math.round(2 + Rh / C), n = laps * 72;
    for (let i = 0; i <= n; i++) { const t = i / n, th = ent + (i / 72) * Math.PI * 2, r = Rh - (Rh - rh * 0.6) * Math.pow(t, 1.6); path.push([towerX + r * Math.cos(th), towerY + r * Math.sin(th), towerBase + (H - 8 - depth * (1 - bowl(Math.max(rh, r)))) + D / 2]); }
    res.funnel = { laps };
  } else {
    // the drop tower: round sections that stack, each with a tongue on top and a socket underneath
    const tongue = 4, tw = 2.2;
    for (let k = 0; k < segs; k++) {
      const bottom = k === 0, topSeg = k === segs - 1;
      const rIn = (th, z) => (bottom ? Ri : Ri + Math.max(0, tw + CLR - Math.max(0, z - tongue - 0.4)));
      const zt = topSeg ? (th) => segH - notch(th) * 0.8 : () => segH;
      const parts = [carvedTube({ Ro, rIn, zb: bottom ? arches : () => 0, zt, nθ: 64, nz: bottom ? 40 : 16 })];
      if (!topSeg) parts.push(transformMesh(extruded(circlePts(Ri + tw, 64), [circlePts(Ri, 64)], tongue), new THREE.Matrix4().makeTranslation(0, 0, segH - 0.5)));
      res.parts.push({ name: `${NAMES[type][1]} ${k + 1} of ${segs}`, kind: "tower", mesh: joinMeshes(parts), place: place(k * segH), print: new THREE.Matrix4() });
    }
    path = [[towerX - Ri + D / 2 + 0.5, 0, D / 2 - 1]];
  }
  // fall to the base, then roll out (a thud where it lands)
  const last = path[path.length - 1], zb = floorBase(sTower) + D / 2;
  const pts = [[0, 0, D / 2], ...path, [last[0], last[1], zb + 0.5]];
  let len = 0; for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]);
  for (let i = 1; i <= 20; i++) { const t = i / 20; pts.push([last[0] + (exitX - last[0]) * t, last[1] + (towerY - last[1]) * t, floorBase(sTower + (Lb - sTower) * t) + D / 2]); }
  res.routes.push({ from: 0, to: 0, lanes: [pts], events: [{ s: len - 0.2, type: "thud" }] });
  res.L = 1;
  res.seats.push({ x: exitX, y: towerY, h: 0, z: baseZ, end: "out", u0: -half, u1: half }, { x: towerX - sTower, y: towerY, h: 0, z: baseZ, end: "in", u0: -half, u1: half });
  res.drop = true; // the track before it ends in the air over the rim
  res.towerR = shaft ? Ro - towerX + 2 : Math.sqrt(Math.max(0, Ro * Ro - Rh * Rh)) + 2;
  return res;
}
// an open arc of a carved tube (θ0 … θ1), with flat ends
export function arcTube({ Ro, rIn, zb, zt, th0, th1, nθ = 120, nz = 60 }) {
  const V = [], I = [], inn = [], out = [];
  for (let i = 0; i <= nθ; i++) {
    const th = th0 + ((th1 - th0) * i) / nθ, c = Math.cos(th), s = Math.sin(th);
    const z0 = zb(th), z1 = zt(th), ir = [], or = [];
    for (let k = 0; k <= nz; k++) {
      const z = z0 + ((z1 - z0) * k) / nz, r = Math.min(Ro - 1.2, rIn(th, z));
      ir.push(V.length / 3); V.push(r * c, r * s, z);
      or.push(V.length / 3); V.push(Ro * c, Ro * s, z);
    }
    inn.push(ir); out.push(or);
  }
  const quad = (a, b, c, d) => { I.push(a, b, c, a, c, d); };
  for (let i = 0; i < nθ; i++) {
    const i2 = i + 1;
    for (let k = 0; k < nz; k++) {
      quad(out[i][k], out[i2][k], out[i2][k + 1], out[i][k + 1]);
      quad(inn[i][k], inn[i][k + 1], inn[i2][k + 1], inn[i2][k]);
    }
    quad(inn[i][0], inn[i2][0], out[i2][0], out[i][0]);
    quad(inn[i][nz], out[i][nz], out[i2][nz], inn[i2][nz]);
  }
  for (let k = 0; k < nz; k++) {
    quad(inn[0][k], out[0][k], out[0][k + 1], inn[0][k + 1]);
    quad(inn[nθ][k], inn[nθ][k + 1], out[nθ][k + 1], out[nθ][k]);
  }
  return { V: new Float32Array(V), I: new Uint32Array(I) };
}

// ------------------------------------------------------------------ the loop-the-loop
// A steep (45°) run-in, the bottom of the loop carved into the base, and the loop itself: a
// band with a groove that moves sideways as it goes round (so the marble comes down beside the
// way it went in). The band is printed in two halves lying flat, each with 45° sides inside.
function loopPiece(dm, p, res) {
  const { C, W, f, wallH, D, N, side } = dm;
  const big = p.size === 2;
  const Rl = (big ? 3.2 : 2.4) * D;          // the marble's centre goes round this circle
  const Rf = Rl + D / 2 + 0.5;               // the groove's floor
  const Ro = Rf + 3.5;                       // the band's outside
  const Dl = 2.4 * D + 2;                    // how far sideways the marble moves going round
  const a45 = Math.PI / 4, beta = (15 * Math.PI) / 180;
  const Hr = 3.4 * Rl;                       // the run-in's drop: enough speed to go round
  const xA = Hr - (Rl + D / 2) * (1 - Math.cos(a45));
  const xc = xA + (Rl + D / 2) * Math.sin(a45), zc = -xA + (Rl + D / 2) * Math.cos(a45);
  const Rb = Rl + D / 2;                     // the lane bottom's circle in the base
  const xE = xc + Rb * Math.sin(beta), zE = zc - Rb * Math.cos(beta), Le = C * 0.6;
  const xS = xE + Le, L = xS + C * 1.3;
  const floor = (s) => {
    if (s <= xA) return -s;
    if (s <= xE) { const d = s - xc; return zc - Math.sqrt(Math.max(0, Rb * Rb - d * d)); }
    if (s <= xS) { const t = s - xE; return zE + Math.tan(beta) * t - ((Math.tan(beta) + 0.03) * t * t) / (2 * Le); }
    return zE + Math.tan(beta) * Le - ((Math.tan(beta) + 0.03) * Le) / 2 - 0.03 * (s - xS);
  };
  // which way round, and how far sideways, at θ (θ = −90° at the bottom, going up the front)
  const tOf = (th) => (th + Math.PI / 2) / (Math.PI * 2);
  const thBack = (s) => 2 * Math.PI - Math.acos(Math.max(-1, Math.min(1, (s - xc) / Rb))); // back of the loop, near the bottom
  const exitY = (s) => {
    if (s < xc) return Dl * tOf(thBack(s));
    if (s <= xS + C * 0.15) return Dl;
    return Dl * (1 - smooth((s - xS - C * 0.15) / C));
  };
  const cs = (s) => { const l = []; if (s <= xE) l.push(0); if (s >= xA) l.push(exitY(s)); return l.length ? l : [0]; };
  // the band, in its own frame (z across it); the groove moves from near the top edge to near the bottom
  const gd2 = D * 0.4, wall = 3, inW = Rl - 0.3 * D;
  const Wb = wall + gd2 + D / 2 + 0.5 + Dl + D / 2 + 0.5 + gd2 + wall;
  const gStart = Wb - wall - gd2 - D / 2 - 0.5;
  const g = (th) => gStart - Dl * tOf(th);
  const rIn = (th, z) => {
    const dz = Math.abs(z - g(th)), hw = D / 2 + 0.5;
    let r = dz <= hw ? Rf : Math.max(Rf - gd2, Rf - (dz - hw));      // the groove, 45° sides
    const e = Math.min(z, Wb - z);                                      // the side walls, 45° inside
    if (e < wall + (Rf - gd2 - inW)) r = Math.min(r, Math.max(inW, Rf - gd2 - (wall + (Rf - gd2 - inW) - e)));
    return r;
  };
  // the halves: the front (going up) leaves room for the way out underneath; the back (coming down) for the way in
  const thA0 = -Math.PI / 2 + beta, thMid = Math.PI / 2, thB1 = Math.PI * 2 - Math.PI / 2 - a45;
  const vacOut = gStart - (Dl - D / 2 - 2);   // front: nothing at or below this z near the bottom
  const vacIn = gStart - D / 2 - 1;           // back: nothing at or above this z near the bottom
  const zbA = (th) => (th < (-20 * Math.PI) / 180 ? vacOut : 0);
  const ztB = (th) => (th > (150 * Math.PI) / 180 ? vacIn : Wb);
  const nθ = Math.round(Rl * 1.2), nz = Math.round(Wb / 0.8);
  const arcA = arcTube({ Ro, rIn, zb: zbA, zt: () => Wb, th0: thA0, th1: thMid, nθ, nz });
  const arcB = arcTube({ Ro, rIn, zb: () => 0, zt: ztB, th0: thMid, th1: thB1, nθ: Math.round(nθ * 0.8), nz });
  const place = new THREE.Matrix4().set(1, 0, 0, xc, 0, 0, -1, gStart, 0, 1, 0, zc, 0, 0, 0, 1);
  // is the band above this spot of the base (so the base keeps under it)?
  const bandAt = (s, u) => {
    const d = s - xc; if (Math.abs(d) >= Ro + 1) return false;
    const th = -Math.PI / 2 + Math.asin(Math.max(-1, Math.min(1, d / Ro)));
    const z = gStart - u;
    const inA = th >= thA0 - 0.05 && z >= zbA(th) - 1 && z <= Wb + 1;
    const thb = th + Math.PI * 2;
    const inB = thb <= thB1 + 0.05 && thb >= thMid && z >= -1 && z <= ztB(thb) + 1;
    return inA || inB;
  };
  const saddle = (s) => zc - Math.sqrt(Math.max(0, Ro * Ro - (s - xc) * (s - xc))) - 0.4;
  const u0 = -W / 2, u1 = Dl + W / 2;
  const path = linePath(L);
  let minF = Infinity; for (let i = 0; i <= 200; i++) minF = Math.min(minF, floor((L * i) / 200));
  const base = minF - f;
  const bot = (s, u) => (s < xA ? Math.max(0, floor(s) - base - 3 - 1) : 0);           // under the 45° run-in: hollow, 45° too
  const ss = sampleS(L, 2, [xA, xE, xS, xc]);
  const us = uSamples(dm, u0, u1, [[0], [Dl]], []);
  for (let v = 0; v <= Dl; v += 2) us.push(v);
  us.sort((a, b) => a - b);
  const top = (s, u) => {
    let z = floor(s) - base + laneField(dm, cs(s), u, wallH);
    if (bandAt(s, u)) z = Math.min(z, saddle(s) - base);
    return Math.max(z, bot(s, u) + 0.6);
  };
  const blk = sweptBlock({ path, ss, us: [...new Set(us.map((v) => +v.toFixed(3)))], top, bot, z0: base });
  res.parts.push({ name: "Loop base", kind: "track", mesh: blk, print: new THREE.Matrix4() });
  res.parts.push({ name: "Loop, going up", kind: "tower", mesh: arcA, place, print: new THREE.Matrix4().makeRotationX(Math.PI) });
  res.parts.push({ name: "Loop, coming down", kind: "tower", mesh: arcB, place, print: new THREE.Matrix4() });
  res.ext = [u0, u1]; res.path = path; res.L = L; res.base = base;
  res.outs.push({ x: L, y: 0, h: 0, z: floor(L) });
  // the marble's centre: down the run-in, round the loop (moving sideways), out
  const pts = [], P = (x, y, z) => pts.push([x, y, z]);
  const c225 = [xc + Rl * Math.cos(Math.PI * 1.25), zc + Rl * Math.sin(Math.PI * 1.25)];
  P(0, 0, D / 2);
  for (let i = 1; i <= 30; i++) { const t = i / 30; P(c225[0] * t, 0, D / 2 + (c225[1] - D / 2) * t); }
  for (let i = 1; i <= 12; i++) { const th = Math.PI * 1.25 + (Math.PI * 0.25 * i) / 12; P(xc + Rl * Math.cos(th), 0, zc + Rl * Math.sin(th)); }
  const iLoop0 = pts.length - 1, nL = 180;
  for (let i = 1; i <= nL; i++) { const th = -Math.PI / 2 + (Math.PI * 2 * i) / nL; P(xc + Rl * Math.cos(th), Dl * (i / nL), zc + Rl * Math.sin(th)); }
  const iLoop1 = pts.length - 1;
  for (let x = xc + 2; x <= L + 1e-6; x += 2) P(Math.min(x, L), exitY(Math.min(x, L)), floor(Math.min(x, L)) + D / 2);
  let len = 0; const cum = [0]; for (let i = 1; i < pts.length; i++) { len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1], pts[i][2] - pts[i - 1][2]); cum.push(len); }
  res.routes.push({ from: 0, to: 0, lanes: [pts], events: [{ s: cum[iLoop0] + 1, type: "loop", s1: cum[iLoop1] - 1, sBottom: cum[iLoop0], c: [xc, zc], R: Rl }] });
  const e = [u0, u1];
  res.seats.push({ x: 0, y: 0, h: 0, z: base + bot(0, 0), end: "in", u0: e[0], u1: e[1] }, { x: L, y: 0, h: 0, z: base, end: "out", u0: e[0], u1: e[1] });
  res.loop = { xc, zc, Rl };
  return res;
}

// a ring-shaped block given in polar form: θ around, r out, top(θ, r), bottom(θ, r)
function polarBlock({ ss, rs, top, bot }) {
  const ni = ss.length, nj = rs.length, V = [], I = [], T = [], B = [];
  for (let i = 0; i < ni; i++) {
    const c = Math.cos(ss[i]), s = Math.sin(ss[i]), tr = [], br = [];
    for (let j = 0; j < nj; j++) {
      const r = rs[j];
      let zt = top(ss[i], r), zb = bot(ss[i], r);
      if (zt < zb + 0.4) zb = zt - 0.4;
      tr.push(V.length / 3); V.push(r * c, r * s, zt);
      br.push(V.length / 3); V.push(r * c, r * s, zb);
    }
    T.push(tr); B.push(br);
  }
  const quad = (a, b, c, d) => { I.push(a, b, c, a, c, d); };
  for (let i = 0; i < ni; i++) {
    const i2 = (i + 1) % ni;
    for (let j = 0; j < nj - 1; j++) {
      quad(T[i][j], T[i][j + 1], T[i2][j + 1], T[i2][j]);
      quad(B[i][j], B[i2][j], B[i2][j + 1], B[i][j + 1]);
    }
    quad(T[i][0], T[i2][0], B[i2][0], B[i][0]);
    quad(T[i][nj - 1], B[i][nj - 1], B[i2][nj - 1], T[i2][nj - 1]);
  }
  return { V: new Float32Array(V), I: new Uint32Array(I) };
}

// ------------------------------------------------------------------ supports
// A support is a roller-coaster style pole: a flat frame (with diamond windows, which print without
// supports) standing on a foot, with a cradle on top that the track end(s) sit in. It is made of a
// few overlapping solid prisms (slicers join them). Built in the joint's frame: x along the track,
// y across it, z up from the floor. seats: [{ s: -1 (track on the −x side) | 1 (+x side) | 0 (both),
// z (the track's underside), u0, u1 (the track's width there) }]. Poles taller than the printer are
// cut into sections that slot together (a tongue on top of each, a slot under the next).
const SUP = { T: 8, wallT: 3, tray: 4, len: 14, F: 10, Fx: 16, leg: 12, tab: 6 };
const prismXZ = (pts, ua, ub) => transformMesh(extruded(pts, [], ub - ua), new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, ua, 0, 1, 0, 0, 0, 0, 0, 1));
const prismUZ = (pts, holes, xa, xb) => transformMesh(extruded(pts, holes, xb - xa), new THREE.Matrix4().set(0, 0, 1, xa, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1));
export function joinMeshes(list) {
  let nv = 0, ni = 0;
  for (const m of list) { nv += m.V.length; ni += m.I.length; }
  const V = new Float32Array(nv), I = new Uint32Array(ni);
  let ov = 0, oi = 0;
  for (const m of list) { V.set(m.V, ov); for (let k = 0; k < m.I.length; k++) I[oi + k] = m.I[k] + ov / 3; ov += m.V.length; oi += m.I.length; }
  return { V, I };
}
const dedupe = (pts) => pts.filter((p, i) => { const q = pts[(i + pts.length - 1) % pts.length]; return Math.abs(p[0] - q[0]) > 1e-6 || Math.abs(p[1] - q[1]) > 1e-6; });
// the pole's sizes, and where it is cut (heights) for a printer this tall
export function supportPlan(dm, seats, bedH) {
  const { T, wallT, tray, len } = SUP;
  const side = (k) => seats.filter((q) => q.s === k || q.s === 0);
  const zOf = (k) => { const l = side(k); return l.length ? Math.min(...l.map((q) => q.z)) : Math.min(...seats.map((q) => q.z)); };
  const zL = zOf(-1), zR = zOf(1), zLow = Math.min(zL, zR), zHigh = Math.max(zL, zR);
  const uIn0 = Math.min(...seats.map((q) => q.u0)) - CLR, uIn1 = Math.max(...seats.map((q) => q.u1)) + CLR;
  const uO0 = uIn0 - wallT, uO1 = uIn1 + wallT;
  const up = Math.min(8, dm.wallH);
  const top = zHigh + up;
  // the frame stops under the cradle; cuts so each section fits the printer (with room for the tongue)
  const frameTop = zLow - tray - (len - T / 2) + 1;
  const maxH = Math.max(40, (bedH || 250) - 8);
  let cuts = [];
  const usable = frameTop - 20;
  for (let n = Math.ceil(top / maxH); n > 1 && n < 40; n++) {
    let step = Math.min(maxH, top / n);
    if (step * (n - 1) > usable) step = usable / (n - 1);
    if (step < 30) break;
    if (top - step * (n - 1) <= maxH) { cuts = Array.from({ length: n - 1 }, (_, k) => step * (k + 1)); break; }
  }
  return { zL, zR, zLow, zHigh, uIn0, uIn1, uO0, uO1, up, top, frameTop, cuts, T, len, tray, wallT };
}
// the sections of a pole, each a closed mesh standing on z = 0 (in print position) plus where it goes
export function supportMeshes(dm, seats, bedH) {
  const P = supportPlan(dm, seats, bedH);
  const { T, tray, len, F, Fx, leg, tab } = SUP;
  const { zL, zR, uIn0, uIn1, uO0, uO1, up, top, cuts } = P;
  const bands = [0, ...cuts, top];
  const out = [];
  const frameTop = Math.max(P.frameTop, 2);
  const foot = Math.min(F, Math.max(2, (uO1 - uO0) * 0.25));
  for (let k = 0; k < bands.length - 1; k++) {
    const z0 = bands[k], z1 = bands[k + 1], parts = [];
    const first = k === 0, last = k === bands.length - 2;
    // the frame: across the track, 8 mm thick, between z0 and min(z1, frameTop)
    const fz1 = Math.min(z1, frameTop + 0.01);
    if (fz1 > z0 + 1) {
      const ft = first ? Math.min(foot, Math.max(0, fz1 - 4)) : 0;
      const pts = [];
      // bottom edge (with slots under the legs for the tongue of the section below)
      if (first && ft > 0) pts.push([uO0 - ft, 0], [uO1 + ft, 0], [uO1 + ft, 2], [uO1, 2 + ft]);
      else {
        pts.push([uO0, z0]);
        if (!first) { const c0 = uO0 + leg / 2, c1 = uO1 - leg / 2, hw = tab / 2 + CLR; pts.push([c0 - hw, z0], [c0 - hw, z0 + tab + 0.6], [c0 + hw, z0 + tab + 0.6], [c0 + hw, z0], [c1 - hw, z0], [c1 - hw, z0 + tab + 0.6], [c1 + hw, z0 + tab + 0.6], [c1 + hw, z0]); }
        pts.push([uO1, z0]);
      }
      // top edge (with a tongue on each leg if a section goes on top)
      const cutTop = fz1 < frameTop;
      if (cutTop) { const c0 = uO0 + leg / 2, c1 = uO1 - leg / 2, hw = tab / 2; pts.push([uO1, fz1], [c1 + hw, fz1], [c1 + hw, fz1 + tab], [c1 - hw, fz1 + tab], [c1 - hw, fz1], [c0 + hw, fz1], [c0 + hw, fz1 + tab], [c0 - hw, fz1 + tab], [c0 - hw, fz1], [uO0, fz1]); }
      else pts.push([uO1, fz1], [uO0, fz1]);
      if (first && ft > 0) pts.push([uO0, 2 + ft], [uO0 - ft, 2]);
      // diamond windows between the legs
      const holes = [], wIn = uO1 - uO0 - 2 * leg;
      if (wIn > 14) {
        const dd = Math.min(wIn, 70), hz0 = z0 + (first ? 2 + foot + leg : tab + 0.6 + leg), hz1 = fz1 - leg;
        const nAcross = Math.max(1, Math.floor(wIn / dd)), step = wIn / nAcross;
        for (let a = 0; a < nAcross; a++) {
          const cu = uO0 + leg + step * (a + 0.5), r = Math.min(step, dd) / 2 - 1;
          if (r < 6) continue;
          for (let zc = hz0 + r; zc + r <= hz1; zc += 2 * r + leg * 0.8) holes.push([[cu, zc - r], [cu + r, zc], [cu, zc + r], [cu - r, zc]]);
        }
      }
      parts.push(prismUZ(dedupe(pts), holes, -T / 2, T / 2));
    }
    // the foot: along the track, so the pole stands on its own
    if (first) parts.push(prismXZ([[-Fx, 0], [Fx, 0], [Fx, 2], [T / 2, 2 + Fx - T / 2], [-T / 2, 2 + Fx - T / 2], [-Fx, 2]], uO0 - foot, uO1 + foot));
    // the cradle on top: a tray (45° underneath) and walls each side
    if (last) {
      const ch = (zs) => Math.max(z0 + 0.5, zs - tray - (len - T / 2));
      const tr = dedupe([[-len, zL], [0, zL], [0, zR], [len, zR], [len, Math.max(z0 + 0.5, zR - tray)], [T / 2, ch(zR)], [-T / 2, ch(zL)], [-len, Math.max(z0 + 0.5, zL - tray)]]);
      parts.push(prismXZ(tr, uO0, uO1));
      const wt = P.zHigh + up;
      const wl = dedupe([[-len, wt], [len, wt], [len, Math.max(z0 + 0.5, zR - tray)], [T / 2, ch(zR)], [-T / 2, ch(zL)], [-len, Math.max(z0 + 0.5, zL - tray)]]);
      // the walls, with the track's own shape notched out where it sits lower
      parts.push(prismXZ(wl.slice().reverse(), uO0, uIn0), prismXZ(wl.slice().reverse(), uIn1, uO1));
      // dividers between tracks side by side (e.g. after a switch)
      const ss = [...seats].sort((a, b) => a.u0 - b.u0);
      for (let q = 0; q + 1 < ss.length; q++) { const a = ss[q].u1 + CLR, b = ss[q + 1].u0 - CLR; if (b - a > 3) parts.push(prismXZ(wl.slice().reverse(), a, b)); }
    }
    // clip to the band and stand it on the floor
    const m = joinMeshes(parts.map((pm) => clipZ(pm, first ? -1 : z0 - 0.001, last ? Infinity : z1 + tab + 0.01)));
    out.push({ mesh: transformMesh(m, new THREE.Matrix4().makeTranslation(0, 0, -z0)), z0, z1, section: k, of: bands.length - 1 });
  }
  return out;
}
// prisms are already within their band (each part is made for its band); only guards rounding
function clipZ(m) { return m; }
// the cradle alone (for the parts list): sizes for the side panel
export function supportSize(dm, seats) { const P = supportPlan(dm, seats, 1e9); return { w: P.uO1 - P.uO0, h: P.top }; }

// ------------------------------------------------------------------ cutting long parts to fit the bed
// a track part longer than the bed is rebuilt in sections (cut across, square to its length) with a
// clip under each cut
export function fitsBed(m, bed) {
  const b = meshBox(m), w = b.max.x - b.min.x, d = b.max.y - b.min.y, h = b.max.z - b.min.z;
  const margin = 6;
  const fit = (W0, D0) => W0 <= bed.w - margin && D0 <= bed.d - margin;
  if (h > bed.h - 2) return false;
  if (fit(w, d) || fit(d, w)) return true;
  // turned to fit diagonally
  for (let a = 5; a < 90; a += 5) {
    const r = (a * Math.PI) / 180, c = Math.cos(r), s = Math.sin(r);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i < m.V.length; i += 3) { const x = m.V[i] * c - m.V[i + 1] * s, y = m.V[i] * s + m.V[i + 1] * c; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    if (fit(x1 - x0, y1 - y0)) return a;
  }
  return false;
}
// a piece's track part cut into sections that each fit the bed (rebuilt, so every section is a
// closed solid with square ends); null if it fits already or can't be cut (towers)
export function sectionsToFit(run, pc, bed, maxLen) {
  const g = pieceGeom(run, pc), m = g.parts[0].mesh;
  const box = meshBox(m), long = Math.max(box.max.x - box.min.x, box.max.y - box.min.y);
  if (fitsBed(m, bed) !== false && !(maxLen && long > maxLen + 0.5)) return null;
  if (g.drop || !(g.L > 1)) return { cant: true };
  for (let n = 2; n <= 12; n++) {
    const cuts = Array.from({ length: n + 1 }, (_, k) => (g.L * k) / n);
    const secs = [];
    let ok = true;
    for (let k = 0; k < n && ok; k++) {
      const sg = pieceGeom(run, { type: pc.type, p: { ...pc.p, _sec: [cuts[k], cuts[k + 1]] } });
      const mm = sg.parts[0].mesh, bb = meshBox(mm);
      if (fitsBed(mm, bed) === false || (maxLen && Math.max(bb.max.x - bb.min.x, bb.max.y - bb.min.y) > maxLen + 0.5)) ok = false;
      secs.push({ mesh: mm, a: cuts[k], b: cuts[k + 1] });
    }
    if (ok) return { secs, cuts: cuts.slice(1, -1), L: g.L };
  }
  return { cant: true };
}
// where along a piece's (first) route the cut at s is: position and heading in the piece's frame
export function pathPointAt(run, pc, s) {
  const g = pieceGeom(run, pc);
  return g.path ? g.path.at(s) : null;
}

// ------------------------------------------------------------------ signs
// A sign on a post: one flat part (the board and its post, with the words or picture raised 1 mm
// on its face), printed lying flat, that stands in a little stand with a slot.
export const SIGN_SIZES = [[60, 34], [80, 46], [110, 62]];
const PLATE_T = 3, RELIEF = 1, POST_W = 8;
function nestRings(rings) {
  const depth = rings.map((c, i) => rings.reduce((n, o, j) => (j !== i && o.length > 2 && pointInPoly(c[0], o) ? n + 1 : n), 0));
  const shapes = [];
  rings.forEach((c, i) => { if (depth[i] % 2 === 0) shapes.push({ outer: c, holes: [], d: depth[i] }); });
  rings.forEach((c, i) => {
    if (depth[i] % 2 === 0) return;
    let best = null;
    for (const s of shapes) if (s.d === depth[i] - 1 && pointInPoly(c[0], s.outer) && (!best || Math.abs(polyArea(s.outer)) < Math.abs(polyArea(best.outer)))) best = s;
    if (best) best.holes.push(c);
  });
  return shapes;
}
// shapes fitted into a box (keeping their proportions), as raised meshes
function fitShapes(shapes, box, h) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const s of shapes) for (const [x, y] of s.outer) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  if (!isFinite(x0)) return [];
  const k = Math.min((box[2] - box[0]) / Math.max(1e-6, x1 - x0), (box[3] - box[1]) / Math.max(1e-6, y1 - y0));
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, bx = (box[0] + box[2]) / 2, by = (box[1] + box[3]) / 2;
  const T = (r) => dedupe(r.map(([x, y]) => [+(bx + (x - cx) * k).toFixed(4), +(by + (y - cy) * k).toFixed(4)]));
  const out = [];
  for (const s of shapes) {
    const o = T(s.outer);
    if (Math.abs(polyArea(o)) < 0.3) continue;
    try { out.push(extruded(o, s.holes.map(T).filter((hh) => Math.abs(polyArea(hh)) > 0.05), h)); } catch (e) { /* a shape that won't fill: left out */ }
  }
  return out;
}
export function signParts(sign) {
  const [bw, bh] = SIGN_SIZES[Math.max(0, Math.min(2, (sign.size || 2) - 1))];
  const postH = Math.max(30, Math.min(250, sign.postH || 80)), r = 4;
  // the board and its post, one outline
  const o = [[-POST_W / 2, 0], [POST_W / 2, 0], [POST_W / 2, postH]];
  const arc = (cx, cy, a0) => { for (let i = 0; i <= 6; i++) { const a = a0 + (i / 6) * (Math.PI / 2); o.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); } };
  arc(bw / 2 - r, postH + r, -Math.PI / 2); arc(bw / 2 - r, postH + bh - r, 0); arc(-bw / 2 + r, postH + bh - r, Math.PI / 2); arc(-bw / 2 + r, postH + r, Math.PI);
  o.push([-POST_W / 2, postH]);
  const parts = [extruded(o, [], PLATE_T)];
  // what's on it
  const m = 4, box = [-bw / 2 + m, postH + m, bw / 2 - m, postH + bh - m];
  const hasPic = sign.pic && sign.pic.rings && sign.pic.rings.length, text = String(sign.text || "").trim();
  const split = hasPic && text ? box[1] + (box[3] - box[1]) * 0.38 : null;
  const relief = [];
  if (hasPic) relief.push(...fitShapes(nestRings(sign.pic.rings), split ? [box[0], split + 1.5, box[2], box[3]] : box, RELIEF));
  if (text) {
    const lines = text.split(/\n/).slice(0, 3).filter((l) => l.trim());
    const shapes = [];
    lines.forEach((l, i) => { for (const s of textShapes({ str: l, size: 10, x: 0, y: -i * 15, font: sign.font || "sans" })) shapes.push(s); });
    relief.push(...fitShapes(shapes, split ? [box[0], box[1], box[2], split - 1.5] : box, RELIEF));
  }
  const reliefMesh = relief.length ? transformMesh(joinMeshes(relief), new THREE.Matrix4().makeTranslation(0, 0, PLATE_T - 0.02)) : null;
  const plate = joinMeshes(reliefMesh ? [parts[0], reliefMesh] : parts);
  // the stand: a block with a slot the post pushes into
  const L = 40, wB = 26, hB = 14, sl = POST_W / 2 + CLR, st = PLATE_T / 2 + CLR;
  const base = sweptBlock({ path: { L, at: (s) => [s - L / 2, 0, 1, 0] }, ss: [0, 3, L / 2 - sl - 0.01, L / 2 - sl + 0.01, L / 2 + sl - 0.01, L / 2 + sl + 0.01, L - 3, L], us: [-wB / 2, -st - 0.01, -st + 0.01, st - 0.01, st + 0.01, wB / 2], top: (s, u) => (Math.abs(s - L / 2) < sl - 1e-6 && Math.abs(u) < st - 1e-6 ? 3 : hB) });
  return { plate, plateOnly: parts[0], relief: reliefMesh, base, postH, bw, bh, slotZ: 3, T: PLATE_T };
}

// ------------------------------------------------------------------ the crowd and the podium
// A grandstand: rows of seats stepping up away from the track, each seat a cup a spare marble
// sits in (the audience). A podium: 2nd, 1st, 3rd blocks with a cup on top and the number raised
// beside it. Both are height fields with flat bottoms (cups face up), so they print as they stand.
export function standParts(dm, d) {
  const { D } = dm, R = D / 2;
  const rows = Math.max(1, Math.min(4, d.rows || 3)), seats = Math.max(2, Math.min(12, d.seats || 6));
  const sp = D + 5, rd = D + 6, rh = D * 0.6 + 4, Ls = seats * sp + 6, Dp = rows * rd + 4;
  const dr = D * 0.38, cupD = R - Math.sqrt(R * R - dr * dr);
  const seatPos = [];
  for (let r = 0; r < rows; r++) for (let k = 0; k < seats; k++) seatPos.push([-Ls / 2 + 3 + (k + 0.5) * sp, 2 + r * rd + rd / 2, 3 + (r + 1) * rh]);
  const top = (s, u) => {
    const x = s - Ls / 2;
    if (u > rows * rd + 2) return 3 + rows * rh + D * 0.5;                      // the back rail
    const r = Math.max(0, Math.min(rows - 1, Math.floor((u - 2) / rd)));
    let z = 3 + (r + 1) * rh;
    const k = Math.floor((x + Ls / 2 - 3) / sp);
    if (k >= 0 && k < seats) { const cx = -Ls / 2 + 3 + (k + 0.5) * sp, cy = 2 + r * rd + rd / 2, dd = Math.hypot(x - cx, u - cy); if (dd < dr) z -= Math.sqrt(R * R - dd * dd) - Math.sqrt(R * R - dr * dr); }
    return z;
  };
  const ss = new Set([0, Ls]); for (let v = 0; v <= Ls; v += 1) ss.add(+v.toFixed(3));
  const us = new Set([0, Dp]); for (let v = 0; v <= Dp; v += 1) us.add(+v.toFixed(3));
  for (let r = 0; r <= rows; r++) { us.add(+(2 + r * rd - 0.02).toFixed(3)); us.add(+(2 + r * rd + 0.02).toFixed(3)); }
  const mesh = sweptBlock({ path: { L: Ls, at: (s) => [s - Ls / 2, 0, 1, 0] }, ss: [...ss].sort((a, b) => a - b), us: [...us].filter((v) => v >= 0 && v <= Dp).sort((a, b) => a - b), top });
  return { mesh, seats: seatPos.map(([x, y, z]) => [x, y, z - cupD + R]), w: Ls, d: Dp };
}
export function podiumParts(dm) {
  const { D } = dm, R = D / 2;
  const bw = D + 14, dp = D + 18, H = [D * 2 + 3, D * 3 + 3, D * 1.3 + 3]; // 2nd, 1st, 3rd
  const dr = D * 0.38, cupD = R - Math.sqrt(R * R - dr * dr), cy = dp - D * 0.5 - 4;
  const blockAt = (x) => (x < -bw / 2 ? 0 : x <= bw / 2 ? 1 : 2);
  const top = (s, u) => {
    const x = s - 1.5 * bw, b = blockAt(x), cx = (b - 1) * bw;
    let z = H[b];
    const dd = Math.hypot(x - cx, u - cy);
    if (dd < dr) z -= Math.sqrt(R * R - dd * dd) - Math.sqrt(R * R - dr * dr);
    return z;
  };
  const ss = new Set([0, 3 * bw, bw - 0.02, bw + 0.02, 2 * bw - 0.02, 2 * bw + 0.02]); for (let v = 0; v <= 3 * bw; v += 1) ss.add(+v.toFixed(3));
  const us = new Set([0, dp]); for (let v = 0; v <= dp; v += 1) us.add(+v.toFixed(3));
  const parts = [sweptBlock({ path: { L: 3 * bw, at: (s) => [s - 1.5 * bw, 0, 1, 0] }, ss: [...ss].sort((a, b) => a - b), us: [...us].sort((a, b) => a - b), top })];
  // the numbers, raised on top in front of the cups
  ["2", "1", "3"].forEach((n, i) => {
    const sh = textShapes({ str: n, size: 10, x: 0, y: 0, font: "sans" });
    const cx = (i - 1) * bw, box = [cx - 5, 3, cx + 5, Math.min(13, cy - dr - 2)];
    for (const m of fitShapes(sh, box, 1)) parts.push(transformMesh(m, new THREE.Matrix4().makeTranslation(0, 0, H[i] - 0.02)));
  });
  return { mesh: joinMeshes(parts), seats: [[0, cy, H[1] - cupD + R], [-bw, cy, H[0] - cupD + R], [bw, cy, H[2] - cupD + R]], w: 3 * bw, d: dp };
}
