// jumpstart-3d: binary STL writer for import hand-offs (same as stlFile in archland.js, kept separate so his file stays untouched).
export function xform(parts, k, off) { return parts.map((p) => { const q = new Float32Array(p.pos.length); for (let i = 0; i < q.length; i += 3) { q[i] = (p.pos[i] - off[0]) * k; q[i + 1] = (p.pos[i + 1] - off[1]) * k; q[i + 2] = (p.pos[i + 2] - off[2]) * k; } return { ...p, pos: q }; }); }
export function stlFile(parts, k, off) {
  parts = xform(parts, k, off);
  const n = parts.reduce((a, p) => a + p.pos.length / 9, 0), dv = new DataView(new ArrayBuffer(84 + n * 50));
  dv.setUint32(80, n, true); let o = 84;
  for (const p of parts) for (let t = 0; t < p.pos.length; t += 9) {
    const P = p.pos, ux = P[t + 3] - P[t], uy = P[t + 4] - P[t + 1], uz = P[t + 5] - P[t + 2], vx = P[t + 6] - P[t], vy = P[t + 7] - P[t + 1], vz = P[t + 8] - P[t + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1;
    for (const f of [nx / l, ny / l, nz / l]) { dv.setFloat32(o, f, true); o += 4; }
    for (let i = 0; i < 9; i++) { dv.setFloat32(o, P[t + i], true); o += 4; }
    o += 2;
  }
  return new Uint8Array(dv.buffer);
}
