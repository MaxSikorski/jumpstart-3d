// Autoform (vacuum forming): a hot plastic sheet pulled down over a mold. Seen from above, the
// mold's highest surface at each point is what the sheet rests on (a sheet can't follow under an
// overhang, just like real vacuum forming); the sheet's inside sits a small gap above it and its
// outside one thickness further, both measured square to the surface (a ball of that size rolled
// over the mold), so steep sides and sharp corners come out smoothly rounded. Round the mold the
// sheet lies flat on the table as a flange. The result is a closed solid made of triangles.
//
// molds: [{ V: Float32Array (world positions), I: Uint32Array }]
// opts: { t: sheet thickness, gap, margin (flange width), cells (grid size across the longest side) }
// returns { V, I, box: { min, max }, cell } or null when there is no mold

export function autoformMesh(molds, opts = {}) {
  const t = Math.max(0.2, +opts.t || 1), gap = Math.max(0, +opts.gap || 0), margin = Math.max(0, opts.margin == null ? 5 : +opts.margin);
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const m of molds) for (let i = 0; i < m.V.length; i += 3) for (let k = 0; k < 3; k++) { const v = m.V[i + k]; if (v < min[k]) min[k] = v; if (v > max[k]) max[k] = v; }
  if (!(max[0] > min[0])) return null;
  const z0 = min[2];
  // the sheet: the mold's footprint plus the flange (and room for the sheet's own wall)
  const pad = margin + gap + t;
  const x0 = min[0] - pad, y0 = min[1] - pad, W = max[0] - min[0] + 2 * pad, D = max[1] - min[1] + 2 * pad;
  const cells = Math.max(40, Math.min(260, opts.cells || 180));
  const h = Math.max(0.2, Math.max(W, D) / cells);
  const nx = Math.ceil(W / h), ny = Math.ceil(D / h);
  const hx = W / nx, hy = D / ny, NX = nx + 1, NY = ny + 1;
  // the mold's top surface on the grid (its highest point over each grid point)
  const H = new Float32Array(NX * NY).fill(z0);
  for (const m of molds) {
    const V = m.V, I = m.I;
    for (let f = 0; f < I.length; f += 3) {
      const a = I[f] * 3, b = I[f + 1] * 3, c = I[f + 2] * 3;
      const ax = V[a], ay = V[a + 1], az = V[a + 2], bx = V[b], by = V[b + 1], bz = V[b + 2], cx = V[c], cy = V[c + 1], cz = V[c + 2];
      const den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(den) < 1e-12) continue;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / hx)), i1 = Math.min(nx, Math.floor((Math.max(ax, bx, cx) - x0) / hx));
      const j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - y0) / hy)), j1 = Math.min(ny, Math.floor((Math.max(ay, by, cy) - y0) / hy));
      for (let j = j0; j <= j1; j++) {
        const py = y0 + j * hy;
        for (let i = i0; i <= i1; i++) {
          const px = x0 + i * hx;
          const l1 = ((by - cy) * (px - cx) + (cx - bx) * (py - cy)) / den;
          const l2 = ((cy - ay) * (px - cx) + (ax - cx) * (py - cy)) / den;
          const l3 = 1 - l1 - l2;
          if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue;
          const z = l1 * az + l2 * bz + l3 * cz, k = j * NX + i;
          if (z > H[k]) H[k] = z;
        }
      }
    }
  }
  // the table counts as one gap lower, so with the gap kept off the mold the inside still lands
  // on the table round it (and runs smoothly from one to the other)
  const tableZ = z0 - gap;
  for (let k = 0; k < H.length; k++) if (H[k] <= z0 + 1e-6) H[k] = tableZ;
  // a surface `rho` away from the mold, square to it: the highest a ball of that radius reaches
  // when it rests on the mold over each point
  function offset(rho) {
    if (rho <= 1e-9) return Float32Array.from(H);
    const out = new Float32Array(NX * NY);
    const ri = Math.ceil(rho / hx), rj = Math.ceil(rho / hy), ker = [];
    for (let dj = -rj; dj <= rj; dj++) for (let di = -ri; di <= ri; di++) { const d2 = (di * hx) ** 2 + (dj * hy) ** 2; if (d2 <= rho * rho) ker.push(di, dj, Math.sqrt(rho * rho - d2)); }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      let best = -Infinity;
      for (let q = 0; q < ker.length; q += 3) {
        const ii = i + ker[q], jj = j + ker[q + 1];
        const v = (ii < 0 || jj < 0 || ii > nx || jj > ny ? tableZ : H[jj * NX + ii]) + ker[q + 2];
        if (v > best) best = v;
      }
      out[j * NX + i] = best;
    }
    return out;
  }
  const inner = offset(gap), outer = offset(gap + t);
  for (let k = 0; k < inner.length; k++) { inner[k] = Math.max(z0, inner[k]); outer[k] = Math.max(outer[k], inner[k] + t * 0.5); }
  // the solid: outside on top, inside underneath, walls round the edge
  const V = new Float32Array(NX * NY * 2 * 3), Itri = [];
  for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i, x = x0 + i * hx, y = y0 + j * hy;
    V.set([x, y, outer[k]], k * 3);
    V.set([x, y, inner[k]], (NX * NY + k) * 3);
  }
  const top = (i, j) => j * NX + i, bot = (i, j) => NX * NY + j * NX + i;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = top(i, j), b = top(i + 1, j), c = top(i + 1, j + 1), d = top(i, j + 1);
    Itri.push(a, b, c, a, c, d);
    const A = bot(i, j), B = bot(i + 1, j), C = bot(i + 1, j + 1), Dd = bot(i, j + 1);
    Itri.push(A, C, B, A, Dd, C);
  }
  // the edge, counter-clockwise seen from above (outside to the right)
  const ring = [];
  for (let i = 0; i < nx; i++) ring.push([i, 0]);
  for (let j = 0; j < ny; j++) ring.push([nx, j]);
  for (let i = nx; i > 0; i--) ring.push([i, ny]);
  for (let j = ny; j > 0; j--) ring.push([0, j]);
  for (let q = 0; q < ring.length; q++) {
    const [pi, pj] = ring[q], [qi, qj] = ring[(q + 1) % ring.length];
    const bp = bot(pi, pj), bq = bot(qi, qj), tp = top(pi, pj), tq = top(qi, qj);
    Itri.push(bp, bq, tq, bp, tq, tp);
  }
  return { V, I: Uint32Array.from(Itri), box: { min: [x0, y0, z0], max: [x0 + W, y0 + D, Math.max(...outer)] }, cell: Math.max(hx, hy) };
}
