// Shape kit: build sketch-shape outlines from simple parts (circles, boxes, rounded bars,
// polygons…) joined, cut and turned, then traced into clean loops of corners and smooth points
// (the format sketchshapes.js uses). Each part is a signed distance: negative inside, positive
// outside, its size the distance to the edge, so the traced edge lands exactly where the parts
// say, at any grid size.

import { contours, simplifyRing, ringArea } from "./trace.js";

const hyp = Math.hypot;
// ---- parts
export const circle = (cx, cy, r) => (x, y) => hyp(x - cx, y - cy) - r;
export const ellipse = (cx, cy, rx, ry) => (x, y) => (hyp((x - cx) / rx, (y - cy) / ry) - 1) * Math.min(rx, ry);
// a box (centre, width, height), corners rounded by r
export const box = (cx, cy, w, h, r = 0) => (x, y) => {
  const qx = Math.abs(x - cx) - w / 2 + r, qy = Math.abs(y - cy) - h / 2 + r;
  return hyp(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};
// a box from its corners
export const rect = (x0, y0, x1, y1, r = 0) => box((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0), Math.abs(y1 - y0), r);
// a rounded bar from a to b, radius r
export const bar = (ax, ay, bx, by, r) => (x, y) => {
  const px = x - ax, py = y - ay, dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
  const t = L > 0 ? Math.max(0, Math.min(1, (px * dx + py * dy) / L)) : 0;
  return hyp(px - dx * t, py - dy * t) - r;
};
// a polygon (points in order)
export const poly = (P) => (x, y) => {
  let d = Infinity, s = 1;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, ay] = P[j], [bx, by] = P[i], ex = bx - ax, ey = by - ay, wx = x - ax, wy = y - ay;
    const t = Math.max(0, Math.min(1, (wx * ex + wy * ey) / (ex * ex + ey * ey || 1)));
    d = Math.min(d, hyp(wx - ex * t, wy - ey * t));
    if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) s = -s;
  }
  return s * d;
};
// a ring (centre, middle radius, thickness)
export const ring = (cx, cy, r, t) => (x, y) => Math.abs(hyp(x - cx, y - cy) - r) - t / 2;
// part of a ring between two angles (degrees, anticlockwise from +x), rounded ends
export const arcBand = (cx, cy, r, t, a0, a1) => {
  const A0 = (a0 * Math.PI) / 180, A1 = (a1 * Math.PI) / 180;
  return (x, y) => {
    let a = Math.atan2(y - cy, x - cx);
    while (a < A0) a += 2 * Math.PI;
    if (a <= A1) return Math.abs(hyp(x - cx, y - cy) - r) - t / 2;
    // past the ends: the distance to the nearer rounded end
    const e = (A) => hyp(x - cx - r * Math.cos(A), y - cy - r * Math.sin(A)) - t / 2;
    return Math.min(e(A0), e(A1));
  };
};
// a regular star or polygon (n points, outer radius R, inner radius ri; ri = 0 for a polygon)
export const starP = (cx, cy, n, R, ri = 0, a0 = 90) => poly(Array.from({ length: ri ? 2 * n : n }, (_, i) => { const r = ri && i % 2 ? ri : R, a = ((a0 + (i * 360) / (ri ? 2 * n : n)) * Math.PI) / 180; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }));
// ---- joining
export const join = (...f) => (x, y) => { let d = Infinity; for (const g of f) d = Math.min(d, g(x, y)); return d; };
export const cut = (a, ...b) => (x, y) => { let d = a(x, y); for (const g of b) d = Math.max(d, -g(x, y)); return d; };
export const both = (a, b) => (x, y) => Math.max(a(x, y), b(x, y));
// moved, turned (degrees) and mirrored (left-right)
export const move = (f, dx, dy, deg = 0, mirror = false) => { const c = Math.cos((-deg * Math.PI) / 180), s = Math.sin((-deg * Math.PI) / 180); return (x, y) => { let px = x - dx, py = y - dy; const qx = px * c - py * s, qy = px * s + py * c; return f(mirror ? -qx : qx, qy); }; };
// the same part on both sides (mirrored across x = 0)
export const pair = (f) => join(f, move(f, 0, 0, 0, true));

// ---- tracing: the outline of a part, as loops of [x, y, k] (k 0 a corner, 1 a smooth point)
export function trace(f, { size = 1.2, step = 0.012, corner = 38 } = {}) {
  const W = Math.ceil((2 * size) / step) + 3, H = W, x0 = -size - step, y0 = size + step;
  const L = new Float32Array(W * H), mask = new Uint8Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { const v = f(x0 + i * step, y0 - j * step); L[j * W + i] = v; mask[j * W + i] = v < 0 ? 1 : 0; }
  const rings = contours(mask, W, H, { L, thr: 0 });
  const loops = [];
  for (let r of rings) {
    // pixel centres to shape coordinates (rows go down, y goes up)
    r = r.map(([px, py]) => [x0 + (px - 0.5) * step, y0 - (py - 0.5) * step]);
    if (Math.abs(ringArea(r)) < step * step * 6) continue;
    // (a small loop, like an eye or a button, is simplified more finely, so it stays round)
    let bx0 = Infinity, bx1 = -Infinity, by0 = Infinity, by1 = -Infinity;
    for (const [x, y] of r) { bx0 = Math.min(bx0, x); bx1 = Math.max(bx1, x); by0 = Math.min(by0, y); by1 = Math.max(by1, y); }
    r = simplifyRing(r, Math.min(step * 0.35, Math.max(bx1 - bx0, by1 - by0) * 0.012));
    if (r.length < 3) continue;
    loops.push(markCorners(r, corner, step));
  }
  return loops;
}
// Corners: where the outline turns sharply. The grid cuts a sharp corner off into a few short
// sides, so short sides in a row are taken together: if the outline turns sharply across them,
// they become one corner, where the long sides on each side of them meet.
function markCorners(r, deg, step) {
  const n = r.length, short = step * 2.6;
  const len = (i) => hyp(r[(i + 1) % n][0] - r[i][0], r[(i + 1) % n][1] - r[i][1]); // side i: point i to i+1
  const ang = (a, b, c, d) => { const u = [b[0] - a[0], b[1] - a[1]], v = [d[0] - c[0], d[1] - c[1]]; return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])) * (180 / Math.PI); };
  // start just after a long side, so no run of short sides wraps round the start
  let s0 = 0;
  for (let i = 0; i < n; i++) if (len(i) >= short) { s0 = (i + 1) % n; break; }
  const out = [];
  for (let k = 0; k < n; ) {
    const i = (s0 + k) % n;
    // the run of points i..j joined by short sides
    let m = 0;
    while (m < n - 1 && len((i + m) % n) < short) m++;
    const j = (i + m) % n, a = r[(i + n - 1) % n], b = r[i], c = r[j], d = r[(j + 1) % n];
    // (a few short sides close together are a cut-off corner, and so is a very small rounding
    // between two straight sides; a longer run is a curve: a circle, a bigger rounded corner)
    let runLen = 0;
    for (let t = 0; t < m; t++) runLen += len((i + t) % n);
    const turn = m <= 8 && runLen <= Math.max(short * 1.6, 0.1) && m < n - 1 && len((i + n - 1) % n) >= short && len(j) >= short ? ang(a, b, c, d) : 0;
    if (turn > deg) {
      const x = m > 0 ? meet(a, b, c, d) : null;
      if (x && hyp(x[0] - b[0], x[1] - b[1]) < Math.max(short * 2, runLen * 1.2)) out.push([x[0], x[1], 0]);
      else if (m === 0) out.push([b[0], b[1], 0]);
      else { out.push([b[0], b[1], 0]); out.push([c[0], c[1], 0]); }
    } else for (let t = 0; t <= m; t++) {
      // inside a curve, a single sharp turn is still a corner
      const q = (i + t) % n, tq = ang(r[(q + n - 1) % n], r[q], r[q], r[(q + 1) % n]);
      const nearLong = len((q + n - 1) % n) >= short || len(q) >= short;
      out.push([r[q][0], r[q][1], tq > deg * 1.6 && nearLong ? 0 : 1]);
    }
    k += m + 1;
  }
  // a long straight side stays straight: its ends are corners (a curve through them would bulge)
  const N = out.length;
  for (let i = 0; i < N; i++) { const a = out[i], b = out[(i + 1) % N]; if (hyp(b[0] - a[0], b[1] - a[1]) >= Math.max(0.2, step * 16)) { a[2] = 0; b[2] = 0; } }
  return out;
}
function meet(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-12) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  return [a[0] + r[0] * t, a[1] + r[1] * t];
}
