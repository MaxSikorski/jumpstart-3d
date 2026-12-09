// Scan reconstruction (Scan Studio): from pictures round an object on the scan mat to a solid.
//  - Each picture: which pixels show bare mat (paper, or the colored mat) round the object.
//  - Carving: a block of tiny cubes (voxels) over the mat; a cube is cut away when pictures show
//    bare mat where it would be (the object's outline from every side, a "visual hull"). Coarse
//    first, then fine near the surface. Hollows the cameras can't see into (the inside of a cup)
//    stay filled: the brush tools can dig them out.
//  - Voxels → a smooth closed surface; colors from the pictures that see each point best.
//  - Voxel tools for repairs: make solid (closing gaps), hollow, flat base.
//  - Fusing scans from other scanners (points or meshes, already lined up) into one surface.
import { project as projectPt } from "./scanvision.js";
import { KDTree } from "./scanalign.js";

// ------------------------------------------------------------------ voxel grids
// voxel centres at o + i·h; a: 1 = inside
export function makeVox(min, max, h, pad = 2) {
  const o = [min[0] - pad * h, min[1] - pad * h, min[2] - pad * h];
  const nx = Math.ceil((max[0] - min[0]) / h) + 2 * pad + 1, ny = Math.ceil((max[1] - min[1]) / h) + 2 * pad + 1, nz = Math.ceil((max[2] - min[2]) / h) + 2 * pad + 1;
  return { o, h, nx, ny, nz, a: new Uint8Array(nx * ny * nz) };
}
const idx = (G, i, j, k) => i + G.nx * (j + G.ny * k);
export function voxCount(G) { let n = 0; for (const v of G.a) n += v ? 1 : 0; return n; }

// squared distance (in voxels) from every voxel to the nearest voxel where `src` is set
// (exact, separable: Felzenszwalb & Huttenlocher)
export function distSq(G, src) {
  const { nx, ny, nz } = G, INF = 1e12, D = new Float64Array(nx * ny * nz);
  for (let q = 0; q < D.length; q++) D[q] = src[q] ? 0 : INF;
  const n = Math.max(nx, ny, nz), f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  const pass = (len, get, set) => {
    for (let q = 0; q < len; q++) f[q] = get(q);
    let k = 0; v[0] = 0; z[0] = -Infinity; z[1] = Infinity;
    for (let q = 1; q < len; q++) {
      let s;
      for (;;) { const r = v[k]; s = (f[q] + q * q - (f[r] + r * r)) / (2 * q - 2 * r); if (s <= z[k] && k > 0) k--; else break; }
      if (s <= z[k]) { k = 0; v[0] = q; z[0] = -Infinity; z[1] = Infinity; continue; }
      k++; v[k] = q; z[k] = s; z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < len; q++) { while (z[k + 1] < q) k++; const r = v[k]; d[q] = (q - r) * (q - r) + f[r]; }
    for (let q = 0; q < len; q++) set(q, d[q]);
  };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) { const b = nx * (j + ny * k); pass(nx, (q) => D[b + q], (q, x) => (D[b + q] = x)); }
  for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const b = i + nx * ny * k; pass(ny, (q) => D[b + nx * q], (q, x) => (D[b + nx * q] = x)); }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const b = i + nx * j; pass(nz, (q) => D[b + nx * ny * q], (q, x) => (D[b + nx * ny * q] = x)); }
  return D;
}
export function dilate(G, r) { if (r <= 0) return G.a.slice(); const D = distSq(G, G.a), r2 = r * r, out = new Uint8Array(G.a.length); for (let q = 0; q < out.length; q++) out[q] = D[q] <= r2 ? 1 : 0; return out; }
export function erode(G, r) { if (r <= 0) return G.a.slice(); const inv = new Uint8Array(G.a.length); for (let q = 0; q < inv.length; q++) inv[q] = G.a[q] ? 0 : 1; const D = distSq(G, inv), r2 = r * r, out = new Uint8Array(G.a.length); for (let q = 0; q < out.length; q++) out[q] = D[q] > r2 ? 1 : 0; return out; }
// the outside: everything an ant could reach from the edge of the block without crossing `a`
export function outside(G, a) {
  const { nx, ny, nz } = G, out = new Uint8Array(a.length), st = [];
  const push = (q) => { if (!a[q] && !out[q]) { out[q] = 1; st.push(q); } };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (i === 0 || j === 0 || k === 0 || i === nx - 1 || j === ny - 1 || k === nz - 1) push(idx(G, i, j, k));
  while (st.length) {
    const q = st.pop(), i = q % nx, j = ((q - i) / nx) % ny, k = (q - i - nx * j) / (nx * ny);
    if (i > 0) push(q - 1); if (i < nx - 1) push(q + 1);
    if (j > 0) push(q - nx); if (j < ny - 1) push(q + nx);
    if (k > 0) push(q - nx * ny); if (k < nz - 1) push(q + nx * ny);
  }
  return out;
}
// keep the biggest connected piece (floating crumbs go)
export function biggestPiece(G, a) {
  const { nx, ny } = G, lab = new Int32Array(a.length), sizes = [0];
  let cur = 0;
  for (let s = 0; s < a.length; s++) {
    if (!a[s] || lab[s]) continue;
    cur++; let n = 0; const st = [s]; lab[s] = cur;
    while (st.length) {
      const q = st.pop(); n++;
      const i = q % nx, j = ((q - i) / nx) % ny;
      for (const [ok, d] of [[i > 0, -1], [i < nx - 1, 1], [j > 0, -nx], [j < ny - 1, nx], [q >= nx * ny, -nx * ny], [q < a.length - nx * ny, nx * ny]]) { if (!ok) continue; const r = q + d; if (a[r] && !lab[r]) { lab[r] = cur; st.push(r); } }
    }
    sizes.push(n);
  }
  let best = 0; for (let l = 1; l < sizes.length; l++) if (sizes[l] > sizes[best]) best = l;
  const out = new Uint8Array(a.length);
  for (let q = 0; q < a.length; q++) out[q] = lab[q] === best ? 1 : 0;
  return out;
}

// the surface of the inside voxels: a little smoothing, then the 50% level (surface nets: one
// point per cell, welded quads, closed). valid (optional): cells where a surface may be made.
export function voxMesh(G, a, smooth = 1, valid = null) {
  // nodes = voxel centres, with one empty layer round the outside so the surface closes
  const nx = G.nx + 2, ny = G.ny + 2, nz = G.nz + 2;
  let F = new Float32Array(nx * ny * nz);
  for (let k = 0; k < G.nz; k++) for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) F[i + 1 + nx * (j + 1 + ny * (k + 1))] = a[idx(G, i, j, k)];
  for (let s = 0; s < smooth; s++) F = blur3(F, nx, ny, nz);
  for (let q = 0; q < F.length; q++) F[q] = 0.5 - F[q];
  let V2 = null;
  if (valid) { V2 = new Uint8Array(nx * ny * nz); for (let k = 0; k < G.nz; k++) for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) V2[i + 1 + nx * (j + 1 + ny * (k + 1))] = valid[idx(G, i, j, k)]; }
  return surfaceNets({ o: [G.o[0] - G.h, G.o[1] - G.h, G.o[2] - G.h], h: G.h, nx, ny, nz }, F, V2);
}
function blur3(F, nx, ny, nz) {
  const A = new Float32Array(F.length), B = new Float32Array(F.length);
  const sx = 1, sy = nx, sz = nx * ny;
  for (const [src, dst, st, n] of [[F, A, sx, nx], [A, B, sy, ny], [B, A, sz, nz]]) {
    for (let q = 0; q < F.length; q++) {
      const c = st === sx ? q % nx : st === sy ? Math.floor(q / nx) % ny : Math.floor(q / (nx * ny));
      const l = c > 0 ? src[q - st] : src[q], r = c < n - 1 ? src[q + st] : src[q];
      dst[q] = 0.25 * l + 0.5 * src[q] + 0.25 * r;
    }
  }
  return A;
}
// surface nets on node values F (< 0 inside): one point per cell where the sign changes, placed at
// the average of its edge crossings; a quad across every sign-changing edge. valid: nodes that count
export function surfaceNets(G, F, valid = null) {
  const { o, h, nx, ny, nz } = G, sy = nx, sz = nx * ny;
  const vid = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1), V = [];
  const E = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]];
  const C = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0], [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1]];
  const val = new Float32Array(8), ok8 = new Uint8Array(8);
  for (let k = 0; k < nz - 1; k++) for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
    let neg = 0;
    for (let c = 0; c < 8; c++) { const q = i + C[c][0] + sy * (j + C[c][1]) + sz * (k + C[c][2]); val[c] = F[q]; ok8[c] = !valid || valid[q] ? 1 : 0; if (F[q] < 0) neg++; }
    if (!neg || neg === 8) continue;
    let x = 0, y = 0, z = 0, n = 0;
    for (const [a, b] of E) {
      if ((val[a] < 0) === (val[b] < 0) || !ok8[a] || !ok8[b]) continue;
      const t = val[a] / (val[a] - val[b]);
      x += C[a][0] + (C[b][0] - C[a][0]) * t; y += C[a][1] + (C[b][1] - C[a][1]) * t; z += C[a][2] + (C[b][2] - C[a][2]) * t; n++;
    }
    if (!n) continue;
    vid[i + (nx - 1) * (j + (ny - 1) * k)] = V.length / 3;
    V.push(o[0] + (i + x / n) * h, o[1] + (j + y / n) * h, o[2] + (k + z / n) * h);
  }
  const I = [];
  const cell = (i, j, k) => (i < 0 || j < 0 || k < 0 || i >= nx - 1 || j >= ny - 1 || k >= nz - 1 ? -1 : vid[i + (nx - 1) * (j + (ny - 1) * k)]);
  const quad = (a, b, c, d, dx, dy, dz) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    const P = (m) => [V[m * 3], V[m * 3 + 1], V[m * 3 + 2]];
    const A = P(a), B = P(b), Cc = P(c), Dd = P(d);
    const nX = (B[1] - A[1]) * (Cc[2] - A[2]) - (B[2] - A[2]) * (Cc[1] - A[1]), nY = (B[2] - A[2]) * (Cc[0] - A[0]) - (B[0] - A[0]) * (Cc[2] - A[2]), nZ = (B[0] - A[0]) * (Cc[1] - A[1]) - (B[1] - A[1]) * (Cc[0] - A[0]);
    const flip = nX * dx + nY * dy + nZ * dz < 0;
    const dAC = (A[0] - Cc[0]) ** 2 + (A[1] - Cc[1]) ** 2 + (A[2] - Cc[2]) ** 2, dBD = (B[0] - Dd[0]) ** 2 + (B[1] - Dd[1]) ** 2 + (B[2] - Dd[2]) ** 2;
    if (dAC <= dBD) { if (!flip) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c); }
    else { if (!flip) I.push(a, b, d, b, c, d); else I.push(a, d, b, b, d, c); }
  };
  for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const q = i + sy * j + sz * k, a = F[q] < 0, s = a ? 1 : -1;
    if (valid && !valid[q]) continue;
    if (i + 1 < nx && (F[q + 1] < 0) !== a && (!valid || valid[q + 1])) quad(cell(i, j - 1, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i, j - 1, k), s, 0, 0);
    if (j + 1 < ny && (F[q + sy] < 0) !== a && (!valid || valid[q + sy])) quad(cell(i - 1, j, k - 1), cell(i, j, k - 1), cell(i, j, k), cell(i - 1, j, k), 0, s, 0);
    if (k + 1 < nz && (F[q + sz] < 0) !== a && (!valid || valid[q + sz])) quad(cell(i - 1, j - 1, k), cell(i, j - 1, k), cell(i, j, k), cell(i - 1, j, k), 0, 0, s);
  }
  // drop points no face uses
  const map = new Int32Array(V.length / 3).fill(-1), V2 = [], I2 = new Uint32Array(I.length);
  for (let n = 0; n < I.length; n++) { const v = I[n]; if (map[v] < 0) { map[v] = V2.length / 3; V2.push(V[v * 3], V[v * 3 + 1], V[v * 3 + 2]); } I2[n] = map[v]; }
  return { V: new Float32Array(V2), I: I2 };
}

// a mesh into voxels: its surface marked (points every half voxel over each triangle)
export function voxSurface(G, V, I) {
  const a = new Uint8Array(G.nx * G.ny * G.nz), { o, h, nx, ny, nz } = G;
  const mark = (x, y, z) => { const i = Math.round((x - o[0]) / h), j = Math.round((y - o[1]) / h), k = Math.round((z - o[2]) / h); if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz) a[i + nx * (j + ny * k)] = 1; };
  for (let t = 0; t < I.length; t += 3) {
    const A = I[t] * 3, B = I[t + 1] * 3, C = I[t + 2] * 3;
    const ab = Math.hypot(V[B] - V[A], V[B + 1] - V[A + 1], V[B + 2] - V[A + 2]), ac = Math.hypot(V[C] - V[A], V[C + 1] - V[A + 1], V[C + 2] - V[A + 2]), bc = Math.hypot(V[C] - V[B], V[C + 1] - V[B + 1], V[C + 2] - V[B + 2]);
    const n = Math.max(1, Math.ceil(Math.max(ab, ac, bc) / (h * 0.5)));
    for (let u = 0; u <= n; u++) for (let v = 0; v <= n - u; v++) {
      const s = u / n, r = v / n, w = 1 - s - r;
      mark(V[A] * w + V[B] * s + V[C] * r, V[A + 1] * w + V[B + 1] * s + V[C + 1] * r, V[A + 2] * w + V[B + 2] * s + V[C + 2] * r);
    }
  }
  return a;
}
export function boundsOf(V) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < V.length; i += 3) for (let k = 0; k < 3; k++) { const v = V[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  return { min, max, size: [max[0] - min[0], max[1] - min[1], max[2] - min[2]] };
}
// a voxel size that fits the object in about `cells` across its longest side (within a budget)
export function pickVoxel(size, cells = 160, budget = 9e6) {
  let h = Math.max(...size) / cells;
  while ((size[0] / h + 6) * (size[1] / h + 6) * (size[2] / h + 6) > budget) h *= 1.08;
  return Math.max(h, 0.05);
}

// ------------------------------------------------------------------ repairs (on voxels)
// Make solid: the mesh's surface, gaps up to `gap` mm closed, filled inside, then (optionally)
// hollowed to a wall, cut flat at the bottom, a drain hole. Returns a closed mesh.
// opts: { cells, gap, hollow (wall mm, 0 = solid), drain (mm, 0 = none), flat (mm cut off the
// bottom, 0 = none), smooth, keepBiggest }
export function remesh(mesh, opts = {}) {
  const b = boundsOf(mesh.V);
  const gap = Math.max(0, opts.gap || 0);
  const h = opts.h || pickVoxel(b.size, opts.cells || 180);
  const g = Math.round(gap / h);
  const G = makeVox(b.min, b.max, h, 3 + g);
  let a = voxSurface(G, mesh.V, mesh.I);
  // close gaps: grow the surface, fill what can't be reached from outside, shrink back
  if (g > 0) { G.a = a; a = dilate(G, g); }
  const out = outside(G, a);
  for (let q = 0; q < a.length; q++) a[q] = out[q] ? 0 : 1;
  if (g > 0) { G.a = a; a = erode(G, g); }
  G.a = a;
  if (opts.keepBiggest !== false) { a = biggestPiece(G, a); G.a = a; }
  if (opts.flat > 0) {
    // the lowest voxel, then cut off `flat` mm above it
    let kmin = G.nz;
    for (let q = 0; q < a.length; q++) if (a[q]) { const k = Math.floor(q / (G.nx * G.ny)); if (k < kmin) kmin = k; }
    const kc = kmin + Math.max(1, Math.round(opts.flat / h));
    for (let q = 0; q < a.length; q++) if (a[q] && Math.floor(q / (G.nx * G.ny)) < kc) a[q] = 0;
  }
  if (opts.hollow > 0) {
    const t = Math.max(1, Math.round(opts.hollow / h));
    const inner = erode(G, t);
    // keep the bottom closed unless there is a drain hole
    for (let q = 0; q < a.length; q++) if (inner[q]) a[q] = 0;
    if (opts.drain > 0) {
      // a hole straight up through the floor, under the middle of the hollow
      let sx = 0, sy = 0, n = 0, kmin = G.nz;
      for (let q = 0; q < inner.length; q++) if (inner[q]) { const i = q % G.nx, j = Math.floor(q / G.nx) % G.ny, k = Math.floor(q / (G.nx * G.ny)); sx += i; sy += j; n++; if (k < kmin) kmin = k; }
      if (n) {
        const ci = sx / n, cj = sy / n, r = opts.drain / 2 / h;
        for (let k = 0; k <= kmin; k++) for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) if ((i - ci) ** 2 + (j - cj) ** 2 <= r * r) a[idx(G, i, j, k)] = 0;
      }
    }
  }
  G.a = a;
  const m = voxMesh(G, a, opts.smooth == null ? 1 : opts.smooth);
  return { mesh: m, h };
}

// ------------------------------------------------------------------ pictures → voxels
// The picture's background: 1 where a pixel shows bare mat, 2 where it is over the mat but shows
// something else (the object), 0 off the mat or on a code (no say). The mat's color is measured at many
// places on the mat known to be blank (so uneven light and any paper color work), and a pixel is
// mat when its color is close to the mat's there and it isn't much darker (shadows count as mat).
// view: { cam, img (ImageData-like), matW, matH, codes (centres, sizes) }; opts.tol (0..1)
export function backgroundMask(view, opts = {}) {
  const { cam, img } = view, W = img.width, H = img.height, d = img.data;
  const mw = view.matW / 2, mh = view.matH / 2;
  // the picture → mat plane (z = 0): invert the camera's homography
  const R = cam.R, t = cam.t, f = cam.f;
  const Hm = [[f * R[0][0] + cam.cx * R[2][0], f * R[0][1] + cam.cx * R[2][1], f * t[0] + cam.cx * t[2]], [f * R[1][0] + cam.cy * R[2][0], f * R[1][1] + cam.cy * R[2][1], f * t[1] + cam.cy * t[2]], [R[2][0], R[2][1], t[2]]];
  const Hi = inv3(Hm);
  // the mat's color at blank places, on a coarse grid over the mat (median of each cell)
  const GX = 6, GY = 8, cells = Array.from({ length: GX * GY }, () => []);
  const blank = (x, y) => !(view.codes || []).some(([cx, cy, s]) => Math.abs(x - cx) < s / 2 + 3 && Math.abs(y - cy) < s / 2 + 3);
  for (let y = -mh + 2; y <= mh - 2; y += 4) for (let x = -mw + 2; x <= mw - 2; x += 4) {
    if (!blank(x, y)) continue;
    const p = projectPt(cam, [x, y, 0]);
    const u = Math.round(p[0]), v = Math.round(p[1]);
    if (u < 1 || v < 1 || u >= W - 1 || v >= H - 1) continue;
    const i = (v * W + u) * 4;
    const gi = Math.min(GX - 1, Math.floor(((x + mw) / (2 * mw)) * GX)), gj = Math.min(GY - 1, Math.floor(((y + mh) / (2 * mh)) * GY));
    cells[gi + GX * gj].push([d[i], d[i + 1], d[i + 2]]);
  }
  // per cell: the bright, common color (the object hides some places; take the upper part)
  const ref = cells.map((c) => {
    if (c.length < 4) return null;
    const L = c.map((p) => p[0] + p[1] + p[2]).sort((a, b) => a - b), lt = L[Math.floor(L.length * 0.35)];
    const keep = c.filter((p) => p[0] + p[1] + p[2] >= lt);
    const m = [0, 1, 2].map((k) => { const s = keep.map((p) => p[k]).sort((a, b) => a - b); return s[s.length >> 1]; });
    return m;
  });
  // cells with too few places borrow from their neighbours
  const all = ref.filter(Boolean);
  const avg = all.length ? [0, 1, 2].map((k) => all.reduce((s, m) => s + m[k], 0) / all.length) : [220, 220, 220];
  for (let q = 0; q < ref.length; q++) if (!ref[q]) ref[q] = avg;
  const tol = opts.tol == null ? 0.5 : opts.tol;
  const mask = new Uint8Array(W * H);
  for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) {
    const w = Hi[2][0] * u + Hi[2][1] * v + Hi[2][2];
    const x = (Hi[0][0] * u + Hi[0][1] * v + Hi[0][2]) / w, y = (Hi[1][0] * u + Hi[1][1] * v + Hi[1][2]) / w;
    if (!(w > 0) && !(w < 0)) continue;
    if (Math.abs(x) > mw - 1 || Math.abs(y) > mh - 1 || !blank(x, y)) continue;
    // the mat's color here (bilinear over the cells)
    const fx = Math.max(0, Math.min(GX - 1, ((x + mw) / (2 * mw)) * GX - 0.5)), fy = Math.max(0, Math.min(GY - 1, ((y + mh) / (2 * mh)) * GY - 0.5));
    const i0 = Math.floor(fx), j0 = Math.floor(fy), i1 = Math.min(GX - 1, i0 + 1), j1 = Math.min(GY - 1, j0 + 1), ax = fx - i0, ay = fy - j0;
    const r00 = ref[i0 + GX * j0], r10 = ref[i1 + GX * j0], r01 = ref[i0 + GX * j1], r11 = ref[i1 + GX * j1];
    const m = [0, 1, 2].map((k) => (r00[k] * (1 - ax) + r10[k] * ax) * (1 - ay) + (r01[k] * (1 - ax) + r11[k] * ax) * ay);
    const i = (v * W + u) * 4, r = d[i], g = d[i + 1], b = d[i + 2];
    const L = r + g + b + 1, Lm = m[0] + m[1] + m[2] + 1;
    // how far the color is from the mat's (shade removed), and how much darker it is
    const cd = Math.hypot(r / L - m[0] / Lm, g / L - m[1] / Lm, b / L - m[2] / Lm);
    const ratio = L / Lm;
    // 1: bare mat; 2: on the mat but not bare (the object, or its shadow-free parts); 0: off the mat
    mask[v * W + u] = cd < 0.035 + 0.09 * tol && ratio > 0.62 - 0.3 * tol && ratio < 1.5 ? 1 : 2;
  }
  return mask;
}
function inv3(m) {
  const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
  return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
}

// Carving. views: [{ cam, mask, W, H }]; box: { min, max } (mm, over the mat); h: voxel size.
// A voxel goes when enough pictures show bare mat where it would be: at least `votes` of them, or
// a share `frac` of the pictures that see it over the mat. It stays only if enough pictures saw it
// against the mat at all (`need`): space the pictures only see against the room can't be judged.
export async function carve(views, box, h, opts = {}, progress = null) {
  const votes = opts.votes || 2, frac = opts.frac == null ? 0.12 : opts.frac;
  const need = opts.need || Math.max(2, Math.round(views.length * 0.2));
  // a coarse pass first (2h), then the fine voxels only near what survived
  const coarse = carveGrid(views, makeVox(box.min, box.max, h * 2, 1), null, votes, frac, need);
  if (progress) await progress(0.4);
  const G = makeVox(box.min, box.max, h, 1);
  const near = new Uint8Array(G.a.length);
  for (let k = 0; k < G.nz; k++) for (let j = 0; j < G.ny; j++) for (let i = 0; i < G.nx; i++) {
    const x = G.o[0] + i * h, y = G.o[1] + j * h, z = G.o[2] + k * h;
    const ci = Math.round((x - coarse.o[0]) / coarse.h), cj = Math.round((y - coarse.o[1]) / coarse.h), ck = Math.round((z - coarse.o[2]) / coarse.h);
    let any = 0;
    for (let dk = -1; dk <= 1 && !any; dk++) for (let dj = -1; dj <= 1 && !any; dj++) for (let di = -1; di <= 1 && !any; di++) {
      const a = ci + di, b = cj + dj, c = ck + dk;
      if (a >= 0 && b >= 0 && c >= 0 && a < coarse.nx && b < coarse.ny && c < coarse.nz && coarse.a[idx(coarse, a, b, c)]) any = 1;
    }
    near[idx(G, i, j, k)] = any;
  }
  const out = carveGrid(views, G, near, votes, frac, need);
  if (progress) await progress(1);
  return out;
}
function carveGrid(G0, G, only, votes, frac, need) {
  const views = G0;
  const { o, h, nx, ny, nz } = G;
  const P = views.map((v) => { const { R, t, f, cx, cy } = v.cam; return [f * R[0][0] + cx * R[2][0], f * R[0][1] + cx * R[2][1], f * R[0][2] + cx * R[2][2], f * t[0] + cx * t[2], f * R[1][0] + cy * R[2][0], f * R[1][1] + cy * R[2][1], f * R[1][2] + cy * R[2][2], f * t[1] + cy * t[2], R[2][0], R[2][1], R[2][2], t[2]]; });
  for (let k = 0; k < nz; k++) {
    const z = o[2] + k * h;
    for (let j = 0; j < ny; j++) {
      const y = o[1] + j * h;
      for (let i = 0; i < nx; i++) {
        const q = i + nx * (j + ny * k);
        if (only && !only[q]) continue;
        const x = o[0] + i * h;
        if (z < 0) continue;
        let out = 0, seen = 0, keep = 1;
        for (let n = 0; n < views.length; n++) {
          const M = P[n], w = M[8] * x + M[9] * y + M[10] * z + M[11];
          if (w <= 0) continue;
          const u = Math.round((M[0] * x + M[1] * y + M[2] * z + M[3]) / w), v = Math.round((M[4] * x + M[5] * y + M[6] * z + M[7]) / w);
          const V = views[n];
          if (u < 0 || v < 0 || u >= V.W || v >= V.H) continue;
          const mk = V.mask[v * V.W + u];
          if (mk === 1) { out++; if (out >= votes && out > frac * views.length) { keep = 0; break; } }
          else if (mk === 2) seen++;
        }
        G.a[q] = keep && seen >= need ? 1 : 0;
      }
    }
  }
  return G;
}

// ------------------------------------------------------------------ colors from pictures
// Each point of the mesh gets the color the pictures see there: from every picture where the point
// faces the camera and nothing is in front of it (a small depth picture per view), weighted by how
// square-on it is seen. views: [{ cam, img }]. Returns Uint8Array rgb per point (or null).
export function colorsFromViews(mesh, views, opts = {}) {
  const st = colorStart(mesh);
  for (const v of views) colorAddView(st, mesh, v, opts);
  return colorFinish(st, mesh);
}
// the same, one picture at a time (so a hundred pictures needn't all be in memory)
export function colorStart(mesh) { return { N: vertexNormals(mesh.V, mesh.I), acc: new Float32Array((mesh.V.length / 3) * 4) }; }
export function colorFinish(st, mesh) {
  const { V, I } = mesh, nv = V.length / 3, acc = st.acc, out = new Uint8Array(nv * 3);
  let have = 0;
  for (let p = 0; p < nv; p++) if (acc[p * 4 + 3] > 0) { have++; for (let k = 0; k < 3; k++) out[p * 3 + k] = Math.round(acc[p * 4 + k] / acc[p * 4 + 3]); }
  fillColors(V, I, out, acc);
  return have ? out : null;
}
export function colorAddView(st, mesh, view, opts = {}) {
  const { V, I } = mesh, nv = V.length / 3, N = st.N, acc = st.acc;
  {
    const { cam, img } = view, W = img.width, H = img.height, d = img.data;
    // depth picture at a quarter size
    const s = opts.depthScale || 4, dw = Math.ceil(W / s), dh = Math.ceil(H / s), Z = new Float32Array(dw * dh).fill(Infinity);
    const pr = new Float32Array(nv * 3);
    for (let p = 0; p < nv; p++) { const q = projectPt(cam, [V[p * 3], V[p * 3 + 1], V[p * 3 + 2]]); pr[p * 3] = q[0] / s; pr[p * 3 + 1] = q[1] / s; pr[p * 3 + 2] = q[2]; }
    for (let t = 0; t < I.length; t += 3) {
      const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
      if (pr[a + 2] <= 0 || pr[b + 2] <= 0 || pr[c + 2] <= 0) continue;
      const x0 = Math.max(0, Math.floor(Math.min(pr[a], pr[b], pr[c]))), x1 = Math.min(dw - 1, Math.ceil(Math.max(pr[a], pr[b], pr[c])));
      const y0 = Math.max(0, Math.floor(Math.min(pr[a + 1], pr[b + 1], pr[c + 1]))), y1 = Math.min(dh - 1, Math.ceil(Math.max(pr[a + 1], pr[b + 1], pr[c + 1])));
      const den = (pr[b + 1] - pr[c + 1]) * (pr[a] - pr[c]) + (pr[c] - pr[b]) * (pr[a + 1] - pr[c + 1]);
      if (Math.abs(den) < 1e-9) continue;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const l1 = ((pr[b + 1] - pr[c + 1]) * (x - pr[c]) + (pr[c] - pr[b]) * (y - pr[c + 1])) / den, l2 = ((pr[c + 1] - pr[a + 1]) * (x - pr[c]) + (pr[a] - pr[c]) * (y - pr[c + 1])) / den, l3 = 1 - l1 - l2;
        if (l1 < -0.01 || l2 < -0.01 || l3 < -0.01) continue;
        const z = l1 * pr[a + 2] + l2 * pr[b + 2] + l3 * pr[c + 2], q = y * dw + x;
        if (z < Z[q]) Z[q] = z;
      }
    }
    const C = camCenterOf(cam), tolZ = opts.tol || 2;
    for (let p = 0; p < nv; p++) {
      const z = pr[p * 3 + 2]; if (!(z > 0)) continue;
      const x = pr[p * 3], y = pr[p * 3 + 1];
      const xi = Math.round(x), yi = Math.round(y);
      if (xi < 0 || yi < 0 || xi >= dw || yi >= dh) continue;
      if (z > Z[yi * dw + xi] + tolZ) continue;
      const vx = C[0] - V[p * 3], vy = C[1] - V[p * 3 + 1], vz = C[2] - V[p * 3 + 2], vl = Math.hypot(vx, vy, vz);
      const cs = (N[p * 3] * vx + N[p * 3 + 1] * vy + N[p * 3 + 2] * vz) / vl;
      if (cs < 0.15) continue;
      const u = x * s, v = y * s, ui = Math.min(W - 1, Math.max(0, Math.round(u))), vi = Math.min(H - 1, Math.max(0, Math.round(v)));
      const i = (vi * W + ui) * 4, wgt = cs * cs * cs;
      if (view.mask && view.mask[vi * W + ui] === 1) continue; // that pixel is the mat, not the object
      acc[p * 4] += d[i] * wgt; acc[p * 4 + 1] += d[i + 1] * wgt; acc[p * 4 + 2] += d[i + 2] * wgt; acc[p * 4 + 3] += wgt;
    }
  }
}
function camCenterOf(cam) { const { R, t } = cam; return [0, 1, 2].map((i) => -(R[0][i] * t[0] + R[1][i] * t[1] + R[2][i] * t[2])); }
function fillColors(V, I, C, acc) {
  const nv = V.length / 3, known = new Uint8Array(nv);
  for (let p = 0; p < nv; p++) known[p] = acc[p * 4 + 3] > 0 ? 1 : 0;
  for (let pass = 0; pass < 40; pass++) {
    let changed = 0;
    const sum = new Float32Array(nv * 4);
    for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3]; if (known[b] && !known[a]) { for (let k = 0; k < 3; k++) sum[a * 4 + k] += C[b * 3 + k]; sum[a * 4 + 3]++; } if (known[a] && !known[b]) { for (let k = 0; k < 3; k++) sum[b * 4 + k] += C[a * 3 + k]; sum[b * 4 + 3]++; } }
    for (let p = 0; p < nv; p++) if (!known[p] && sum[p * 4 + 3]) { for (let k = 0; k < 3; k++) C[p * 3 + k] = Math.round(sum[p * 4 + k] / sum[p * 4 + 3]); known[p] = 1; changed++; }
    if (!changed) break;
  }
}
export function vertexNormals(V, I) {
  const N = new Float32Array(V.length);
  for (let t = 0; t < I.length; t += 3) {
    const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3;
    const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const p of [a, b, c]) { N[p] += nx; N[p + 1] += ny; N[p + 2] += nz; }
  }
  for (let p = 0; p < N.length; p += 3) { const l = Math.hypot(N[p], N[p + 1], N[p + 2]) || 1; N[p] /= l; N[p + 1] /= l; N[p + 2] /= l; }
  return N;
}

// ------------------------------------------------------------------ fusing scans from scanners
// Points with normals (and colors) from one or more lined-up scans → one surface (a truncated
// signed distance: each point says "the surface is here, outside is that way" to the voxels near
// it; averaged; the surface is where it crosses zero, only where scans saw). clouds: [{ P, N, C }]
// the distance from point p to its nearest other point
function nn2(T, P, p) {
  const x = P[p * 3], y = P[p * 3 + 1], z = P[p * 3 + 2];
  // search a little off the point itself, then measure to the found point (skip p)
  let best = Infinity;
  const st = [T.root];
  while (st.length) {
    const [s, e, ax, split, L, R] = T.nodes[st.pop()];
    if (ax < 0) { for (let i = s; i < e; i++) { const q = T.idx[i]; if (q === p) continue; const d = (P[q * 3] - x) ** 2 + (P[q * 3 + 1] - y) ** 2 + (P[q * 3 + 2] - z) ** 2; if (d < best) best = d; } continue; }
    const diff = [x, y, z][ax] - split, near = diff < 0 ? L : R, far = diff < 0 ? R : L;
    if (diff * diff < best) st.push(far);
    st.push(near);
  }
  return Math.sqrt(best);
}
export function fusePoints(clouds, opts = {}) {
  const allMin = [Infinity, Infinity, Infinity], allMax = [-Infinity, -Infinity, -Infinity];
  for (const c of clouds) { const b = boundsOf(c.P); for (let k = 0; k < 3; k++) { allMin[k] = Math.min(allMin[k], b.min[k]); allMax[k] = Math.max(allMax[k], b.max[k]); } }
  const size = [allMax[0] - allMin[0], allMax[1] - allMin[1], allMax[2] - allMin[2]];
  // how far apart the points are (a sample of nearest neighbours): the voxels can't be much finer
  // than that, or the surface comes out full of holes
  let gapP = 0;
  { const c = clouds.reduce((a, b) => (b.P.length > a.P.length ? b : a)); const T = new KDTree(c.P), n = c.P.length / 3, ds = []; for (let s = 0; s < 400; s++) { const p = Math.floor(((s + 0.5) / 400) * n); ds.push(nn2(T, c.P, p)); } ds.sort((a, b) => a - b); gapP = ds[Math.floor(ds.length * 0.6)] || 0; }
  const h = opts.h || Math.max(pickVoxel(size, opts.cells || 200, 1.2e7), gapP * 1.4);
  const tr = (opts.trunc || 3) * h;
  const G = makeVox(allMin, allMax, h, 4);
  const n = G.nx * G.ny * G.nz, D = new Float32Array(n), Wt = new Float32Array(n), Col = new Float32Array(n * 3);
  const r = Math.ceil(tr / h);
  for (const c of clouds) {
    const P = c.P, Nn = c.N, Cc = c.C;
    for (let p = 0; p < P.length / 3; p++) {
      const px = P[p * 3], py = P[p * 3 + 1], pz = P[p * 3 + 2], nx = Nn[p * 3], ny = Nn[p * 3 + 1], nz = Nn[p * 3 + 2];
      const ci = Math.round((px - G.o[0]) / h), cj = Math.round((py - G.o[1]) / h), ck = Math.round((pz - G.o[2]) / h);
      for (let dk = -r; dk <= r; dk++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
        const i = ci + di, j = cj + dj, k = ck + dk;
        if (i < 0 || j < 0 || k < 0 || i >= G.nx || j >= G.ny || k >= G.nz) continue;
        const x = G.o[0] + i * h - px, y = G.o[1] + j * h - py, z = G.o[2] + k * h - pz;
        const sd = x * nx + y * ny + z * nz, tang = Math.hypot(x - sd * nx, y - sd * ny, z - sd * nz);
        if (Math.abs(sd) > tr || tang > Math.max(h * 1.6, gapP * 2.5)) continue;
        const q = i + G.nx * (j + G.ny * k), w = 1 / (1 + tang / h);
        D[q] = (D[q] * Wt[q] + sd * w) / (Wt[q] + w);
        if (Cc) { Col[q * 3] += Cc[p * 3] * w; Col[q * 3 + 1] += Cc[p * 3 + 1] * w; Col[q * 3 + 2] += Cc[p * 3 + 2] * w; }
        Wt[q] += w;
      }
    }
  }
  // nodes for the surface: the averaged distance where seen, unknown elsewhere (no surface there)
  const F = new Float32Array(n), valid = new Uint8Array(n);
  for (let q = 0; q < n; q++) { if (Wt[q] > 0) { F[q] = D[q]; valid[q] = 1; } else F[q] = 1; }
  const m = surfaceNets(G, F, valid);
  // colors: from the nearest voxel with color
  let C = null;
  if (clouds.some((c) => c.C)) {
    C = new Uint8Array(m.V.length);
    for (let p = 0; p < m.V.length / 3; p++) {
      const i = Math.round((m.V[p * 3] - G.o[0]) / h), j = Math.round((m.V[p * 3 + 1] - G.o[1]) / h), k = Math.round((m.V[p * 3 + 2] - G.o[2]) / h);
      let best = -1, bw = 0;
      for (let dk = -1; dk <= 1; dk++) for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = i + di, b = j + dj, c = k + dk; if (a < 0 || b < 0 || c < 0 || a >= G.nx || b >= G.ny || c >= G.nz) continue; const q = a + G.nx * (b + G.ny * c); if (Wt[q] > bw) { bw = Wt[q]; best = q; } }
      if (best >= 0) for (let kk = 0; kk < 3; kk++) C[p * 3 + kk] = Math.max(0, Math.min(255, Math.round(Col[best * 3 + kk] / Wt[best])));
    }
  }
  return { mesh: m, C, h };
}
