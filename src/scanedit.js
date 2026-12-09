// Scan editing (Scan Studio): fixing a scanned mesh by hand and in one go.
// Brushes (each with a size and strength, soft at the edge): Inflate / Deflate (push out or in),
// Smooth, Flatten, Pinch (draw together, for creases and sharp edges), Pull (drag a patch along),
// Erase (cut away triangles: stray bits, the table), Paint (color).
// Whole mesh: fill holes, smooth, keep the biggest piece, simplify (colors kept), check watertight.
// A mesh: { V: Float32Array, I: Uint32Array, C: Uint8Array | null (rgb per point) }
import { simplify } from "./meshimport.js";
import { KDTree } from "./scanalign.js";
import { vertexNormals } from "./scanrecon.js";

// neighbours of every point (compact lists)
export function neighbours(m) {
  const nv = m.V.length / 3, cnt = new Uint32Array(nv + 1);
  for (let t = 0; t < m.I.length; t++) cnt[m.I[t] + 1] += 2;
  for (let p = 0; p < nv; p++) cnt[p + 1] += cnt[p];
  const list = new Uint32Array(cnt[nv]), fill = cnt.slice(0, nv);
  for (let t = 0; t < m.I.length; t += 3) for (let e = 0; e < 3; e++) { const a = m.I[t + e], b = m.I[t + (e + 1) % 3]; list[fill[a]++] = b; list[fill[b]++] = a; }
  return { start: cnt, list };
}

// the points under a brush: within radius r of c, with a soft falloff (1 in the middle, 0 at the edge)
export function brushPoints(m, c, r, grid = null) {
  const out = [], w = [], V = m.V, r2 = r * r;
  const scan = grid ? grid(c, r) : null;
  const test = (p) => { const d2 = (V[p * 3] - c[0]) ** 2 + (V[p * 3 + 1] - c[1]) ** 2 + (V[p * 3 + 2] - c[2]) ** 2; if (d2 < r2) { const x = Math.sqrt(d2) / r; out.push(p); w.push((1 - x * x) ** 2); } };
  if (scan) for (const p of scan) test(p); else for (let p = 0; p < V.length / 3; p++) test(p);
  return { pts: out, w };
}
// a coarse grid of points for quick brush lookups
export function pointBins(m, cell) {
  const map = new Map(), V = m.V;
  for (let p = 0; p < V.length / 3; p++) { const k = Math.floor(V[p * 3] / cell) + "," + Math.floor(V[p * 3 + 1] / cell) + "," + Math.floor(V[p * 3 + 2] / cell); let a = map.get(k); if (!a) map.set(k, (a = [])); a.push(p); }
  return (c, r) => { const R = Math.ceil(r / cell), ci = Math.floor(c[0] / cell), cj = Math.floor(c[1] / cell), ck = Math.floor(c[2] / cell), out = []; for (let k = -R; k <= R; k++) for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const a = map.get(ci + i + "," + (cj + j) + "," + (ck + k)); if (a) for (const p of a) out.push(p); } return out; };
}

// one dab of a brush. tool: inflate | deflate | smooth | flatten | pinch | paint | pull
// c: where (a point on the surface), n: the surface direction there, r: size, s: strength (0..1),
// extra: { color [r,g,b], move [dx,dy,dz] (pull), N (normals), nb (neighbours), grid }
export function dab(m, tool, c, n, r, s, extra = {}) {
  const { pts, w } = brushPoints(m, c, r, extra.grid);
  if (!pts.length) return pts;
  const V = m.V, N = extra.N || vertexNormals(V, m.I);
  if (tool === "inflate" || tool === "deflate") {
    const k = (tool === "inflate" ? 1 : -1) * s * r * 0.08;
    pts.forEach((p, i) => { for (let a = 0; a < 3; a++) V[p * 3 + a] += N[p * 3 + a] * k * w[i]; });
  } else if (tool === "smooth") {
    const nb = extra.nb || neighbours(m), tmp = new Float32Array(pts.length * 3);
    pts.forEach((p, i) => { let x = 0, y = 0, z = 0, cnt = 0; for (let q = nb.start[p]; q < nb.start[p + 1]; q++) { const o = nb.list[q]; x += V[o * 3]; y += V[o * 3 + 1]; z += V[o * 3 + 2]; cnt++; } if (cnt) { tmp[i * 3] = x / cnt; tmp[i * 3 + 1] = y / cnt; tmp[i * 3 + 2] = z / cnt; } else { tmp[i * 3] = V[p * 3]; tmp[i * 3 + 1] = V[p * 3 + 1]; tmp[i * 3 + 2] = V[p * 3 + 2]; } });
    pts.forEach((p, i) => { const k = Math.min(1, s * 0.9) * w[i]; for (let a = 0; a < 3; a++) V[p * 3 + a] += (tmp[i * 3 + a] - V[p * 3 + a]) * k; });
  } else if (tool === "flatten") {
    // the average plane of the patch
    let cx = 0, cy = 0, cz = 0, nx = 0, ny = 0, nz = 0, ws = 0;
    pts.forEach((p, i) => { cx += V[p * 3] * w[i]; cy += V[p * 3 + 1] * w[i]; cz += V[p * 3 + 2] * w[i]; nx += N[p * 3] * w[i]; ny += N[p * 3 + 1] * w[i]; nz += N[p * 3 + 2] * w[i]; ws += w[i]; });
    cx /= ws; cy /= ws; cz /= ws; const nl = Math.hypot(nx, ny, nz) || 1; nx /= nl; ny /= nl; nz /= nl;
    pts.forEach((p, i) => { const d = (V[p * 3] - cx) * nx + (V[p * 3 + 1] - cy) * ny + (V[p * 3 + 2] - cz) * nz, k = d * Math.min(1, s) * w[i]; V[p * 3] -= nx * k; V[p * 3 + 1] -= ny * k; V[p * 3 + 2] -= nz * k; });
  } else if (tool === "pinch") {
    // toward the middle, along the surface
    pts.forEach((p, i) => { let dx = c[0] - V[p * 3], dy = c[1] - V[p * 3 + 1], dz = c[2] - V[p * 3 + 2]; const dn = dx * n[0] + dy * n[1] + dz * n[2]; dx -= dn * n[0]; dy -= dn * n[1]; dz -= dn * n[2]; const k = s * 0.25 * w[i]; V[p * 3] += dx * k; V[p * 3 + 1] += dy * k; V[p * 3 + 2] += dz * k; });
  } else if (tool === "pull") {
    const d = extra.move || [0, 0, 0];
    pts.forEach((p, i) => { for (let a = 0; a < 3; a++) V[p * 3 + a] += d[a] * w[i]; });
  } else if (tool === "paint") {
    if (!m.C) { m.C = new Uint8Array(V.length).fill(200); }
    const col = extra.color || [228, 87, 46];
    pts.forEach((p, i) => { const k = Math.min(1, s * 1.2) * w[i]; for (let a = 0; a < 3; a++) m.C[p * 3 + a] = Math.round(m.C[p * 3 + a] + (col[a] - m.C[p * 3 + a]) * k); });
  }
  return pts;
}
// Erase: the triangles with a corner under the brush go (and points nothing uses)
export function eraseAt(m, c, r) {
  const V = m.V, r2 = r * r, I = [];
  const inside = (p) => (V[p * 3] - c[0]) ** 2 + (V[p * 3 + 1] - c[1]) ** 2 + (V[p * 3 + 2] - c[2]) ** 2 < r2;
  let gone = 0;
  for (let t = 0; t < m.I.length; t += 3) { if (inside(m.I[t]) || inside(m.I[t + 1]) || inside(m.I[t + 2])) { gone++; continue; } I.push(m.I[t], m.I[t + 1], m.I[t + 2]); }
  if (!gone) return { mesh: m, gone };
  return { mesh: compact({ V: m.V, I: Uint32Array.from(I), C: m.C }), gone };
}
// drop points no triangle uses
export function compact(m) {
  const nv = m.V.length / 3, map = new Int32Array(nv).fill(-1);
  let n = 0;
  for (const v of m.I) if (map[v] < 0) map[v] = n++;
  const V = new Float32Array(n * 3), C = m.C ? new Uint8Array(n * 3) : null;
  for (let p = 0; p < nv; p++) { const q = map[p]; if (q < 0) continue; for (let k = 0; k < 3; k++) { V[q * 3 + k] = m.V[p * 3 + k]; if (C) C[q * 3 + k] = m.C[p * 3 + k]; } }
  return { V, I: m.I.map((v) => map[v]), C };
}

// ------------------------------------------------------------------ whole mesh
// edges used by one triangle only (the edges of holes); 0 = watertight
export function openEdges(I) {
  const m = new Map();
  for (let t = 0; t < I.length; t += 3) for (let e = 0; e < 3; e++) { const a = I[t + e], b = I[t + (e + 1) % 3], k = a < b ? a * 4294967296 + b : b * 4294967296 + a; m.set(k, (m.get(k) || 0) + 1); }
  let n = 0; for (const v of m.values()) if (v === 1) n++;
  return n;
}
// fill holes up to `maxEdges` round: each hole's edge loop is closed with a fan to its middle
export function fillHoles(m, maxEdges = 400) {
  const nxt = new Map(), cnt = new Map();
  for (let t = 0; t < m.I.length; t += 3) for (let e = 0; e < 3; e++) { const a = m.I[t + e], b = m.I[t + (e + 1) % 3]; const k = a < b ? a + "_" + b : b + "_" + a; cnt.set(k, (cnt.get(k) || 0) + 1); }
  // a boundary edge a→b belongs to one triangle; the hole runs b→a
  for (let t = 0; t < m.I.length; t += 3) for (let e = 0; e < 3; e++) { const a = m.I[t + e], b = m.I[t + (e + 1) % 3]; const k = a < b ? a + "_" + b : b + "_" + a; if (cnt.get(k) === 1) nxt.set(b, a); }
  const V = Array.from(m.V), I = Array.from(m.I), C = m.C ? Array.from(m.C) : null;
  const used = new Set();
  let filled = 0;
  for (const start of nxt.keys()) {
    if (used.has(start)) continue;
    const loop = [];
    let cur = start, ok = true;
    while (true) { loop.push(cur); used.add(cur); cur = nxt.get(cur); if (cur === undefined) { ok = false; break; } if (cur === start) break; if (loop.length > maxEdges || used.has(cur)) { ok = false; break; } }
    if (!ok || loop.length < 3) continue;
    // the middle point, a little toward where the surface was heading
    const c = [0, 0, 0], col = [0, 0, 0];
    for (const p of loop) for (let k = 0; k < 3; k++) { c[k] += V[p * 3 + k] / loop.length; if (C) col[k] += C[p * 3 + k] / loop.length; }
    const ci = V.length / 3; V.push(...c); if (C) C.push(...col.map(Math.round));
    for (let i = 0; i < loop.length; i++) I.push(loop[i], loop[(i + 1) % loop.length], ci);
    filled++;
  }
  return { mesh: { V: new Float32Array(V), I: Uint32Array.from(I), C: C ? Uint8Array.from(C) : null }, filled };
}
// smooth the whole surface (Taubin: shrinks far less than plain smoothing)
export function smoothAll(m, passes = 3) {
  const nb = neighbours(m), V = m.V, nv = V.length / 3, tmp = new Float32Array(V.length);
  for (let it = 0; it < passes * 2; it++) {
    const lam = it % 2 === 0 ? 0.5 : -0.53;
    for (let p = 0; p < nv; p++) { let x = 0, y = 0, z = 0, c = nb.start[p + 1] - nb.start[p]; if (!c) { tmp[p * 3] = V[p * 3]; tmp[p * 3 + 1] = V[p * 3 + 1]; tmp[p * 3 + 2] = V[p * 3 + 2]; continue; } for (let q = nb.start[p]; q < nb.start[p + 1]; q++) { const o = nb.list[q]; x += V[o * 3]; y += V[o * 3 + 1]; z += V[o * 3 + 2]; } tmp[p * 3] = V[p * 3] + lam * (x / c - V[p * 3]); tmp[p * 3 + 1] = V[p * 3 + 1] + lam * (y / c - V[p * 3 + 1]); tmp[p * 3 + 2] = V[p * 3 + 2] + lam * (z / c - V[p * 3 + 2]); }
    V.set(tmp);
  }
  return m;
}
// the biggest connected piece only (stray crumbs, bits of table)
export function keepBiggest(m) {
  const nv = m.V.length / 3, parent = new Int32Array(nv).map((_, i) => i);
  const find = (x) => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
  for (let t = 0; t < m.I.length; t += 3) { const a = find(m.I[t]), b = find(m.I[t + 1]), c = find(m.I[t + 2]); parent[b] = a; parent[find(c)] = a; }
  const size = new Map();
  for (let t = 0; t < m.I.length; t += 3) { const r = find(m.I[t]); size.set(r, (size.get(r) || 0) + 1); }
  let best = -1, bn = 0; for (const [r, n] of size) if (n > bn) { bn = n; best = r; }
  const I = []; for (let t = 0; t < m.I.length; t += 3) if (find(m.I[t]) === best) I.push(m.I[t], m.I[t + 1], m.I[t + 2]);
  return { mesh: compact({ V: m.V, I: Uint32Array.from(I), C: m.C }), pieces: size.size };
}
// colors onto a new mesh from an old one (each new point takes the nearest old point's color)
export function transferColors(from, to) {
  if (!from.C) return null;
  const T = new KDTree(from.V), C = new Uint8Array(to.V.length);
  for (let p = 0; p < to.V.length / 3; p++) { const r = T.nearest(to.V[p * 3], to.V[p * 3 + 1], to.V[p * 3 + 2]); if (r) for (let k = 0; k < 3; k++) C[p * 3 + k] = from.C[r.i * 3 + k]; }
  return C;
}
// fewer triangles, colors kept
export function simplifyColored(m, target) {
  if (m.I.length / 3 <= target) return m;
  const s = simplify({ V: m.V, I: m.I }, target).mesh;
  return { V: s.V, I: s.I, C: transferColors(m, s) };
}
// size, volume, triangles, holes: for the Info panel
export function meshInfo(m) {
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < m.V.length; i += 3) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], m.V[i + k]); mx[k] = Math.max(mx[k], m.V[i + k]); }
  let vol = 0; const V = m.V, I = m.I;
  for (let t = 0; t < I.length; t += 3) { const a = I[t] * 3, b = I[t + 1] * 3, c = I[t + 2] * 3; vol += (V[a] * (V[b + 1] * V[c + 2] - V[b + 2] * V[c + 1]) - V[a + 1] * (V[b] * V[c + 2] - V[b + 2] * V[c]) + V[a + 2] * (V[b] * V[c + 1] - V[b + 1] * V[c])) / 6; }
  return { size: [mx[0] - mn[0], mx[1] - mn[1], mx[2] - mn[2]], min: mn, max: mx, tris: I.length / 3, points: V.length / 3, holes: openEdges(I), volume: vol };
}
