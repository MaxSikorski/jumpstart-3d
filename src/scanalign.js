// Lining scans up (Scan Studio): scans from other scanners, or a second scan of the object turned
// over, have to be moved onto each other before they are merged.
//  - Auto align: the scans' main directions are lined up (trying the ways they could be turned),
//    then fine-tuned with ICP (each point pulled to the nearest surface of the other scan, over and
//    over); the best fit wins.
//  - Three points: pick the same three spots on both scans; then fine-tuned with ICP.
// Also: normals for points, thinning, and dropping stray points.

// ------------------------------------------------------------------ a grid for nearest points
export class PointGrid {
  constructor(P, cell) {
    this.P = P; this.h = cell;
    const n = P.length / 3, map = new Map();
    for (let p = 0; p < n; p++) { const k = this.key(P[p * 3], P[p * 3 + 1], P[p * 3 + 2]); let a = map.get(k); if (!a) map.set(k, (a = [])); a.push(p); }
    this.map = map;
  }
  key(x, y, z) { const h = this.h; return Math.floor(x / h) + "," + Math.floor(y / h) + "," + Math.floor(z / h); }
  // the nearest point within `rad` cells (−1 if none)
  nearest(x, y, z, rad = 1) {
    const h = this.h, ci = Math.floor(x / h), cj = Math.floor(y / h), ck = Math.floor(z / h), P = this.P;
    let best = -1, bd = Infinity;
    for (let dk = -rad; dk <= rad; dk++) for (let dj = -rad; dj <= rad; dj++) for (let di = -rad; di <= rad; di++) {
      const a = this.map.get(ci + di + "," + (cj + dj) + "," + (ck + dk));
      if (!a) continue;
      for (const p of a) { const d = (P[p * 3] - x) ** 2 + (P[p * 3 + 1] - y) ** 2 + (P[p * 3 + 2] - z) ** 2; if (d < bd) { bd = d; best = p; } }
    }
    return best < 0 ? null : { i: best, d: Math.sqrt(bd) };
  }
  within(x, y, z, r) {
    const h = this.h, R = Math.ceil(r / h), ci = Math.floor(x / h), cj = Math.floor(y / h), ck = Math.floor(z / h), P = this.P, out = [];
    for (let dk = -R; dk <= R; dk++) for (let dj = -R; dj <= R; dj++) for (let di = -R; di <= R; di++) {
      const a = this.map.get(ci + di + "," + (cj + dj) + "," + (ck + dk));
      if (a) for (const p of a) if ((P[p * 3] - x) ** 2 + (P[p * 3 + 1] - y) ** 2 + (P[p * 3 + 2] - z) ** 2 <= r * r) out.push(p);
    }
    return out;
  }
}
function spacing(P) {
  // typical distance between neighbouring points (from the box and the count)
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], P[i + k]); mx[k] = Math.max(mx[k], P[i + k]); }
  const area = 2 * ((mx[0] - mn[0]) * (mx[1] - mn[1]) + (mx[1] - mn[1]) * (mx[2] - mn[2]) + (mx[0] - mn[0]) * (mx[2] - mn[2])) || 1;
  return Math.max(1e-3, Math.sqrt(area / (P.length / 3)));
}
// ------------------------------------------------------------------ thinning, strays, normals
export function thin(s, cell) {
  const n = s.P.length / 3, seen = new Map(), keep = [];
  for (let p = 0; p < n; p++) { const k = Math.floor(s.P[p * 3] / cell) + "," + Math.floor(s.P[p * 3 + 1] / cell) + "," + Math.floor(s.P[p * 3 + 2] / cell); if (!seen.has(k)) { seen.set(k, p); keep.push(p); } }
  return pick(s, keep);
}
export function pick(s, keep) {
  const P = new Float32Array(keep.length * 3), C = s.C ? new Uint8Array(keep.length * 3) : null, N = s.N ? new Float32Array(keep.length * 3) : null;
  keep.forEach((p, i) => { for (let k = 0; k < 3; k++) { P[i * 3 + k] = s.P[p * 3 + k]; if (C) C[i * 3 + k] = s.C[p * 3 + k]; if (N) N[i * 3 + k] = s.N[p * 3 + k]; } });
  return { ...s, P, C, N, I: null };
}
// stray points: those whose neighbours are much further away than usual
export function dropStrays(s, k = 8, sigma = 2) {
  const n = s.P.length / 3, sp = spacing(s.P), G = new PointGrid(s.P, sp * 2), md = new Float32Array(n);
  for (let p = 0; p < n; p++) {
    const near = G.within(s.P[p * 3], s.P[p * 3 + 1], s.P[p * 3 + 2], sp * 4).filter((q) => q !== p);
    if (near.length < 2) { md[p] = Infinity; continue; }
    const ds = near.map((q) => Math.hypot(s.P[q * 3] - s.P[p * 3], s.P[q * 3 + 1] - s.P[p * 3 + 1], s.P[q * 3 + 2] - s.P[p * 3 + 2])).sort((a, b) => a - b);
    md[p] = ds.slice(0, k).reduce((a, b) => a + b, 0) / Math.min(k, ds.length);
  }
  const fin = [...md].filter(isFinite), mean = fin.reduce((a, b) => a + b, 0) / (fin.length || 1), sd = Math.sqrt(fin.reduce((a, b) => a + (b - mean) ** 2, 0) / (fin.length || 1));
  const keep = []; for (let p = 0; p < n; p++) if (md[p] <= mean + sigma * sd) keep.push(p);
  return pick(s, keep);
}
// normals for a point cloud: the flattest direction of each point's neighbours, turned to face
// away from the middle (or toward `eye`, the scanner, when known)
export function pointNormals(P, eye = null) {
  const n = P.length / 3, sp = spacing(P), G = new PointGrid(P, sp * 2), N = new Float32Array(n * 3);
  let cx = 0, cy = 0, cz = 0; for (let p = 0; p < n; p++) { cx += P[p * 3]; cy += P[p * 3 + 1]; cz += P[p * 3 + 2]; } cx /= n; cy /= n; cz /= n;
  for (let p = 0; p < n; p++) {
    let nb = G.within(P[p * 3], P[p * 3 + 1], P[p * 3 + 2], sp * 3);
    if (nb.length < 5) nb = G.within(P[p * 3], P[p * 3 + 1], P[p * 3 + 2], sp * 6);
    let mx = 0, my = 0, mz = 0; for (const q of nb) { mx += P[q * 3]; my += P[q * 3 + 1]; mz += P[q * 3 + 2]; } mx /= nb.length; my /= nb.length; mz /= nb.length;
    const c = [0, 0, 0, 0, 0, 0]; // xx xy xz yy yz zz
    for (const q of nb) { const x = P[q * 3] - mx, y = P[q * 3 + 1] - my, z = P[q * 3 + 2] - mz; c[0] += x * x; c[1] += x * y; c[2] += x * z; c[3] += y * y; c[4] += y * z; c[5] += z * z; }
    const v = smallestEig(c);
    const ref = eye ? [eye[0] - P[p * 3], eye[1] - P[p * 3 + 1], eye[2] - P[p * 3 + 2]] : [P[p * 3] - cx, P[p * 3 + 1] - cy, P[p * 3 + 2] - cz];
    const s = v[0] * ref[0] + v[1] * ref[1] + v[2] * ref[2] < 0 ? -1 : 1;
    N[p * 3] = v[0] * s; N[p * 3 + 1] = v[1] * s; N[p * 3 + 2] = v[2] * s;
  }
  return N;
}
// the eigenvector of the smallest eigenvalue of a symmetric 3×3 (power iteration on the inverse
// shifted matrix would be overkill: Jacobi sweeps)
function smallestEig(c) {
  const A = [[c[0], c[1], c[2]], [c[1], c[3], c[4]], [c[2], c[4], c[5]]];
  const { vals, vecs } = jacobi(A);
  let k = 0; for (let i = 1; i < 3; i++) if (vals[i] < vals[k]) k = i;
  return [vecs[0][k], vecs[1][k], vecs[2][k]];
}
export function jacobi(A0) {
  const A = A0.map((r) => [...r]), V = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = Math.abs(A[0][1]) + Math.abs(A[0][2]) + Math.abs(A[1][2]);
    if (off < 1e-12) break;
    for (const [p, q] of [[0, 1], [0, 2], [1, 2]]) {
      if (Math.abs(A[p][q]) < 1e-15) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < 3; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < 3; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
      for (let k = 0; k < 3; k++) { const vkp = V[k][p], vkq = V[k][q]; V[k][p] = c * vkp - s * vkq; V[k][q] = s * vkp + c * vkq; }
    }
  }
  return { vals: [A[0][0], A[1][1], A[2][2]], vecs: V };
}

// ------------------------------------------------------------------ moves (4×4, column-major like three.js)
export const IDM = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
export function mulM(a, b) { const o = new Array(16).fill(0); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) for (let k = 0; k < 4; k++) o[j * 4 + i] += a[k * 4 + i] * b[j * 4 + k]; return o; }
export function applyM(M, P) {
  const out = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) { const x = P[i], y = P[i + 1], z = P[i + 2]; out[i] = M[0] * x + M[4] * y + M[8] * z + M[12]; out[i + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; out[i + 2] = M[2] * x + M[6] * y + M[10] * z + M[14]; }
  return out;
}
export function applyR(M, N) {
  if (!N) return null;
  const out = new Float32Array(N.length);
  for (let i = 0; i < N.length; i += 3) { const x = N[i], y = N[i + 1], z = N[i + 2]; out[i] = M[0] * x + M[4] * y + M[8] * z; out[i + 1] = M[1] * x + M[5] * y + M[9] * z; out[i + 2] = M[2] * x + M[6] * y + M[10] * z; }
  return out;
}
// the rigid move that best takes points A onto points B (Kabsch / Horn, by quaternion)
export function bestFit(A, B, W = null) {
  const n = A.length / 3; let ca = [0, 0, 0], cb = [0, 0, 0], ws = 0;
  for (let p = 0; p < n; p++) { const w = W ? W[p] : 1; ws += w; for (let k = 0; k < 3; k++) { ca[k] += A[p * 3 + k] * w; cb[k] += B[p * 3 + k] * w; } }
  ca = ca.map((v) => v / ws); cb = cb.map((v) => v / ws);
  const S = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let p = 0; p < n; p++) { const w = W ? W[p] : 1; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) S[i][j] += w * (A[p * 3 + i] - ca[i]) * (B[p * 3 + j] - cb[j]); }
  const [[Sxx, Sxy, Sxz], [Syx, Syy, Syz], [Szx, Szy, Szz]] = S;
  const Nm = [[Sxx + Syy + Szz, Syz - Szy, Szx - Sxz, Sxy - Syx], [Syz - Szy, Sxx - Syy - Szz, Sxy + Syx, Szx + Sxz], [Szx - Sxz, Sxy + Syx, -Sxx + Syy - Szz, Syz + Szy], [Sxy - Syx, Szx + Sxz, Syz + Szy, -Sxx - Syy + Szz]];
  // largest eigenvector of the 4×4 (power iteration with a shift)
  let q = [1, 0.01, 0.01, 0.01];
  const sh = Math.abs(Sxx) + Math.abs(Syy) + Math.abs(Szz) + Math.abs(Sxy) + Math.abs(Sxz) + Math.abs(Syz) + Math.abs(Syx) + Math.abs(Szx) + Math.abs(Szy) + 1e-9;
  for (let it = 0; it < 200; it++) { const r = [0, 1, 2, 3].map((i) => Nm[i].reduce((s, v, j) => s + v * q[j], 0) + sh * q[i]); const l = Math.hypot(...r); q = r.map((v) => v / l); }
  const [w, x, y, z] = q;
  const R = [[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]];
  const t = [0, 1, 2].map((i) => cb[i] - (R[i][0] * ca[0] + R[i][1] * ca[1] + R[i][2] * ca[2]));
  return [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, t[0], t[1], t[2], 1];
}

// ------------------------------------------------------------------ k-d tree (nearest point)
export class KDTree {
  constructor(P) {
    const n = P.length / 3;
    this.P = P; this.idx = new Uint32Array(n).map((_, i) => i);
    this.nodes = []; // [start, end, axis, split, left, right]
    this.root = this.build(0, n, 0);
  }
  build(s, e, depth) {
    const id = this.nodes.length; this.nodes.push(null);
    if (e - s <= 12) { this.nodes[id] = [s, e, -1, 0, -1, -1]; return id; }
    // split on the widest axis at the middle point
    const P = this.P, I = this.idx;
    let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (let q = s; q < e; q++) for (let k = 0; k < 3; k++) { const v = P[I[q] * 3 + k]; if (v < mn[k]) mn[k] = v; if (v > mx[k]) mx[k] = v; }
    const ax = [0, 1, 2].sort((a, b) => mx[b] - mn[b] - (mx[a] - mn[a]))[0], m = (s + e) >> 1;
    this.select(s, e - 1, m, ax);
    const split = P[I[m] * 3 + ax];
    const L = this.build(s, m, depth + 1), R = this.build(m, e, depth + 1);
    this.nodes[id] = [s, e, ax, split, L, R];
    return id;
  }
  select(l, r, k, ax) { // quickselect on the axis
    const P = this.P, I = this.idx;
    while (r > l) {
      const pv = P[I[(l + r) >> 1] * 3 + ax];
      let i = l, j = r;
      while (i <= j) { while (P[I[i] * 3 + ax] < pv) i++; while (P[I[j] * 3 + ax] > pv) j--; if (i <= j) { const t = I[i]; I[i] = I[j]; I[j] = t; i++; j--; } }
      if (k <= j) r = j; else if (k >= i) l = i; else break;
    }
  }
  nearest(x, y, z, maxD = Infinity) {
    let best = -1, bd = maxD * maxD;
    const P = this.P, I = this.idx, N = this.nodes, q = [x, y, z];
    const st = [this.root];
    while (st.length) {
      const [s, e, ax, split, L, R] = N[st.pop()];
      if (ax < 0) { for (let i = s; i < e; i++) { const p = I[i] * 3, d = (P[p] - x) ** 2 + (P[p + 1] - y) ** 2 + (P[p + 2] - z) ** 2; if (d < bd) { bd = d; best = I[i]; } } continue; }
      const diff = q[ax] - split, near = diff < 0 ? L : R, far = diff < 0 ? R : L;
      if (diff * diff < bd) st.push(far);
      st.push(near);
    }
    return best < 0 ? null : { i: best, d: Math.sqrt(bd) };
  }
}

// ------------------------------------------------------------------ ICP
// Move `src` (points) onto `dst` (points with normals dN): returns { M, rms, overlap }. Each step
// pulls points onto the other scan's surface (point to plane: slides along it freely), ignoring
// pairs further than a shrinking limit and the worst fifth, so only shared parts pull.
export function icp(src, dst, M0 = IDM(), opts = {}) {
  const sp = spacing(dst), T = opts.tree || new KDTree(dst), dN = opts.dN || null;
  const step = Math.max(1, Math.floor(src.length / 3 / (opts.samples || 3000)));
  const S = []; for (let p = 0; p < src.length / 3; p += step) S.push(src[p * 3], src[p * 3 + 1], src[p * 3 + 2]);
  const Sp = new Float32Array(S);
  let M = M0.slice(), lim = opts.start || sp * 30, rms = Infinity, overlap = 0;
  for (let it = 0; it < (opts.iters || 40); it++) {
    const cur = applyM(M, Sp), pairs = [];
    for (let p = 0; p < cur.length / 3; p++) {
      const r = T.nearest(cur[p * 3], cur[p * 3 + 1], cur[p * 3 + 2], lim);
      if (r) pairs.push([p, r.i, r.d]);
    }
    if (pairs.length < 6) break;
    // the worst fifth don't count
    pairs.sort((a, b) => a[2] - b[2]);
    const use = pairs.slice(0, Math.max(6, Math.floor(pairs.length * 0.8)));
    let e = 0; for (const u of use) e += u[2] * u[2];
    rms = Math.sqrt(e / use.length); overlap = pairs.length / (cur.length / 3);
    let D;
    if (dN) {
      // point to plane: small turn (a, b, c) and move t that best put each point on the plane
      const A = Array.from({ length: 6 }, () => new Array(6).fill(0)), g = new Array(6).fill(0);
      for (const [p, q] of use) {
        const px = cur[p * 3], py = cur[p * 3 + 1], pz = cur[p * 3 + 2], nx = dN[q * 3], ny = dN[q * 3 + 1], nz = dN[q * 3 + 2];
        const r = (px - dst[q * 3]) * nx + (py - dst[q * 3 + 1]) * ny + (pz - dst[q * 3 + 2]) * nz;
        const J = [py * nz - pz * ny, pz * nx - px * nz, px * ny - py * nx, nx, ny, nz];
        for (let i = 0; i < 6; i++) { g[i] -= J[i] * r; for (let j = 0; j < 6; j++) A[i][j] += J[i] * J[j]; }
      }
      for (let i = 0; i < 6; i++) A[i][i] += 1e-6;
      const x = solveN(A, g);
      if (!x) break;
      const [a, b, c, tx, ty, tz] = x, th = Math.hypot(a, b, c);
      const k = th > 1e-12 ? [a / th, b / th, c / th] : [1, 0, 0], co = Math.cos(th), si = Math.sin(th), v = 1 - co;
      const R = [[co + k[0] * k[0] * v, k[0] * k[1] * v - k[2] * si, k[0] * k[2] * v + k[1] * si], [k[1] * k[0] * v + k[2] * si, co + k[1] * k[1] * v, k[1] * k[2] * v - k[0] * si], [k[2] * k[0] * v - k[1] * si, k[2] * k[1] * v + k[0] * si, co + k[2] * k[2] * v]];
      D = [R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, tx, ty, tz, 1];
    } else {
      const A = [], B = [];
      for (const [p, q] of use) { A.push(cur[p * 3], cur[p * 3 + 1], cur[p * 3 + 2]); B.push(dst[q * 3], dst[q * 3 + 1], dst[q * 3 + 2]); }
      D = bestFit(new Float32Array(A), new Float32Array(B));
    }
    M = mulM(D, M);
    const moved = Math.hypot(D[12], D[13], D[14]) + Math.acos(Math.max(-1, Math.min(1, (D[0] + D[5] + D[10] - 1) / 2))) * sp * 10;
    lim = Math.max(sp * 3, Math.min(lim, rms * 3));
    if (moved < sp * 0.005 && it > 4) break;
  }
  return { M, rms, overlap };
}
function solveN(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
// main directions of a cloud: centre and axes (largest spread first)
function frameOf(P) {
  const n = P.length / 3; const c = [0, 0, 0];
  for (let p = 0; p < n; p++) for (let k = 0; k < 3; k++) c[k] += P[p * 3 + k] / n;
  const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let p = 0; p < n; p++) { const d = [P[p * 3] - c[0], P[p * 3 + 1] - c[1], P[p * 3 + 2] - c[2]]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += d[i] * d[j] / n; }
  const { vals, vecs } = jacobi(C);
  const ord = [0, 1, 2].sort((a, b) => vals[b] - vals[a]);
  return { c, ax: ord.map((k) => [vecs[0][k], vecs[1][k], vecs[2][k]]) };
}
// Auto align: try the ways the main directions could match (and turns round the longest one),
// fine-tune each with ICP, keep the best (most overlap, then least error)
export function autoAlign(src, dst, opts = {}) {
  const A = frameOf(src), B = frameOf(dst);
  const flips = [[1, 1, 1], [-1, -1, 1], [-1, 1, -1], [1, -1, -1]];
  let best = null;
  const cands = [];
  const tree = new KDTree(dst), dN = opts.dN || pointNormals(dst);
  for (const f of flips) {
    // rotation taking A's axes (with flips) to B's axes
    const a = A.ax.map((v, i) => v.map((x) => x * f[i]));
    if (det3(a) * det3(B.ax) < 0) a[2] = a[2].map((x) => -x);
    const R = [0, 1, 2].map((i) => [0, 1, 2].map((j) => B.ax[0][i] * a[0][j] + B.ax[1][i] * a[1][j] + B.ax[2][i] * a[2][j]));
    const t = [0, 1, 2].map((i) => B.c[i] - (R[i][0] * A.c[0] + R[i][1] * A.c[1] + R[i][2] * A.c[2]));
    cands.push([R[0][0], R[1][0], R[2][0], 0, R[0][1], R[1][1], R[2][1], 0, R[0][2], R[1][2], R[2][2], 0, t[0], t[1], t[2], 1]);
  }
  // also: as it is now (scans often arrive nearly lined up)
  cands.push(IDM());
  for (const M0 of cands) {
    const r = icp(src, dst, M0, { iters: opts.iters || 25, samples: opts.samples || 1200, tree, dN });
    const score = r.overlap - r.rms / (spacing(dst) * 20);
    if (!best || score > best.score) best = { ...r, score };
  }
  // and a last careful pass
  return icp(src, dst, best.M, { iters: 60, samples: opts.samples || 4000, start: best.rms * 3, tree, dN });
}
function det3(a) { return a[0][0] * (a[1][1] * a[2][2] - a[1][2] * a[2][1]) - a[0][1] * (a[1][0] * a[2][2] - a[1][2] * a[2][0]) + a[0][2] * (a[1][0] * a[2][1] - a[1][1] * a[2][0]); }
// three (or more) matching spots → the move, then ICP
export function alignByPoints(srcPts, dstPts, src, dst) {
  const M0 = bestFit(new Float32Array(srcPts.flat()), new Float32Array(dstPts.flat()));
  return icp(src, dst, M0, { iters: 50, samples: 4000, dN: pointNormals(dst) });
}
