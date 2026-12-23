// Paper honeycomb: a shape turned into thin "paper" walls around hexagon cells, like the folded
// tissue-paper honeycomb of party decorations. Pure geometry (no engine): the cells as small
// convex solids (each the space between its walls), which the engine cuts out of the shape.
//
// Two styles:
//   ball      the cells fan out from a middle point in every direction, as in a honeycomb ball:
//             the directions are a geodesic sphere's points (hexagons, and 12 pentagons), and the
//             walls between neighbours are flat, of one even thickness, reaching from the middle
//             right out through the surface
//   straight  hexagon tubes running straight through the shape along one direction (up, front
//             to back, or side to side), as in a block of expanded paper honeycomb
//   paper     folded paper, as in a paper honeycomb tree or ball: thin upright sheets fanning
//             out round the middle, each pair glued at places that take turns, so neighbouring
//             sheets bow apart into pointed openings between the glue lines (sheets: how many
//             round; fold: how far apart the glue lines are; open: how far the sheets bow)
// Settings: cell size, wall ("paper") thickness, stretch (paper honeycomb's cells are often
// longer one way), turn (the pattern turned round the up direction), a solid middle (ball), and
// where the middle sits (ball). A spine and a solid base are added by the engine.

export const HONEY_DEFAULTS = { style: "ball", axis: "z", cell: 10, wall: 0.8, stretch: 100, spin: 0, core: 0, centerH: 50, spine: 0, base: 0, sheets: 32, fold: 0, open: 100 };
export const HONEY_LIMIT = 2600;
// (the ball style: at most this many cells, so the engine has room)
export const HONEY_BALL_LIMIT = 700;

// jumpstart-3d: how finely the ball style's directions are cut; the largest f with 10 f² + 2 cells within the limit. (The JumpStart original counted
// down from size / cell one by one, which never ended on a body of a damaged, enormous size.)
const ballF = (R, s) => Math.min(Math.floor(Math.sqrt((HONEY_BALL_LIMIT - 2) / 10)), Math.max(1, Math.round((1.107 * R) / s) || 1));
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };

// The convex solid inside every plane (n·x ≥ d): its corners and faces (each face's corners in
// order, going round anticlockwise seen from outside). Null when it is empty or flat.
export function convexFromPlanes(P, eps = 1e-7, merge = 1e-4) {
  const V = [];
  const m = P.length;
  for (let i = 0; i < m; i++) for (let j = i + 1; j < m; j++) for (let k = j + 1; k < m; k++) {
    const a = P[i].n, b = P[j].n, c = P[k].n;
    const bc = cross(b, c), det = dot(a, bc);
    if (Math.abs(det) < 1e-12) continue;
    const x = mul(add(add(mul(bc, P[i].d), mul(cross(c, a), P[j].d)), mul(cross(a, b), P[k].d)), 1 / det);
    let inside = true;
    for (let q = 0; q < m; q++) if (dot(P[q].n, x) < P[q].d - eps * (1 + Math.abs(P[q].d))) { inside = false; break; }
    if (!inside) continue;
    // (corners closer than "merge" are one: tiny edges make poor solids)
    if (!V.some((v) => len(sub(v, x)) < merge)) V.push(x);
  }
  if (V.length < 4) return null;
  const F = [];
  for (const p of P) {
    const on = [];
    V.forEach((v, i) => { if (Math.abs(dot(p.n, v) - p.d) < Math.max(merge, 1e-6 * (1 + Math.abs(p.d) + len(v)))) on.push(i); });
    if (on.length < 3) continue;
    const c = mul(on.reduce((s, i) => add(s, V[i]), [0, 0, 0]), 1 / on.length);
    // outward is -n; go round anticlockwise seen from outside
    const out = mul(p.n, -1), ax = unit(Math.abs(out[0]) < 0.9 ? cross(out, [1, 0, 0]) : cross(out, [0, 1, 0])), ay = cross(out, ax);
    on.sort((i, j) => { const a = sub(V[i], c), b = sub(V[j], c); return Math.atan2(dot(a, ay), dot(a, ax)) - Math.atan2(dot(b, ay), dot(b, ax)); });
    // (a face only a sliver wide is left out: its neighbours close the solid)
    let area = 0; for (let i = 1; i + 1 < on.length; i++) area += len(cross(sub(V[on[i]], V[on[0]]), sub(V[on[i + 1]], V[on[0]]))) / 2;
    if (area < merge * merge) continue;
    F.push(on);
  }
  if (F.length < 4) return null;
  return { V, F };
}

// the points of a geodesic sphere of frequency f (every icosahedron face cut into f x f), each
// with its neighbours
export function geodesic(f) {
  const g = (1 + Math.sqrt(5)) / 2;
  const I = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map(unit);
  const T = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
  const pts = [], key = new Map(), nb = [], tris = [];
  const idx = (p) => {
    const u = unit(p), k = u.map((x) => Math.round(x * 1e6)).join(",");
    let i = key.get(k);
    if (i == null) { i = pts.length; key.set(k, i); pts.push(u); nb.push(new Set()); }
    return i;
  };
  const link = (a, b) => { if (a !== b) { nb[a].add(b); nb[b].add(a); } };
  for (const [A, B, C] of T) {
    const a = I[A], b = I[B], c = I[C];
    const at = (i, j) => add(add(mul(a, (f - i - j) / f), mul(b, i / f)), mul(c, j / f));
    const id = [];
    for (let i = 0; i <= f; i++) { id[i] = []; for (let j = 0; i + j <= f; j++) id[i][j] = idx(at(i, j)); }
    for (let i = 0; i <= f; i++) for (let j = 0; i + j <= f; j++) {
      if (i + j + 1 <= f) tris.push([id[i][j], id[i + 1][j], id[i][j + 1]]);
      if (i >= 1 && i + j + 1 <= f) tris.push([id[i][j], id[i][j + 1], id[i - 1][j + 1]]);
      if (i + 1 + j <= f) link(id[i][j], id[i + 1][j]);
      if (i + j + 1 <= f) link(id[i][j], id[i][j + 1]);
      if (i + 1 <= f && j >= 1) link(id[i][j], id[i + 1][j - 1]);
    }
  }
  return { pts, nb: nb.map((s) => [...s]), tris };
}

// the cells. bb: the shape's box { min, max }. Returns { cells: [{ V, F }], center, f, note }
export function honeyCells(o0, bb) {
  const o = { ...HONEY_DEFAULTS, ...o0 };
  if (o.style === "paper") return paperCells(o, bb);
  const w = Math.max(0.2, +o.wall || 0.8), s = Math.max(w * 3 + 0.5, +o.cell || 10), k = Math.min(3, Math.max(0.4, (+o.stretch || 100) / 100));
  const spin = ((+o.spin || 0) * Math.PI) / 180, cs = Math.cos(spin), sn = Math.sin(spin);
  const ext = [0, 1, 2].map((i) => bb.max[i] - bb.min[i]);
  const mid = [0, 1, 2].map((i) => (bb.min[i] + bb.max[i]) / 2);
  const cells = [];
  if (o.style === "straight") {
    // u, v across the tubes; a along them
    const ax = o.axis === "x" ? 0 : o.axis === "y" ? 1 : 2;
    const ui = ax === 2 ? 0 : ax === 1 ? 0 : 1, vi = ax === 2 ? 1 : 2;
    const U = [0, 0, 0], Vv = [0, 0, 0], A = [0, 0, 0]; U[ui] = 1; Vv[vi] = 1; A[ax] = 1;
    const R = s / Math.sqrt(3);
    const rowH = (s * Math.sqrt(3)) / 2 * k;
    // the box across, turned: every cell that can reach it
    const half = Math.hypot(ext[ui], ext[vi]) / 2 + 2 * s * Math.max(1, k);
    const nCol = Math.ceil(half / s) + 1, nRow = Math.ceil(half / rowH) + 1;
    if ((2 * nCol + 1) * (2 * nRow + 1) > HONEY_LIMIT * 4) throw new Error(`Paper honeycomb: cells that small would be too many for this size. Make the cells bigger (at least ${Math.ceil(s * Math.sqrt(((2 * nCol + 1) * (2 * nRow + 1)) / (HONEY_LIMIT * 4)))} mm).`);
    const a0 = bb.min[ax] - 1, a1 = bb.max[ax] + 1;
    const hexAt = [0, 1, 2, 3, 4, 5].map((i) => { const t = Math.PI / 2 + (Math.PI / 3) * i; return [R * Math.cos(t), k * R * Math.sin(t)]; });
    for (let r = -nRow; r <= nRow; r++) for (let c = -nCol; c <= nCol; c++) {
      const cu0 = c * s + (Math.abs(r) % 2 ? s / 2 : 0), cv0 = r * rowH;
      // turned round the middle
      const cu = cu0 * cs - cv0 * sn, cv = cu0 * sn + cv0 * cs;
      const P2 = hexAt.map(([x, y]) => [cu + x * cs - y * sn, cv + x * sn + y * cs]);
      // only cells over the shape's box
      const lo = [Math.min(...P2.map((p) => p[0])), Math.min(...P2.map((p) => p[1]))], hi = [Math.max(...P2.map((p) => p[0])), Math.max(...P2.map((p) => p[1]))];
      if (hi[0] < -ext[ui] / 2 - w || lo[0] > ext[ui] / 2 + w || hi[1] < -ext[vi] / 2 - w || lo[1] > ext[vi] / 2 + w) continue;
      const to3 = (p) => { const q = [0, 0, 0]; q[ui] = mid[ui] + p[0]; q[vi] = mid[vi] + p[1]; return q; };
      const planes = [];
      for (let i = 0; i < 6; i++) {
        const p = P2[i], q = P2[(i + 1) % 6];
        // inward normal of the edge (the hexagon goes round anticlockwise)
        const ex = q[0] - p[0], ey = q[1] - p[1], L = Math.hypot(ex, ey);
        const n2 = [-ey / L, ex / L], n = add(mul(U, n2[0]), mul(Vv, n2[1]));
        planes.push({ n, d: dot(n, to3(p)) + w / 2 });
      }
      planes.push({ n: A, d: a0 }, { n: mul(A, -1), d: -a1 });
      const cell = convexFromPlanes(planes);
      if (cell) cells.push(cell);
    }
    if (cells.length > HONEY_LIMIT) throw new Error(`Paper honeycomb: ${cells.length} cells is too many. Make the cells bigger.`);
    return { cells, center: mid, note: `${cells.length} hexagon tubes` };
  }
  // ball: from the middle (its height can be moved)
  const c = [mid[0], mid[1], bb.min[2] + (ext[2] * Math.min(100, Math.max(0, +o.centerH))) / 100];
  const Rref = Math.max(ext[0], ext[1], ext[2]) / 2;
  const f = ballF(Rref, s); // jumpstart-3d
  const G = geodesic(f);
  // stretched up or down, and turned
  const dir = G.pts.map((p) => { const q = unit([p[0], p[1], p[2] * k]); return [q[0] * cs - q[1] * sn, q[0] * sn + q[1] * cs, q[2]]; });
  let Rcap = 0;
  for (const x of [bb.min[0], bb.max[0]]) for (const y of [bb.min[1], bb.max[1]]) for (const z of [bb.min[2], bb.max[2]]) Rcap = Math.max(Rcap, len(sub([x, y, z], c)));
  Rcap += 2;
  const core = Math.max(0, (+o.core || 0) / 2);
  for (let i = 0; i < dir.length; i++) {
    const a = dir[i];
    const planes = G.nb[i].map((j) => { const n = unit(sub(a, dir[j])); return { n, d: w / 2 }; });
    planes.push({ n: a, d: 0 }, { n: mul(a, -1), d: -Rcap });
    // where the walls meet in the middle, the cell comes to a point with tiny faces: it is cut off
    // flat a little further out (or at the solid middle, if that is further)
    let cell = convexFromPlanes(planes);
    if (!cell) continue;
    const tip = Math.min(...cell.V.map((v) => dot(v, a)));
    planes[planes.length - 2] = { n: a, d: Math.max(core, tip + Math.max(1, 2 * w)) };
    if (planes[planes.length - 2].d > Rcap - 0.5) continue;
    cell = convexFromPlanes(planes);
    if (!cell) continue;
    cell.V = cell.V.map((v) => add(v, c));
    cells.push(cell);
  }
  return { cells, center: c, f, note: `${cells.length} cells (${cells.length - 12} hexagons and 12 pentagons)` };
}

// For a quick look while the settings change: the walls' lines where they come out on the shape.
// Rays (from, way) to be cast at the shape, and the lines between their hits: [i, j]. far: use the
// furthest hit of a ray (the ball style's rays start inside); else the nearest.
export function honeyLines(o0, bb) {
  const o = { ...HONEY_DEFAULTS, ...o0 };
  if (o.style === "paper") return paperLines(o, bb);
  const w = Math.max(0.2, +o.wall || 0.8), s = Math.max(w * 3 + 0.5, +o.cell || 10), k = Math.min(3, Math.max(0.4, (+o.stretch || 100) / 100));
  const spin = ((+o.spin || 0) * Math.PI) / 180, cs = Math.cos(spin), sn = Math.sin(spin);
  const ext = [0, 1, 2].map((i) => bb.max[i] - bb.min[i]);
  const mid = [0, 1, 2].map((i) => (bb.min[i] + bb.max[i]) / 2);
  const rays = [], lines = [];
  if (o.style === "straight") {
    const ax = o.axis === "x" ? 0 : o.axis === "y" ? 1 : 2;
    const ui = ax === 2 ? 0 : ax === 1 ? 0 : 1, vi = ax === 2 ? 1 : 2;
    const R = s / Math.sqrt(3), rowH = (s * Math.sqrt(3)) / 2 * k;
    const half = Math.hypot(ext[ui], ext[vi]) / 2 + 2 * s * Math.max(1, k);
    const nCol = Math.ceil(half / s) + 1, nRow = Math.ceil(half / rowH) + 1;
    if ((2 * nCol + 1) * (2 * nRow + 1) > HONEY_LIMIT * 4) return { rays, lines, far: false };
    const hexAt = [0, 1, 2, 3, 4, 5].map((i) => { const t = Math.PI / 2 + (Math.PI / 3) * i; return [R * Math.cos(t), k * R * Math.sin(t)]; });
    const key = new Map();
    const pt = (p, side) => {
      const kk = side + ":" + Math.round(p[0] * 1000) + "," + Math.round(p[1] * 1000);
      let i = key.get(kk);
      if (i == null) { i = rays.length; key.set(kk, i); const q = [0, 0, 0]; q[ui] = mid[ui] + p[0]; q[vi] = mid[vi] + p[1]; q[ax] = side ? bb.max[ax] + 1 : bb.min[ax] - 1; const d = [0, 0, 0]; d[ax] = side ? -1 : 1; rays.push([q, d]); }
      return i;
    };
    for (let r = -nRow; r <= nRow; r++) for (let c = -nCol; c <= nCol; c++) {
      const cu0 = c * s + (Math.abs(r) % 2 ? s / 2 : 0), cv0 = r * rowH;
      const cu = cu0 * cs - cv0 * sn, cv = cu0 * sn + cv0 * cs;
      const P2 = hexAt.map(([x, y]) => [cu + x * cs - y * sn, cv + x * sn + y * cs]);
      if (P2.every((p) => Math.abs(p[0]) > ext[ui] / 2 + s) || P2.every((p) => Math.abs(p[1]) > ext[vi] / 2 + s)) continue;
      for (const side of [0, 1]) for (let i = 0; i < 6; i++) lines.push([pt(P2[i], side), pt(P2[(i + 1) % 6], side)]);
    }
    return { rays, lines, far: false };
  }
  const c = [mid[0], mid[1], bb.min[2] + (ext[2] * Math.min(100, Math.max(0, +o.centerH))) / 100];
  const Rref = Math.max(ext[0], ext[1], ext[2]) / 2;
  const f = ballF(Rref, s); // jumpstart-3d
  const G = geodesic(f);
  const dir = G.pts.map((p) => { const q = unit([p[0], p[1], p[2] * k]); return [q[0] * cs - q[1] * sn, q[0] * sn + q[1] * cs, q[2]]; });
  // a wall corner: where three cells meet (the middle of each small triangle, as seen from the middle)
  const edgeTris = new Map();
  G.tris.forEach((t, ti) => {
    const [a, b, cc] = t.map((i) => dir[i]);
    let n = unit(cross(sub(b, a), sub(cc, a)));
    if (dot(n, add(add(a, b), cc)) < 0) n = mul(n, -1);
    rays.push([c, n]);
    for (let e = 0; e < 3; e++) { const x = t[e], y = t[(e + 1) % 3], kk = x < y ? x + "," + y : y + "," + x; const l = edgeTris.get(kk) || []; l.push(ti); edgeTris.set(kk, l); }
  });
  for (const l of edgeTris.values()) if (l.length === 2) lines.push([l[0], l[1]]);
  return { rays, lines, far: true, cells: G.pts.length };
}

// ---- folded paper
// As in a paper honeycomb tree or ball: sheets of paper stand up round the middle, each one flat
// and upright but waving from side to side as it goes out. Sheet k sits at angle
//   k·Δ + (−1)^k · (open · Δ / 2) · sin(2π (R − r) / fold)      (Δ = 360° / sheets, r out from the middle)
// so neighbours k, k+1 touch (are glued) at distances out that take turns with the next pair, and
// bow apart between, into long pointed openings. Seen from above it is the wavy cell pattern of
// pulled-open honeycomb paper; on the sides of a shape, where its surface comes in and out across
// the glue lines, the openings close to points: the look of a paper honeycomb tree. Near the
// middle the sheets crowd together into a solid spine. Every opening is a straight upright tube
// (flat upright sides), so it is cut quickly and exactly.
function paperGeom(o, bb) {
  const w = Math.max(0.2, +o.wall || 0.8);
  const N = Math.max(6, Math.min(96, Math.round(+o.sheets || 32))) & ~1; // even, so the glue alternates all round
  const mid = [(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2];
  let Rcap = 0;
  for (const x of [bb.min[0], bb.max[0]]) for (const y of [bb.min[1], bb.max[1]]) Rcap = Math.max(Rcap, Math.hypot(x - mid[0], y - mid[1]));
  Rcap += 2;
  const Rref = Math.max(bb.max[0] - bb.min[0], bb.max[1] - bb.min[1]) / 2;
  const P = +o.fold > 0 ? Math.max(2, +o.fold) : Math.max(4, Rref / 2);
  const A = Math.min(1, Math.max(0.1, (+o.open || 100) / 100));
  const spin = ((+o.spin || 0) * Math.PI) / 180;
  const D = (2 * Math.PI) / N;
  // (the outer edge is a glue-free middle of an opening for even pairs)
  const th = (k, r) => spin + k * D + (k % 2 ? -1 : 1) * (A * D / 2) * Math.sin((2 * Math.PI * (Rref - r)) / P);
  return { w, N, P, A, D, mid, Rcap, Rref, th };
}
export function paperCells(o0, bb) {
  const o = { ...HONEY_DEFAULTS, ...o0 };
  const { w, N, P, mid, Rcap, Rref, th } = paperGeom(o, bb);
  const z0 = bb.min[2] - 1, z1 = bb.max[2] + 1;
  // distances out: fine enough for the wave
  const per = Math.min(16, Math.max(6, +o.smooth || 10)); // jumpstart-3d: at most 16
  const nr = Math.min(1200, Math.max(16, Math.ceil((Rcap / P) * per * 2)));
  const rs = [...Array(nr + 1)].map((_, i) => (Rcap * i) / nr);
  const cells = [];
  for (let k = 0; k < N; k++) {
    // the two faces across the opening, as angles at distance r (the paper's half thickness taken
    // off each); the gap between them
    const lo = (r) => th(k, r) + w / 2 / Math.max(r, 1e-6), hi = (r) => th(k + 1, r) - w / 2 / Math.max(r, 1e-6);
    const gap = (r) => hi(r) - lo(r);
    const pt = (a, r) => [mid[0] + r * Math.cos(a), mid[1] + r * Math.sin(a)];
    // (the glue distances of this pair are among the distances, so none is missed)
    const ks = [];
    for (let n = -20; n < 200; n++) { const rg = Rref - P * (n + (k % 2 ? 0.75 : 0.25)); if (rg > 0 && rg < Rcap) ks.push(rg); if (Rref - P * n < -P) break; }
    const rk = [...new Set([...rs, ...ks])].filter((r) => r > 0).sort((a, b) => a - b);
    const edge = (rin, rout) => { let a = rin, b = rout; for (let it = 0; it < 40; it++) { const m = (a + b) / 2; if (gap(m) > 0) a = m; else b = m; } return (a + b) / 2; };
    let run = [];
    const flush = (closedEnd) => {
      if (run.length >= 2) {
        // the outline: up one face, back down the other (pointed where they meet)
        const r0 = run[0], r1 = run[run.length - 1];
        const ring = [];
        const startPt = run.startClosed ? [pt(lo(r0), r0)] : [pt(lo(r0), r0)];
        ring.push(...startPt);
        for (let i = 1; i < run.length; i++) ring.push(pt(lo(run[i]), run[i]));
        const endClosed = closedEnd;
        for (let i = run.length - 1; i >= 0; i--) {
          if (i === run.length - 1 && endClosed) continue; // (the point where the faces meet: once)
          if (i === 0 && run.startClosed) continue;
          ring.push(pt(hi(run[i]), run[i]));
        }
        // (no repeated corners)
        const R2 = ring.filter((p, i) => { const q = ring[(i + ring.length - 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-5; });
        if (R2.length >= 3) {
          const n = R2.length, V = [], F = [];
          for (const p of R2) V.push([p[0], p[1], z0]);
          for (const p of R2) V.push([p[0], p[1], z1]);
          // (the ring goes anticlockwise: out along the lower face, back along the upper)
          F.push([...Array(n).keys()].reverse());
          F.push([...Array(n).keys()].map((i) => n + i));
          for (let i = 0; i < n; i++) { const j = (i + 1) % n; F.push([i, j, n + j, n + i]); }
          cells.push({ V, F });
        }
      }
      run = [];
    };
    let prev = null, prevOk = false;
    for (const r of rk) {
      const ok = gap(r) > 0;
      if (ok && !prevOk) { run = []; if (prev != null) { run.push(edge(r, prev)); run.startClosed = true; } }
      if (ok) run.push(r);
      if (!ok && prevOk) { run.push(edge(prev, r)); flush(true); }
      prev = r; prevOk = ok;
    }
    if (prevOk) flush(false);
  }
  if (cells.length > HONEY_LIMIT) throw new Error(`Folded paper: ${cells.length} openings is too many. Use fewer sheets or a longer fold.`);
  return { cells, center: [mid[0], mid[1], (bb.min[2] + bb.max[2]) / 2], note: `${N} sheets of paper, ${cells.length} openings` };
}
// the quick look: each sheet's top edge, seen from above (rays straight down onto the shape)
export function paperLines(o0, bb) {
  const o = { ...HONEY_DEFAULTS, ...o0 };
  const { N, mid, Rcap, th } = paperGeom(o, bb);
  const rays = [], lines = [];
  const nr = 40;
  for (let k = 0; k < N; k++) {
    for (let i = 0; i <= nr; i++) {
      const r = (Rcap * (i + 0.5)) / (nr + 1), a = th(k, r);
      rays.push([[mid[0] + r * Math.cos(a), mid[1] + r * Math.sin(a), bb.max[2] + 1], [0, 0, -1]]);
      if (i) lines.push([rays.length - 2, rays.length - 1]);
    }
  }
  return { rays, lines, far: false };
}
