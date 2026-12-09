// QR codes for the JumpStart 3D Academy (v3.0.8.3): a small encoder (byte mode, error correction
// level M, versions 1–15; no libraries, works offline). Class Quest has the matching camera reader.
// ------------------------------------------------------------------ shared tables
const QR_EC_M = [null, [10, 1, 16, 0, 0], [16, 1, 28, 0, 0], [26, 1, 44, 0, 0], [18, 2, 32, 0, 0], [24, 2, 43, 0, 0], [16, 4, 27, 0, 0], [18, 4, 31, 0, 0], [22, 2, 38, 2, 39], [22, 3, 36, 2, 37], [26, 4, 43, 1, 44], [30, 1, 50, 4, 51], [22, 6, 36, 2, 37], [22, 8, 37, 1, 38], [24, 4, 40, 5, 41], [24, 5, 41, 5, 42]];
const QR_ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62], [6, 26, 46, 66], [6, 26, 48, 70]];
const GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
(() => { let x = 1; for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]; })();
const gmul = (a, b) => (a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0);
const qrMask = (m, x, y) => [(x + y) % 2 === 0, y % 2 === 0, x % 3 === 0, (x + y) % 3 === 0, (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, ((x * y) % 2) + ((x * y) % 3) === 0, (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (((x + y) % 2) + ((x * y) % 3)) % 2 === 0][m];
function qrFormatBits(mask) { // level M = 00
  const data = (0 << 3) | mask; let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
function qrVersionBits(v) { let rem = v; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25); return (v << 12) | rem; }
// which modules are fixed patterns (finders, timing, alignment, format, version)
function qrFunctionMap(v) {
  const n = v * 4 + 17, f = Array.from({ length: n }, () => new Uint8Array(n));
  const set = (x, y) => { if (x >= 0 && y >= 0 && x < n && y < n) f[y][x] = 1; };
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) set(cx + dx, cy + dy);
  for (let i = 0; i < n; i++) { set(6, i); set(i, 6); }
  const al = QR_ALIGN[v];
  for (const ay of al) for (const ax of al) { if ((ax === 6 && ay === 6) || (ax === 6 && ay === n - 7) || (ax === n - 7 && ay === 6)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy); }
  for (let i = 0; i < 9; i++) { set(8, i); set(i, 8); }
  for (let i = 0; i < 8; i++) { set(n - 1 - i, 8); set(8, n - 1 - i); }
  if (v >= 7) for (let i = 0; i < 18; i++) { const a = n - 11 + (i % 3), b = Math.floor(i / 3); set(a, b); set(b, a); }
  return f;
}
function rsDivisor(deg) {
  const r = new Uint8Array(deg); r[deg - 1] = 1; let root = 1;
  for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { r[j] = gmul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; } root = gmul(root, 2); }
  return r;
}
function rsRemainder(data, div) {
  const r = new Uint8Array(div.length);
  for (const b of data) { const f = b ^ r[0]; r.copyWithin(0, 1); r[r.length - 1] = 0; for (let i = 0; i < r.length; i++) r[i] ^= gmul(div[i], f); }
  return r;
}

// ------------------------------------------------------------------ encoder
// text → { size, get(x, y) } (true = dark)
export function qrEncode(text) {
  const bytes = new TextEncoder().encode(text);
  let v = 1;
  for (; v <= 15; v++) { const e = QR_EC_M[v], cap = e[1] * e[2] + e[3] * e[4]; if (4 + (v <= 9 ? 8 : 16) + bytes.length * 8 <= cap * 8) break; }
  if (v > 15) throw new Error("Too much text for a QR code");
  const e = QR_EC_M[v], cap = e[1] * e[2] + e[3] * e[4];
  const bits = []; const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  put(4, 4); put(bytes.length, v <= 9 ? 8 : 16); for (const b of bytes) put(b, 8);
  put(0, Math.min(4, cap * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const data = []; for (let i = 0; i < bits.length; i += 8) { let b = 0; for (let k = 0; k < 8; k++) b = (b << 1) | bits[i + k]; data.push(b); }
  for (let p = 0; data.length < cap; p++) data.push(p % 2 ? 0x11 : 0xec);
  // blocks, error correction, interleave
  const blocks = [], div = rsDivisor(e[0]); let k = 0;
  for (let g = 0; g < 2; g++) for (let b = 0; b < e[1 + g * 2]; b++) { const d = data.slice(k, k + e[2 + g * 2]); k += d.length; blocks.push({ d, ec: rsRemainder(d, div) }); }
  const cw = [], maxD = Math.max(...blocks.map((b) => b.d.length));
  for (let i = 0; i < maxD; i++) for (const b of blocks) if (i < b.d.length) cw.push(b.d[i]);
  for (let i = 0; i < e[0]; i++) for (const b of blocks) cw.push(b.ec[i]);
  // lay out
  const n = v * 4 + 17, fn = qrFunctionMap(v), base = Array.from({ length: n }, () => new Uint8Array(n));
  const fin = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= n || y >= n) continue; const d = Math.max(Math.abs(dx), Math.abs(dy)); base[y][x] = d !== 2 && d !== 4 ? 1 : 0; } };
  fin(3, 3); fin(n - 4, 3); fin(3, n - 4);
  for (let i = 8; i < n - 8; i++) { base[6][i] = base[i][6] = i % 2 === 0 ? 1 : 0; }
  const al = QR_ALIGN[v];
  for (const ay of al) for (const ax of al) { if ((ax === 6 && ay === 6) || (ax === 6 && ay === n - 7) || (ax === n - 7 && ay === 6)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) base[ay + dy][ax + dx] = Math.max(Math.abs(dx), Math.abs(dy)) !== 1 ? 1 : 0; }
  if (v >= 7) { const vb = qrVersionBits(v); for (let i = 0; i < 18; i++) { const bit = (vb >>> i) & 1, a = n - 11 + (i % 3), b = Math.floor(i / 3); base[b][a] = bit; base[a][b] = bit; } }
  let bi = 0; const total = cw.length * 8;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - vert : vert;
      if (!fn[y][x] && bi < total) { base[y][x] = (cw[bi >>> 3] >>> (7 - (bi & 7))) & 1; bi++; }
    }
  }
  const withMask = (m) => {
    const g = base.map((r) => r.slice());
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fn[y][x] && qrMask(m, x, y)) g[y][x] ^= 1;
    const fb = qrFormatBits(m), bit = (i) => (fb >>> i) & 1;
    for (let i = 0; i <= 5; i++) g[i][8] = bit(i);
    g[7][8] = bit(6); g[8][8] = bit(7); g[8][7] = bit(8);
    for (let i = 9; i < 15; i++) g[8][14 - i] = bit(i);
    for (let i = 0; i < 8; i++) g[8][n - 1 - i] = bit(i);
    for (let i = 8; i < 15; i++) g[n - 15 + i][8] = bit(i);
    g[n - 8][8] = 1;
    return g;
  };
  let best = null, bestP = Infinity;
  for (let m = 0; m < 8; m++) { const g = withMask(m), p = qrPenalty(g); if (p < bestP) { bestP = p; best = g; } }
  return { size: n, version: v, get: (x, y) => !!best[y][x], grid: best };
}
function qrPenalty(g) {
  const n = g.length; let p = 0, dark = 0;
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < n; i++) {
    let run = 1;
    for (let j = 1; j <= n; j++) {
      const a = j < n ? (pass ? g[j][i] : g[i][j]) : -1, b = pass ? g[j - 1][i] : g[i][j - 1];
      if (a === b) run++; else { if (run >= 5) p += run - 2; run = 1; }
    }
  }
  for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const c = g[y][x]; if (c === g[y][x + 1] && c === g[y + 1][x] && c === g[y + 1][x + 1]) p += 3; }
  const pat = [1, 0, 1, 1, 1, 0, 1];
  for (let y = 0; y < n; y++) for (let x = 0; x + 6 < n; x++) {
    let h = true, v = true;
    for (let k = 0; k < 7; k++) { if (g[y][x + k] !== pat[k]) h = false; if (g[x + k][y] !== pat[k]) v = false; }
    if (h) p += 40; if (v) p += 40;
  }
  for (const r of g) for (const c of r) dark += c;
  p += Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  return p;
}


// draw a QR code on a canvas (dark modules, white border of 4 modules)
export function qrCanvas(q, px = 8, quiet = 4) {
  const c = document.createElement("canvas"), n = q.size, W = (n + quiet * 2) * px;
  c.width = c.height = W;
  const x = c.getContext("2d");
  x.fillStyle = "#fff"; x.fillRect(0, 0, W, W); x.fillStyle = "#000";
  for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.get(k, r)) x.fillRect((k + quiet) * px, (r + quiet) * px, px, px);
  return c;
}
