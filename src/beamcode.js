/*! Beamcode 1.0.0: send a file as a stream of screen codes, read back with a webcam. No libraries; works offline. */
(function (root) {
'use strict';
/* QR core for Beamcode: byte-mode QR codes, error correction L or M, versions 1-40, encoder and
   camera reader, no libraries. Generalised from JumpStart 3D's qr.js (encoder) and Class Quest's
   QR reader (finders, perspective, format, unmask, Reed-Solomon); tables checked against both. */
function QRCoreFactory() {
const EC = { L: [null, [7,1,19,0,0], [10,1,34,0,0], [15,1,55,0,0], [20,1,80,0,0], [26,1,108,0,0], [18,2,68,0,0], [20,2,78,0,0], [24,2,97,0,0], [30,2,116,0,0], [18,2,68,2,69], [20,4,81,0,0], [24,2,92,2,93], [26,4,107,0,0], [30,3,115,1,116], [22,5,87,1,88], [24,5,98,1,99], [28,1,107,5,108], [30,5,120,1,121], [28,3,113,4,114], [28,3,107,5,108], [28,4,116,4,117], [28,2,111,7,112], [30,4,121,5,122], [30,6,117,4,118], [26,8,106,4,107], [28,10,114,2,115], [30,8,122,4,123], [30,3,117,10,118], [30,7,116,7,117], [30,5,115,10,116], [30,13,115,3,116], [30,17,115,0,0], [30,17,115,1,116], [30,13,115,6,116], [30,12,121,7,122], [30,6,121,14,122], [30,17,122,4,123], [30,4,122,18,123], [30,20,117,4,118], [30,19,118,6,119]],
  M: [null, [10,1,16,0,0], [16,1,28,0,0], [26,1,44,0,0], [18,2,32,0,0], [24,2,43,0,0], [16,4,27,0,0], [18,4,31,0,0], [22,2,38,2,39], [22,3,36,2,37], [26,4,43,1,44], [30,1,50,4,51], [22,6,36,2,37], [22,8,37,1,38], [24,4,40,5,41], [24,5,41,5,42], [28,7,45,3,46], [28,10,46,1,47], [26,9,43,4,44], [26,3,44,11,45], [26,3,41,13,42], [26,17,42,0,0], [28,17,46,0,0], [28,4,47,14,48], [28,6,45,14,46], [28,8,47,13,48], [28,19,46,4,47], [28,22,45,3,46], [28,3,45,23,46], [28,21,45,7,46], [28,19,47,10,48], [28,2,46,29,47], [28,10,46,23,47], [28,14,46,21,47], [28,14,46,23,47], [28,12,47,26,48], [28,6,47,34,48], [28,29,46,14,47], [28,13,46,32,47], [28,40,47,7,48], [28,18,47,31,48]] };
const ALIGN = [null, [], [6,18], [6,22], [6,26], [6,30], [6,34], [6,22,38], [6,24,42], [6,26,46], [6,28,50], [6,30,54], [6,32,58], [6,34,62], [6,26,46,66], [6,26,48,70], [6,26,50,74], [6,30,54,78], [6,30,56,82], [6,30,58,86], [6,34,62,90], [6,28,50,72,94], [6,26,50,74,98], [6,30,54,78,102], [6,28,54,80,106], [6,32,58,84,110], [6,30,58,86,114], [6,34,62,90,118], [6,26,50,74,98,122], [6,30,54,78,102,126], [6,26,52,78,104,130], [6,30,56,82,108,134], [6,34,60,86,112,138], [6,30,58,86,114,142], [6,34,62,90,118,146], [6,30,54,78,102,126,150], [6,24,50,76,102,128,154], [6,28,54,80,106,132,158], [6,32,58,84,110,136,162], [6,26,54,82,110,138,166], [6,30,58,86,114,142,170]];
const LVL_BITS = { L: 1, M: 0 };
const GF_EXP = new Uint8Array(512), GF_LOG = new Uint8Array(256);
(() => { let x = 1; for (let i = 0; i < 255; i++) { GF_EXP[i] = x; GF_LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d; } for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255]; })();
const gmul = (a, b) => (a && b ? GF_EXP[GF_LOG[a] + GF_LOG[b]] : 0);
const MASKS = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x, y) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
function formatBits(lvl, mask) {
  const data = (LVL_BITS[lvl] << 3) | mask; let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}
function versionBits(v) { let rem = v; for (let i = 0; i < 12; i++) rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25); return (v << 12) | rem; }
const FORMATS = []; for (const l of ['L', 'M']) for (let m = 0; m < 8; m++) FORMATS.push({ l, m, bits: formatBits(l, m) });
const popcnt = (x) => { let d = 0; while (x) { d += x & 1; x >>>= 1; } return d; };
const fnCache = {};
function functionMap(v) {
  if (fnCache[v]) return fnCache[v];
  const n = v * 4 + 17, f = Array.from({ length: n }, () => new Uint8Array(n));
  const set = (x, y) => { if (x >= 0 && y >= 0 && x < n && y < n) f[y][x] = 1; };
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) set(cx + dx, cy + dy);
  for (let i = 0; i < n; i++) { set(6, i); set(i, 6); }
  const al = ALIGN[v];
  for (const ay of al) for (const ax of al) { if ((ax === 6 && ay === 6) || (ax === 6 && ay === n - 7) || (ax === n - 7 && ay === 6)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy); }
  for (let i = 0; i < 9; i++) { set(8, i); set(i, 8); }
  for (let i = 0; i < 8; i++) { set(n - 1 - i, 8); set(8, n - 1 - i); }
  if (v >= 7) for (let i = 0; i < 18; i++) { const a = n - 11 + (i % 3), b = Math.floor(i / 3); set(a, b); set(b, a); }
  return (fnCache[v] = f);
}
const divCache = {};
function rsDivisor(deg) {
  if (divCache[deg]) return divCache[deg];
  const r = new Uint8Array(deg); r[deg - 1] = 1; let root = 1;
  for (let i = 0; i < deg; i++) { for (let j = 0; j < deg; j++) { r[j] = gmul(r[j], root); if (j + 1 < deg) r[j] ^= r[j + 1]; } root = gmul(root, 2); }
  return (divCache[deg] = r);
}
function rsRemainder(data, div) {
  const r = new Uint8Array(div.length);
  for (const b of data) { const f = b ^ r[0]; r.copyWithin(0, 1); r[r.length - 1] = 0; for (let i = 0; i < r.length; i++) r[i] ^= gmul(div[i], f); }
  return r;
}
const capacity = (lvl, v) => { const e = EC[lvl][v]; return e[1] * e[2] + e[3] * e[4]; };
// the most bytes a code of this version and level holds
const maxBytes = (lvl, v) => capacity(lvl, v) - (v <= 9 ? 2 : 3);
// alphanumeric mode: 0-9 A-Z space $ % * + - . / :, 11 bits per 2 characters
const ALNUM = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
const alnumCC = (v) => (v <= 9 ? 9 : v <= 26 ? 11 : 13);
// the most alphanumeric characters a code of this version and level holds
const maxAlnum = (lvl, v) => { const bits = capacity(lvl, v) * 8 - 4 - alnumCC(v); return Math.floor(bits / 11) * 2 + (bits % 11 >= 6 ? 1 : 0); };
const isAlnum = (t) => { for (let i = 0; i < t.length; i++) if (ALNUM.indexOf(t[i]) < 0) return false; return true; };

// ------------------------------------------------------------------ encoder
// bytes → { size, version, level, mask, grid (rows of 0/1), get(x, y) }
// opts.mask: a fixed mask (0-7) skips the penalty search, which is much faster for big codes
// a string made only of ALNUM characters (e.g. Base45) is stored in alphanumeric mode
function encode(bytes, level = 'M', opts = {}) {
  const lvl = level === 'L' ? 'L' : 'M';
  const alnum = typeof bytes === 'string' && isAlnum(bytes), text = alnum ? bytes : null;
  if (typeof bytes === 'string' && !alnum) bytes = new TextEncoder().encode(bytes);
  const len = alnum ? text.length : bytes.length;
  let v = opts.minVersion || 1;
  for (; v <= 40; v++) if (len <= (alnum ? maxAlnum(lvl, v) : maxBytes(lvl, v))) break;
  if (v > 40) throw new Error('Too much data for one QR code');
  const e = EC[lvl][v], cap = capacity(lvl, v), cb = v <= 9 ? 8 : 16;
  const data = new Uint8Array(cap); let bit = 0;
  const put = (val, len) => { for (let i = len - 1; i >= 0; i--) { if ((val >>> i) & 1) data[bit >>> 3] |= 0x80 >>> (bit & 7); bit++; } };
  if (alnum) {
    put(2, 4); put(text.length, alnumCC(v));
    for (let i = 0; i + 1 < text.length; i += 2) put(ALNUM.indexOf(text[i]) * 45 + ALNUM.indexOf(text[i + 1]), 11);
    if (text.length & 1) put(ALNUM.indexOf(text[text.length - 1]), 6);
  } else { put(4, 4); put(bytes.length, cb); for (let i = 0; i < bytes.length; i++) put(bytes[i], 8); }
  bit += Math.min(4, cap * 8 - bit); bit = (bit + 7) & ~7;
  for (let p = 0, k = bit >>> 3; k < cap; k++, p++) data[k] = p % 2 ? 0x11 : 0xec;
  const blocks = [], div = rsDivisor(e[0]); let k = 0;
  for (let g = 0; g < 2; g++) for (let b = 0; b < e[1 + g * 2]; b++) { const d = data.subarray(k, k + e[2 + g * 2]); k += d.length; blocks.push({ d, ec: rsRemainder(d, div) }); }
  const cw = new Uint8Array(blocks.reduce((a, b) => a + b.d.length + b.ec.length, 0)); let ci = 0;
  const maxD = Math.max(...blocks.map((b) => b.d.length));
  for (let i = 0; i < maxD; i++) for (const b of blocks) if (i < b.d.length) cw[ci++] = b.d[i];
  for (let i = 0; i < e[0]; i++) for (const b of blocks) cw[ci++] = b.ec[i];
  const n = v * 4 + 17, fn = functionMap(v), base = Array.from({ length: n }, () => new Uint8Array(n));
  const fin = (cx, cy) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const x = cx + dx, y = cy + dy; if (x < 0 || y < 0 || x >= n || y >= n) continue; const d = Math.max(Math.abs(dx), Math.abs(dy)); base[y][x] = d !== 2 && d !== 4 ? 1 : 0; } };
  fin(3, 3); fin(n - 4, 3); fin(3, n - 4);
  for (let i = 8; i < n - 8; i++) { base[6][i] = base[i][6] = i % 2 === 0 ? 1 : 0; }
  const al = ALIGN[v];
  for (const ay of al) for (const ax of al) { if ((ax === 6 && ay === 6) || (ax === 6 && ay === n - 7) || (ax === n - 7 && ay === 6)) continue; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) base[ay + dy][ax + dx] = Math.max(Math.abs(dx), Math.abs(dy)) !== 1 ? 1 : 0; }
  if (v >= 7) { const vb = versionBits(v); for (let i = 0; i < 18; i++) { const b2 = (vb >>> i) & 1, a = n - 11 + (i % 3), b = Math.floor(i / 3); base[b][a] = b2; base[a][b] = b2; } }
  let bi = 0; const total = cw.length * 8;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - vert : vert;
      if (!fn[y][x] && bi < total) { base[y][x] = (cw[bi >>> 3] >>> (7 - (bi & 7))) & 1; bi++; }
    }
  }
  const withMask = (m) => {
    const g = base.map((r) => r.slice()), mf = MASKS[m];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fn[y][x] && mf(x, y)) g[y][x] ^= 1;
    const fb = formatBits(lvl, m), b = (i) => (fb >>> i) & 1;
    for (let i = 0; i <= 5; i++) g[i][8] = b(i);
    g[7][8] = b(6); g[8][8] = b(7); g[8][7] = b(8);
    for (let i = 9; i < 15; i++) g[8][14 - i] = b(i);
    for (let i = 0; i < 8; i++) g[8][n - 1 - i] = b(i);
    for (let i = 8; i < 15; i++) g[n - 15 + i][8] = b(i);
    g[n - 8][8] = 1;
    return g;
  };
  let best = null, bestP = Infinity, bestM = 0;
  if (opts.mask != null) { bestM = opts.mask & 7; best = withMask(bestM); }
  else for (let m = 0; m < 8; m++) { const g = withMask(m), p = penalty(g); if (p < bestP) { bestP = p; best = g; bestM = m; } }
  return { size: n, version: v, level: lvl, mask: bestM, grid: best, get: (x, y) => !!best[y][x] };
}
function penalty(g) {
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

// ------------------------------------------------------------------ reader
// ImageData-like {width, height, data (RGBA)} → { bytes, version, level, corners } or null
// opts.maxSide: pictures wider than this are shrunk first (default 1400);
// opts.invert: also try light-on-dark codes (default true); opts.budget: grid reads to try before giving up (default 600);
// opts.diag: an object that gets seen (a code's three corners were found) and ms (its module size, in pixels)
function decode(img, opts = {}) {
  const { width: W0, height: H0, data } = img, maxSide = opts.maxSide || 1400;
  const sc = Math.max(1, Math.ceil(Math.max(W0, H0) / maxSide)), W = Math.floor(W0 / sc), H = Math.floor(H0 / sc);
  const gray = new Uint8Array(W * H);
  if (sc === 1) for (let i = 0, j = 0; i < gray.length; i++, j += 4) gray[i] = (data[j] * 77 + data[j + 1] * 150 + data[j + 2] * 29) >> 8;
  else for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let dy = 0; dy < sc; dy++) for (let dx = 0; dx < sc; dx++) { const i = ((y * sc + dy) * W0 + x * sc + dx) * 4; s += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114; } gray[y * W + x] = s / (sc * sc); }
  const invs = opts.invert === false ? [false] : [false, true], budget = { n: opts.budget || 600 }, diag = opts.diag || {};
  for (const win of [Math.max(9, (Math.min(W, H) / 10) | 1), Math.max(9, (Math.min(W, H) / 5) | 1), 0]) {
    const bin = binarize(gray, W, H, win);
    for (const inv of invs) {
      if (inv) for (let i = 0; i < bin.length; i++) bin[i] ^= 1;
      const r = decodeBinary(bin, W, H, budget, diag); if (diag.ms && !diag.msScaled) { diag.ms *= sc; diag.msScaled = true; } if (budget.n <= 0) return null;
      if (r) { if (sc !== 1) r.corners = r.corners.map((p) => ({ x: p.x * sc, y: p.y * sc })); return r; }
    }
  }
  return null;
}
// the text of a code (Class Quest's Academy codes), or null
function decodeText(img, opts) { const r = decode(img, opts); if (!r) return null; try { return new TextDecoder('utf-8', { fatal: false }).decode(r.bytes); } catch (e) { return null; } }
function binarize(gray, W, H, win) {
  const bin = new Uint8Array(W * H);
  if (!win) {
    const hist = new Array(256).fill(0); for (const g of gray) hist[g | 0]++;
    let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sB = 0, wB = 0, best = 0, th = 128;
    for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = gray.length - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, b = wB * wF * (mB - mF) * (mB - mF); if (b > best) { best = b; th = t; } }
    for (let i = 0; i < gray.length; i++) bin[i] = gray[i] <= th ? 1 : 0;
    return bin;
  }
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += gray[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + row; } }
  const r = win >> 1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(W, x + r + 1), y0 = Math.max(0, y - r), y1 = Math.min(H, y + r + 1);
    const s = I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0], m = s / ((x1 - x0) * (y1 - y0));
    bin[y * W + x] = gray[y * W + x] < m * 0.92 ? 1 : 0;
  }
  return bin;
}
function decodeBinary(bin, W, H, B, diag) {
  const at = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? bin[(y | 0) * W + (x | 0)] : 0);
  const ratioOk = (c) => { const t = c[0] + c[1] + c[2] + c[3] + c[4]; if (t < 7) return false; const m = t / 7, v = m / 1.6; return Math.abs(m - c[0]) < v && Math.abs(m - c[1]) < v && Math.abs(3 * m - c[2]) < 3 * v && Math.abs(m - c[3]) < v && Math.abs(m - c[4]) < v; };
  const found = [];
  const step = Math.max(1, Math.floor(H / 400));
  for (let y = 0; y < H; y += step) {
    let c = [0, 0, 0, 0, 0], cur = 0;
    for (let x = 0; x < W; x++) {
      if (bin[y * W + x]) { if (cur & 1) cur++; c[cur]++; }
      else if (!(cur & 1)) {
        if (cur === 4) { tryAt(x, y, c); c = [c[2], c[3], c[4], 1, 0]; cur = 3; }
        else { cur++; c[cur]++; }
      } else c[cur]++;
    }
    if (cur === 4) tryAt(W, y, c);
  }
  function tryAt(xEnd, y, c) {
    if (!ratioOk(c)) return;
    const cx = xEnd - c[4] - c[3] - c[2] / 2, mod = (c[0] + c[1] + c[2] + c[3] + c[4]) / 7;
    const v = runsAround(cx, y, 0, 1, mod * 4); if (!v) return;
    const cy = v.center;
    const h = runsAround(cx, cy, 1, 0, mod * 4); if (!h) return;
    const d = runsAround(h.center, cy, 1, 1, mod * 4); if (!d) return;
    const ms = (v.total + h.total) / 14;
    for (const f of found) if (Math.hypot(f.x - h.center, f.y - cy) < ms * 3 && Math.abs(f.ms - ms) < ms * 0.6) { f.x = (f.x * f.n + h.center) / (f.n + 1); f.y = (f.y * f.n + cy) / (f.n + 1); f.ms = (f.ms * f.n + ms) / (f.n + 1); f.n++; return; }
    found.push({ x: h.center, y: cy, ms, n: 1 });
  }
  function runsAround(cx, cy, dx, dy, maxC) {
    if (!at(cx, cy)) return null;
    const c = [0, 0, 0, 0, 0];
    let k = 0; while (at(cx - dx * k, cy - dy * k) && k <= maxC) { c[2]++; k++; }
    const back2 = k; while (!at(cx - dx * k, cy - dy * k) && k - back2 <= maxC && inside(cx - dx * k, cy - dy * k)) { c[1]++; k++; }
    const back1 = k; while (at(cx - dx * k, cy - dy * k) && k - back1 <= maxC) { c[0]++; k++; }
    let j = 1; while (at(cx + dx * j, cy + dy * j) && j <= maxC) { c[2]++; j++; }
    const f2 = j; while (!at(cx + dx * j, cy + dy * j) && j - f2 <= maxC && inside(cx + dx * j, cy + dy * j)) { c[3]++; j++; }
    const f1 = j; while (at(cx + dx * j, cy + dy * j) && j - f1 <= maxC) { c[4]++; j++; }
    if (!c[0] || !c[1] || !c[3] || !c[4] || !ratioOk(c)) return null;
    const lo = -(back2 - 1), hi = f2 - 1, mid = (lo + hi) / 2;
    return { center: (dx ? cx : cy) + mid * (dx || dy), total: c[0] + c[1] + c[2] + c[3] + c[4] };
  }
  function inside(x, y) { return x >= 0 && y >= 0 && x < W && y < H; }
  if (found.length < 3) return null;
  // the three that make the best right-angled corner
  const cand = found.slice().sort((a, b) => b.n - a.n).slice(0, 10);
  let best = null, bestScore = Infinity;
  for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) for (let k = j + 1; k < cand.length; k++) {
    const P = [cand[i], cand[j], cand[k]];
    const msA = (P[0].ms + P[1].ms + P[2].ms) / 3;
    if (P.some((p) => Math.abs(p.ms - msA) > msA * 0.5)) continue;
    const d = [[0, 1], [1, 2], [0, 2]].map(([a, b]) => Math.hypot(P[a].x - P[b].x, P[a].y - P[b].y));
    const li = d.indexOf(Math.max(...d)), tl = li === 0 ? 2 : li === 1 ? 0 : 1, o = [0, 1, 2].filter((q) => q !== tl);
    const a = d.filter((_, q) => q !== li), hyp = d[li];
    if (Math.min(...a) < msA * 10) continue;
    const score = Math.abs(a[0] - a[1]) / Math.max(...a) + Math.abs(hyp - Math.hypot(a[0], a[1])) / hyp;
    if (score < bestScore) { bestScore = score; best = { tl: P[tl], b: P[o[0]], c: P[o[1]] }; }
  }
  if (!best || bestScore > 0.5) return null;
  let { tl, b: tr, c: bl } = best;
  if ((tr.x - tl.x) * (bl.y - tl.y) - (tr.y - tl.y) * (bl.x - tl.x) < 0) [tr, bl] = [bl, tr];
  const along = (A, B) => {
    const L = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / L, uy = (B.y - A.y) / L, lim = A.ms * 6;
    const half = (sx) => { let k = 0, st = 0; while (k < lim) { const d = at(A.x + ux * sx * k, A.y + uy * sx * k); if (st === 0 && !d) st = 1; else if (st === 1 && d) st = 2; else if (st === 2 && !d) return k; k += 0.5; } return null; };
    const a1 = half(1), a2 = half(-1);
    return a1 && a2 ? (a1 + a2) / 7 : null;
  };
  const mss = [along(tl, tr), along(tr, tl), along(tl, bl), along(bl, tl)].filter(Boolean);
  const ms = mss.length ? mss.reduce((a, b) => a + b, 0) / mss.length : (tl.ms + tr.ms + bl.ms) / 3;
  if (diag && !diag.seen) { diag.seen = true; diag.ms = ms; }
  const d1 = Math.hypot(tr.x - tl.x, tr.y - tl.y) / ms, d2 = Math.hypot(bl.x - tl.x, bl.y - tl.y) / ms;
  let dim = Math.round((d1 + d2) / 2) + 7;
  switch (dim & 3) { case 0: dim++; break; case 2: dim--; break; case 3: dim += 2; break; }
  // versions 7+ carry their version: read it near the top-right and bottom-left finders
  const tried = new Set();
  const order = [];
  for (const dd of [0, -4, 4, -8, 8, -12, 12]) { const n = dim + dd, v = (n - 17) / 4; if (v >= 1 && v <= 40) order.push(v); }
  for (const v of order.slice(0, 5)) {
    if (v < 7) continue;
    const got = readVersion(v);
    if (got && !tried.has(got)) { tried.add(got); const r = readGrid(got * 4 + 17, got); if (r) return r; }
  }
  for (const v of order) { if (tried.has(v)) continue; tried.add(v); const r = readGrid(v * 4 + 17, v); if (r) return r; }
  return null;
  function affine(n) { const ux = [(tr.x - tl.x) / (n - 7), (tr.y - tl.y) / (n - 7)], uy = [(bl.x - tl.x) / (n - 7), (bl.y - tl.y) / (n - 7)]; return { ux, uy }; }
  function readVersion(vGuess) {
    const n = vGuess * 4 + 17, { ux, uy } = affine(n);
    // around the top-right finder (its centre is module n-3.5, 3.5)
    const pTR = (x, y) => [tr.x + ux[0] * (x - (n - 3.5)) + uy[0] * (y - 3.5), tr.y + ux[1] * (x - (n - 3.5)) + uy[1] * (y - 3.5)];
    const pBL = (x, y) => [bl.x + ux[0] * (x - 3.5) + uy[0] * (y - (n - 3.5)), bl.y + ux[1] * (x - 3.5) + uy[1] * (y - (n - 3.5))];
    let a = 0, b = 0;
    for (let i = 0; i < 18; i++) {
      const xa = n - 11 + (i % 3), yb = Math.floor(i / 3);
      const p = pTR(xa + 0.5, yb + 0.5); if (at(p[0], p[1])) a |= 1 << i;
      const q = pBL(yb + 0.5, xa + 0.5); if (at(q[0], q[1])) b |= 1 << i;
    }
    let bestV = 0, bestD = 4;
    for (let v = 7; v <= 40; v++) { const vb = versionBits(v); const d = Math.min(popcnt(vb ^ a), popcnt(vb ^ b)); if (d < bestD) { bestD = d; bestV = v; } }
    return bestV || null;
  }
  function readGrid(n, ver) {
    const br = { x: tr.x - tl.x + bl.x, y: tr.y - tl.y + bl.y };
    let src, starts;
    if (ver >= 2) {
      const k = 1 - 3 / (n - 7), ex = tl.x + k * (br.x - tl.x), ey = tl.y + k * (br.y - tl.y);
      const ap = findAlign(ex, ey, ms);
      src = [[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5], [n - 6.5, n - 6.5]];
      starts = ap ? [[ap.x, ap.y], [ex, ey]] : [[ex, ey]];
    } else { src = [[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5], [n - 3.5, n - 3.5]]; starts = [[br.x, br.y]]; }
    const { ux, uy } = affine(n);
    const offs = [[0, 0]];
    for (let r = 0.75; r <= 3.01; r += 0.75) for (let a = -r; a <= r + 1e-9; a += 0.75) for (let b = -r; b <= r + 1e-9; b += 0.75) if (Math.max(Math.abs(a), Math.abs(b)) > r - 0.7) offs.push([a, b]);
    const grid = Array.from({ length: n }, () => new Uint8Array(n));
    let formatFails = 0;
    for (const st of starts) for (const [a, b] of offs) {
      const p4 = [st[0] + ux[0] * a + uy[0] * b, st[1] + ux[1] * a + uy[1] * b];
      const T = quadToQuad(src, [[tl.x, tl.y], [tr.x, tr.y], [bl.x, bl.y], p4]);
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const q = T(x + 0.5, y + 0.5); grid[y][x] = at(q[0], q[1]); }
      const r = readCodes(grid, n, ver);
      if (--B.n <= 0) return null;
      if (r === 'nofmt') { if (++formatFails > 6) return null; continue; }
      if (r) { const c = [T(0, 0), T(n, 0), T(n, n), T(0, n)].map((q) => ({ x: q[0], y: q[1] })); return { bytes: r.bytes, version: ver, level: r.level, corners: c }; }
    }
    return null;
  }
  function findAlign(ex, ey, ms) {
    const R = Math.ceil(ms * 6);
    let best = null;
    for (let y = Math.round(ey - R); y <= ey + R; y++) for (let x = Math.round(ex - R); x <= ex + R; x++) {
      if (!at(x, y)) continue;
      const ok = (dx, dy) => { let k = 1, l = 0, d = 0; while (at(x + dx * k, y + dy * k) && k < ms * 2) k++; const c1 = k; while (!at(x + dx * k, y + dy * k) && k - c1 < ms * 2) { l++; k++; } const c2 = k; while (at(x + dx * k, y + dy * k) && k - c2 < ms * 2) { d++; k++; } return l > ms * 0.4 && l < ms * 1.8 && d > ms * 0.4 && c1 < ms * 1.6; };
      if (ok(1, 0) && ok(-1, 0) && ok(0, 1) && ok(0, -1)) { const s = Math.hypot(x - ex, y - ey); if (!best || s < best.s) best = { x: x + 0.5, y: y + 0.5, s }; }
    }
    return best;
  }
}
function quadToQuad(src, dst) {
  const sq2q = (p) => {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p;
    const dx3 = x0 - x1 + x3 - x2, dy3 = y0 - y1 + y3 - y2;
    if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) return [x1 - x0, x2 - x0, x0, y1 - y0, y2 - y0, y0, 0, 0, 1];
    const dx1 = x1 - x3, dx2 = x2 - x3, dy1 = y1 - y3, dy2 = y2 - y3, den = dx1 * dy2 - dx2 * dy1;
    const g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
    return [x1 - x0 + g * x1, x2 - x0 + h * x2, x0, y1 - y0 + g * y1, y2 - y0 + h * y2, y0, g, h, 1];
  };
  const A = sq2q(dst), B = sq2q(src);
  const [a, b, c, d, e, f, g, h, i] = B;
  const Bi = [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
  const M = (P, Q) => [P[0] * Q[0] + P[1] * Q[3] + P[2] * Q[6], P[0] * Q[1] + P[1] * Q[4] + P[2] * Q[7], P[0] * Q[2] + P[1] * Q[5] + P[2] * Q[8], P[3] * Q[0] + P[4] * Q[3] + P[5] * Q[6], P[3] * Q[1] + P[4] * Q[4] + P[5] * Q[7], P[3] * Q[2] + P[4] * Q[5] + P[5] * Q[8], P[6] * Q[0] + P[7] * Q[3] + P[8] * Q[6], P[6] * Q[1] + P[7] * Q[4] + P[8] * Q[7], P[6] * Q[2] + P[7] * Q[5] + P[8] * Q[8]];
  const T = M(A, Bi);
  return (x, y) => { const w = T[6] * x + T[7] * y + T[8]; return [(T[0] * x + T[1] * y + T[2]) / w, (T[3] * x + T[4] * y + T[5]) / w]; };
}
// grid of modules → { bytes, level }, 'nofmt' when the format can't be read, or null
function readCodes(grid, n, ver) {
  let fmt1 = 0, fmt2 = 0;
  { const seq = []; for (let i = 0; i <= 5; i++) seq.push(grid[i][8]); seq.push(grid[7][8], grid[8][8], grid[8][7]); for (let i = 9; i < 15; i++) seq.push(grid[8][14 - i]); seq.forEach((v, i) => (fmt1 |= v << i)); }
  { const seq = []; for (let i = 0; i < 8; i++) seq.push(grid[8][n - 1 - i]); for (let i = 8; i < 15; i++) seq.push(grid[n - 15 + i][8]); seq.forEach((v, i) => (fmt2 |= v << i)); }
  let F = null, bestD = 99;
  for (const f of FORMATS) for (const g of [fmt1, fmt2]) { const d = popcnt(f.bits ^ g); if (d < bestD) { bestD = d; F = f; } }
  if (bestD > 3) return 'nofmt';
  const fn = functionMap(ver), e = EC[F.l][ver], mf = MASKS[F.m];
  const nb = e[1] + e[3], total = e[1] * (e[2] + e[0]) + e[3] * (e[4] + e[0]);
  const cw = new Uint8Array(total); let bi = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - vert : vert;
      if (!fn[y][x]) { if (bi < total * 8 && (grid[y][x] ^ (mf(x, y) ? 1 : 0))) cw[bi >>> 3] |= 0x80 >>> (bi & 7); bi++; }
    }
  }
  const lens = []; for (let g = 0; g < 2; g++) for (let b = 0; b < e[1 + g * 2]; b++) lens.push(e[2 + g * 2]);
  const blocks = lens.map((L) => ({ d: [], ec: [], L }));
  let p = 0; const maxD = Math.max(...lens);
  for (let i = 0; i < maxD; i++) for (const b of blocks) if (i < b.L) b.d.push(cw[p++]);
  for (let i = 0; i < e[0]; i++) for (const b of blocks) b.ec.push(cw[p++]);
  const data = [];
  for (const b of blocks) { const fixed = rsCorrect([...b.d, ...b.ec], e[0]); if (!fixed) return null; for (let i = 0; i < b.L; i++) data.push(fixed[i]); }
  let bp = 0; const rd = (len) => { let v = 0; for (let i = 0; i < len; i++) { v = (v << 1) | ((data[bp >>> 3] >>> (7 - (bp & 7))) & 1); bp++; } return v; };
  const out = [];
  while (bp + 4 <= data.length * 8) {
    const mode = rd(4);
    if (mode === 0) break;
    if (mode === 4) {
      const cnt = rd(ver <= 9 ? 8 : 16);
      if (bp + cnt * 8 > data.length * 8) return null;
      for (let i = 0; i < cnt; i++) out.push(rd(8));
    } else if (mode === 2) {
      const cnt = rd(alnumCC(ver));
      if (bp + Math.floor(cnt / 2) * 11 + (cnt & 1) * 6 > data.length * 8) return null;
      for (let i = 0; i + 1 < cnt; i += 2) { const x = rd(11), a = Math.floor(x / 45), b = x % 45; if (a > 44) return null; out.push(ALNUM.charCodeAt(a), ALNUM.charCodeAt(b)); }
      if (cnt & 1) { const x = rd(6); if (x > 44) return null; out.push(ALNUM.charCodeAt(x)); }
    } else if (mode === 1) {
      const cnt = rd(ver <= 9 ? 10 : ver <= 26 ? 12 : 14);
      for (let i = 0; i < cnt; i += 3) { const n = Math.min(3, cnt - i), x = rd(n === 3 ? 10 : n === 2 ? 7 : 4); out.push(...String(x).padStart(n, '0').split('').map((c) => c.charCodeAt(0))); }
    } else return null;
  }
  void nb;
  return { bytes: Uint8Array.from(out), level: F.l };
}
function rsCorrect(msg, nsym) {
  const synd = []; let err = false;
  for (let i = 0; i < nsym; i++) { let s = 0; for (const c of msg) s = gmul(s, GF_EXP[i]) ^ c; synd.push(s); if (s) err = true; }
  if (!err) return msg;
  let C = [1], B = [1], L = 0, m = 1, bb = 1;
  for (let n = 0; n < nsym; n++) {
    let d = synd[n]; for (let i = 1; i <= L; i++) d ^= gmul(C[i] || 0, synd[n - i]);
    if (d === 0) { m++; continue; }
    const T = C.slice(), coef = gmul(d, GF_EXP[255 - GF_LOG[bb]]);
    while (C.length < B.length + m) C.push(0);
    for (let i = 0; i < B.length; i++) C[i + m] ^= gmul(coef, B[i]);
    if (2 * L <= n) { L = n + 1 - L; B = T; bb = d; m = 1; } else m++;
  }
  const N = msg.length, pos = [];
  for (let i = 0; i < N; i++) { const xi = GF_EXP[(255 - i) % 255]; let s = 0; for (let k = C.length - 1; k >= 0; k--) s = gmul(s, xi) ^ (C[k] || 0); if (s === 0) pos.push(N - 1 - i); }
  if (pos.length !== L) return null;
  const out = msg.slice();
  const S = synd, Om = new Array(nsym).fill(0);
  for (let i = 0; i < nsym; i++) for (let j = 0; j <= i && j < C.length; j++) Om[i] ^= gmul(C[j] || 0, S[i - j]);
  for (const p of pos) {
    const xpow = N - 1 - p, X = GF_EXP[xpow], Xi = GF_EXP[(255 - xpow) % 255];
    let num = 0; for (let i = nsym - 1; i >= 0; i--) num = gmul(num, Xi) ^ Om[i];
    let den = 0; for (let i = 1; i < C.length; i += 2) den ^= gmul(C[i] || 0, GF_EXP[(GF_LOG[Xi] * (i - 1)) % 255]);
    if (!den) return null;
    out[p] ^= gmul(X, gmul(num, GF_EXP[255 - GF_LOG[den]]));
  }
  for (let i = 0; i < nsym; i++) { let s = 0; for (const c of out) s = gmul(s, GF_EXP[i]) ^ c; if (s) return null; }
  return out;
}
return { encode, decode, decodeText, maxBytes, maxAlnum };
}
const QRCore = QRCoreFactory();

/* Beamcode core: framing, compression, encryption, LT fountain coding. */
const BC = (() => {
  const M0 = 0x42, M1 = 0x43, VER = 2, HDR = 22; // "BC" v2
  const T_DATA = 0, T_META = 1;

  const CRC_T = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let j = 0; j < 8; j++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
  function crcRun(b, s, e, c) { for (let i = s; i < e; i++) c = CRC_T[(c ^ b[i]) & 255] ^ (c >>> 8); return c; }
  function frameCrc(f) { let c = crcRun(f, 0, 18, 0xFFFFFFFF); c = crcRun(f, HDR, f.length, c); return (c ^ 0xFFFFFFFF) >>> 0; }

  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const mix = (session, id) => (session ^ Math.imul(id, 0x9E3779B1) ^ 0x5bd1e995) >>> 0;

  // Robust soliton degree distribution as a CDF
  function solitonCDF(k) {
    const cdf = new Float64Array(k + 1);
    if (k === 1) { cdf[1] = 1; return cdf; }
    const c = 0.03, delta = 0.05;
    const R = c * Math.log(k / delta) * Math.sqrt(k);
    const spike = Math.max(1, Math.min(k, Math.floor(k / R)));
    const p = new Float64Array(k + 1); let sum = 0;
    for (let d = 1; d <= k; d++) {
      const rho = d === 1 ? 1 / k : 1 / (d * (d - 1));
      let tau = 0;
      if (d < spike) tau = R / (d * k); else if (d === spike) tau = R * Math.log(R / delta) / k;
      p[d] = rho + Math.max(0, tau); sum += p[d];
    }
    let acc = 0; for (let d = 1; d <= k; d++) { acc += p[d] / sum; cdf[d] = acc; }
    cdf[k] = 1; return cdf;
  }
  // small files: each symbol is a random half of the blocks (solved exactly by Gaussian elimination,
  // about k + 2 symbols); bigger files: robust soliton degrees (peeling, then elimination at the end)
  const DENSE_K = 64, GE_MAX = 1500;
  function indices(seed, k, cdf) {
    const r = rng(seed);
    if (k <= DENSE_K) { const out = []; for (let i = 0; i < k; i++) if (r() < 0.5) out.push(i); if (!out.length) out.push(Math.floor(r() * k)); return out; }
    const u = r();
    let lo = 1, hi = k; while (lo < hi) { const m = (lo + hi) >> 1; if (cdf[m] >= u) hi = m; else lo = m + 1; }
    const d = lo;
    if (d * 2 > k) { const a = new Uint32Array(k); for (let i = 0; i < k; i++) a[i] = i; for (let i = 0; i < d; i++) { const j = i + Math.floor(r() * (k - i)); const t = a[i]; a[i] = a[j]; a[j] = t; } return Array.from(a.subarray(0, d)); }
    const s = new Set(); while (s.size < d) s.add(Math.floor(r() * k)); return [...s];
  }
  function xorInto(dst, src, off, n) { // n multiple of 4, offsets aligned
    const d32 = new Int32Array(dst.buffer, dst.byteOffset, n >> 2), s32 = new Int32Array(src.buffer, src.byteOffset + off, n >> 2);
    for (let i = 0; i < d32.length; i++) d32[i] ^= s32[i];
  }

  // Base45 (RFC 9285): frames travel as text in QR alphanumeric mode, which every QR reader
  // (the browser's own BarcodeDetector included) hands back exactly
  const B45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';
  function b45enc(b) {
    let s = '';
    for (let i = 0; i + 1 < b.length; i += 2) { let n = b[i] * 256 + b[i + 1]; s += B45[n % 45]; n = Math.floor(n / 45); s += B45[n % 45] + B45[Math.floor(n / 45)]; }
    if (b.length & 1) { const n = b[b.length - 1]; s += B45[n % 45] + B45[Math.floor(n / 45)]; }
    return s;
  }
  function b45dec(s) {
    const n = s.length; if (n % 3 === 1) return null;
    const out = new Uint8Array(Math.floor(n / 3) * 2 + (n % 3 === 2 ? 1 : 0)); let o = 0;
    for (let i = 0; i < n; i += 3) {
      const c = B45.indexOf(s[i]), d = B45.indexOf(s[i + 1]); if (c < 0 || d < 0) return null;
      if (i + 2 < n) { const e = B45.indexOf(s[i + 2]); if (e < 0) return null; const v = c + d * 45 + e * 2025; if (v > 65535) return null; out[o++] = v >> 8; out[o++] = v & 255; }
      else { const v = c + d * 45; if (v > 255) return null; out[o++] = v; }
    }
    return out;
  }
  // what a reader returned (text, or bytes of text, or a raw binary frame from format-2 senders) → frame bytes
  function toFrame(x) {
    if (typeof x === 'string') return b45dec(x);
    if (!x || x.length < 2) return null;
    if (x[0] === M0 && x[1] === M1) return x;
    let s = ''; for (let i = 0; i < x.length; i++) s += String.fromCharCode(x[i]);
    return b45dec(s);
  }
  function buildFrame(type, session, k, bs, id, payload) {
    const f = new Uint8Array(HDR + payload.length), v = new DataView(f.buffer);
    f[0] = M0; f[1] = M1; f[2] = VER; f[3] = type;
    v.setUint32(4, session); v.setUint32(8, k); v.setUint16(12, bs); v.setUint32(14, id);
    f.set(payload, HDR); v.setUint32(18, frameCrc(f)); return f;
  }
  function parseFrame(b) {
    if (!b || b.length < HDR || b[0] !== M0 || b[1] !== M1) return null;
    if (b[2] !== VER) return { bad: true };
    const v = new DataView(b.buffer, b.byteOffset, b.length);
    if (frameCrc(b) !== v.getUint32(18)) return { bad: true };
    return { type: b[3] & 15, layout: b[3] >> 4, session: v.getUint32(4), k: v.getUint32(8), bs: v.getUint16(12), id: v.getUint32(14), payload: b.subarray(HDR) };
  }

  async function streamThrough(bytes, ts) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(ts)).arrayBuffer()); }
  async function deriveKey(pw, salt) {
    const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveKey']);
    return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: 250000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }
  const sha256 = async b => new Uint8Array(await crypto.subtle.digest('SHA-256', b));

  // details (e.g. {student, assignment}) travel inside the payload, so a password also protects them
  async function prepare(bytes, name, password, details) {
    const sha = await sha256(bytes);
    let data = bytes, flags = 0;
    const clean = details && Object.fromEntries(Object.entries(details).filter(([, v]) => v != null && String(v).trim() !== '').map(([k, v]) => [k, String(v).slice(0, 500)]));
    if (clean && Object.keys(clean).length) {
      const j = new TextEncoder().encode(JSON.stringify(clean)), env = new Uint8Array(6 + j.length + bytes.length);
      env[0] = 0xBE; env[1] = 0xA1; new DataView(env.buffer).setUint32(2, j.length); env.set(j, 6); env.set(bytes, 6 + j.length);
      data = env; flags |= 4;
    }
    const plain = data;
    try { const gz = await streamThrough(plain, new CompressionStream('gzip')); if (gz.length < plain.length * 0.97) { data = gz; flags |= 1; } } catch (e) { }
    const salt = new Uint8Array(16), iv = new Uint8Array(12);
    if (password) {
      crypto.getRandomValues(salt); crypto.getRandomValues(iv);
      data = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await deriveKey(password, salt), data)); flags |= 2;
    }
    return { data, flags, salt, iv, sha, origSize: bytes.length, name };
  }

  function metaPayload(p) {
    let nm = new TextEncoder().encode(p.name || 'file'); if (nm.length > 200) nm = nm.subarray(0, 200);
    const m = new Uint8Array(71 + nm.length), v = new DataView(m.buffer);
    m[0] = p.flags; v.setUint32(1, p.data.length); v.setUint32(5, p.origSize);
    m.set(p.salt, 9); m.set(p.iv, 25); m.set(p.sha, 37); v.setUint16(69, nm.length); m.set(nm, 71); return m;
  }
  function readMeta(m) {
    if (m.length < 71) return null; const v = new DataView(m.buffer, m.byteOffset, m.length); const n = v.getUint16(69);
    if (m.length < 71 + n) return null;
    return { flags: m[0], payloadLen: v.getUint32(1), origSize: v.getUint32(5), salt: m.slice(9, 25), iv: m.slice(25, 37), sha: m.slice(37, 69), name: new TextDecoder().decode(m.subarray(71, 71 + n)) };
  }

  class Encoder {
    constructor(prep, bs, layout = 0) {
      this.prep = prep; this.bs = bs; this.layout = layout; this.k = Math.max(1, Math.ceil(prep.data.length / bs));
      this.session = (crypto.getRandomValues(new Uint32Array(1))[0] >>> 0) || 1;
      this.cdf = solitonCDF(this.k); this.blocks = new Uint8Array(this.k * bs); this.blocks.set(prep.data);
      this.next = 1; this._mp = metaPayload(prep); this.meta = buildFrame(T_META | (layout << 4), this.session, this.k, bs, 0, this._mp);
    }
    // layout (0 one code, 1 2×2, 2 side by side) is a hint for receivers; changing it keeps the stream
    setLayout(layout) {
      this.layout = layout; this.meta = buildFrame(T_META | (layout << 4), this.session, this.k, this.bs, 0, this._mp);
    }
    symbol(id = this.next++) {
      const out = new Uint8Array(this.bs);
      for (const i of indices(mix(this.session, id), this.k, this.cdf)) xorInto(out, this.blocks, i * this.bs, this.bs);
      return buildFrame(T_DATA | (this.layout << 4), this.session, this.k, this.bs, id, out);
    }
  }

  class Decoder {
    constructor() { this.reset(); }
    reset() { this.ignore = this.ignore || new Set(); this.session = null; this.k = 0; this.meta = null; this.got = 0; this.known = 0; this.seen = new Set(); this.stats = { read: 0, bad: 0, dup: 0, other: 0, repeat: 0 }; }
    get done() { return this.k > 0 && this.known === this.k && !!this.meta; }
    push(bytes) {
      const f = parseFrame(toFrame(bytes)); this.stats.read++;
      if (!f) { this.stats.other++; return 'foreign'; }
      if (f.bad) { this.stats.bad++; return 'bad'; }
      if (this.ignore.has(f.session)) { this.stats.repeat++; return 'repeat'; }
      if (this.session === null) this.start(f);
      else if (f.session !== this.session) { this.stats.other++; return 'other'; }
      this.layout = f.layout;
      if (f.type === T_META) { if (this.meta) { this.stats.dup++; return 'dup'; } this.meta = readMeta(f.payload); return this.meta ? 'meta' : 'bad'; }
      if (f.bs !== this.bs || f.k !== this.k) { this.stats.bad++; return 'bad'; }
      if (this.seen.has(f.id) || this.known === this.k) { this.stats.dup++; return 'dup'; }
      this.seen.add(f.id); this.got++;
      const data = new Uint8Array(this.bs); data.set(f.payload.subarray(0, this.bs));
      const unk = [];
      for (const i of indices(mix(this.session, f.id), this.k, this.cdf)) { if (this.has[i]) xorInto(data, this.blocks, i * this.bs, this.bs); else unk.push(i); }
      if (unk.length === 1) this.resolve(unk[0], data);
      else if (unk.length > 1) { const s = { data, idx: unk, left: unk.length }; for (const u of unk) (this.wait[u] || (this.wait[u] = [])).push(s); this.syms.push(s); }
      this.solve();
      return 'new';
    }
    start(f) {
      this.session = f.session; this.k = f.k; this.bs = f.bs; this.cdf = solitonCDF(f.k);
      this.blocks = new Uint8Array(f.k * f.bs); this.has = new Uint8Array(f.k); this.wait = new Array(f.k); this.syms = []; this._geU = -1; this._geN = 0;
    }
    // when peeling stalls: Gaussian elimination over GF(2) on the blocks still unknown, once there
    // are enough equations for them (checked on the coefficients alone first, which is cheap)
    solve() {
      const u = this.k - this.known; if (!u || u > GE_MAX) return;
      this.syms = this.syms.filter((s) => s.left >= 2);
      const n = this.syms.length; if (n < u) return;
      // bigger systems are tried less often (every u/64 new equations)
      if (this._geU === u && n - this._geN < Math.max(1, u >> 6)) return; this._geU = u; this._geN = n;
      const col = new Int32Array(this.k).fill(-1), cols = [];
      for (let i = 0; i < this.k; i++) if (!this.has[i]) { col[i] = cols.length; cols.push(i); }
      const W = (u + 31) >> 5;
      const rows = this.syms.map((s) => { const b = new Uint32Array(W); for (const i of s.idx) if (!this.has[i]) { const c = col[i]; b[c >> 5] ^= 1 << (c & 31); } return b; });
      const elim = (R, D) => {
        for (let c = 0, rank = 0; c < u; c++, rank++) {
          const w = c >> 5, bit = 1 << (c & 31);
          let p = -1; for (let r = rank; r < R.length; r++) if (R[r][w] & bit) { p = r; break; }
          if (p < 0) return false;
          if (p !== rank) { [R[rank], R[p]] = [R[p], R[rank]]; if (D) [D[rank], D[p]] = [D[p], D[rank]]; }
          const P = R[rank];
          for (let r = 0; r < R.length; r++) if (r !== rank && (R[r][w] & bit)) { const B = R[r]; for (let j = w; j < W; j++) B[j] ^= P[j]; if (D) xorInto(D[r], D[rank], 0, this.bs); }
        }
        return true;
      };
      if (!elim(rows.map((b) => b.slice()), null)) return;
      const data = this.syms.map((s) => s.data.slice());
      elim(rows, data);
      for (let c = 0; c < u; c++) this.resolve(cols[c], data[c]);
    }
    resolve(i0, d0) {
      const stack = [[i0, d0]];
      while (stack.length) {
        const [i, d] = stack.pop(); if (this.has[i]) continue;
        this.blocks.set(d, i * this.bs); this.has[i] = 1; this.known++;
        const w = this.wait[i]; this.wait[i] = undefined; if (!w) continue;
        for (const s of w) {
          if (s.left <= 0) continue;
          xorInto(s.data, this.blocks, i * this.bs, this.bs); s.left--;
          if (s.left === 1) { const r = s.idx.find(x => !this.has[x] && x !== i); s.left = 0; if (r !== undefined) stack.push([r, s.data]); }
        }
      }
    }
    async finish(password) {
      const m = this.meta; let data = this.blocks.slice(0, m.payloadLen);
      if (m.flags & 2) {
        if (!password) throw new Error('PASSWORD');
        try { data = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: m.iv }, await deriveKey(password, m.salt), data)); }
        catch (e) { throw new Error('WRONGPASS'); }
      }
      if (m.flags & 1) data = await streamThrough(data, new DecompressionStream('gzip'));
      let details = null;
      if (m.flags & 4) {
        if (data.length < 6 || data[0] !== 0xBE || data[1] !== 0xA1) throw new Error('Damaged submission details');
        const n = new DataView(data.buffer, data.byteOffset, data.length).getUint32(2);
        try { details = JSON.parse(new TextDecoder().decode(data.subarray(6, 6 + n))); } catch (e) { details = null; }
        data = data.subarray(6 + n);
      }
      const h = await sha256(data); const ok = h.every((x, j) => x === m.sha[j]) && data.length === m.origSize;
      return { bytes: data, name: m.name, ok, details, session: this.session };
    }
  }
  return { Encoder, Decoder, prepare, parseFrame, HDR, b45enc, b45dec, toFrame, crc32: b => (crcRun(b, 0, b.length, 0xFFFFFFFF) ^ 0xFFFFFFFF) >>> 0 };
})();

/* Beamcode: Sender / Receiver API and <beam-send> / <beam-receive> components. */
// codes are Base45 text (QR alphanumeric mode); block sizes chosen so a frame (22-byte header + block)
// just fills a QR version 7-M (easy), 10-M (standard), 13-L (fast) or 20-L (fastest). Smaller versions
// have bigger squares, which ordinary webcams read far more reliably.
const DENSITY = { easy: [96, 'M'], standard: [184, 'M'], fast: [388, 'L'], fastest: [808, 'L'] };
const DENSITY_ALIAS = { robust: 'standard', balanced: 'fast', dense: 'fastest' };
const dens = (d) => DENSITY[d] || DENSITY[DENSITY_ALIAS[d]] || DENSITY.standard;
const densName = (d) => (DENSITY[d] ? d : DENSITY_ALIAS[d] || 'standard');
// layout attribute (1, 2 side by side, 4 as 2×2) → header code, and codes per frame
const LAYOUT_CODE = { 1: 0, 4: 1, 2: 2 }, perFrame = (l) => (+l === 4 ? 4 : +l === 2 ? 2 : 1);
const BS_NAME = Object.fromEntries(Object.entries(DENSITY).map(([k, v]) => [v[0], k]));
const META_EVERY = 10;
// codes a receiver typically needs for k blocks (exact elimination up to ~1500 blocks, then a few % more)
const needFor = (k) => (k <= 1500 ? k + 3 + Math.ceil(k * 0.01) : Math.ceil(k * 1.1));
const fmtB = n => n < 1024 ? n + ' B' : n < 1048576 ? (n / 1024).toFixed(1) + ' KB' : (n / 1048576).toFixed(2) + ' MB';
const fmtT = s => { s = Math.max(0, Math.round(s)); const m = Math.floor(s / 60); return m ? `${m} min ${String(s % 60).padStart(2, '0')} s` : `${s} s`; };
async function toBytes(x) {
  if (x instanceof Uint8Array) return x;
  if (x instanceof ArrayBuffer) return new Uint8Array(x);
  if (ArrayBuffer.isView(x)) return new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
  if (x && typeof x.arrayBuffer === 'function') return new Uint8Array(await x.arrayBuffer());
  throw new TypeError('Expected a File, Blob, ArrayBuffer or Uint8Array');
}
function saveBlob(blob, name) { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; a.style.display = 'none'; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
class Emitter { constructor() { this._ev = {}; } on(t, f) { (this._ev[t] || (this._ev[t] = [])).push(f); return this; } off(t, f) { this._ev[t] = (this._ev[t] || []).filter(x => x !== f); return this; } emit(t, d) { (this._ev[t] || []).forEach(f => { try { f(d); } catch (e) { console.error(e); } }); } }

/* ---------------- Sender: draws the code stream onto a canvas ---------------- */
class Sender extends Emitter {
  constructor(canvas, opts = {}) {
    super(); this.canvas = canvas; this.ctx = canvas.getContext('2d');
    this.opts = Object.assign({ density: 'standard', layout: 1, fps: 10, maxBytes: 20 * 1048576 }, opts);
    this.enc = null; this.prep = null; this.timer = null; this.shown = 0; this.elapsed = 0; this.modulePx = 0;
  }
  // jumpstart-3d: drop the code on screen (the password, name or file changed): nothing to start until the next load is ready, and a
  // load still preparing is out of date (its result is dropped). The generation counter is local to this page; the stream is unchanged.
  clear() {
    this._gen = (this._gen || 0) + 1; this.pause(); this.enc = null; this.prep = null; this.details = null; this.shown = 0; this.elapsed = 0;
    const c = this.ctx; if (c) { c.fillStyle = '#fff'; c.fillRect(0, 0, this.canvas.width, this.canvas.height); }
  }
  async load(input, { name, password, details } = {}) {
    this.clear(); const gen = this._gen; // jumpstart-3d: loads overlap (each key in the password box reloads): only the newest is shown
    try {
      const bytes = await toBytes(input);
      if (bytes.length > this.opts.maxBytes) { const e = new Error(`File is ${fmtB(bytes.length)}; the limit is ${fmtB(this.opts.maxBytes)}.`); e.code = 'TOO_BIG'; throw e; }
      const prep = await BC.prepare(bytes, name || input.name || 'file', password || '', details);
      if (gen !== this._gen) return null; // jumpstart-3d: a newer load (or a change of inputs) came first: a slow unencrypted one must not replace it
      this.prep = prep; this.details = details || null;
      this.enc = null; this._build(); this.preview(); const i = this.info(); this.emit('info', i); return i;
    } catch (e) { if (gen !== this._gen) return null; throw e; } // jumpstart-3d: an out-of-date load's error is not the newest one's
  }
  _build() {
    const bs = dens(this.opts.density)[0], lay = LAYOUT_CODE[+this.opts.layout] || 0;
    if (!this.enc || this.enc.bs !== bs) { this.enc = new BC.Encoder(this.prep, bs, lay); this.shown = 0; this.elapsed = 0; }
    else if (this.enc.layout !== lay) this.enc.setLayout(lay);
  }
  set(o) {
    Object.assign(this.opts, o); if (!this.prep) return;
    const run = this.running; this.pause(); this._build(); run ? this.start() : this.preview(); this.emit('info', this.info());
  }
  info() {
    if (!this.enc) return null;
    const per = perFrame(this.opts.layout), need = needFor(this.enc.k), frames = Math.ceil(need * (1 + 1 / META_EVERY) / per);
    return { name: this.prep.name, details: this.details, originalSize: this.prep.origSize, payloadSize: this.prep.data.length, compressed: !!(this.prep.flags & 1), encrypted: !!(this.prep.flags & 2), blocks: this.enc.k, codesNeeded: need, framesNeeded: frames, seconds: frames / this.opts.fps, shown: this.shown, elapsed: this.elapsed + (this.timer ? (performance.now() - this._t) / 1000 : 0), percent: Math.min(100, this.shown / (need * (1 + 1 / META_EVERY)) * 100) };
  }
  // seconds a typical transfer takes at each code size (same layout and speed)
  estimates() {
    if (!this.prep) return null; const out = {};
    for (const [k, [bs]] of Object.entries(DENSITY)) out[k] = needFor(Math.max(1, Math.ceil(this.prep.data.length / bs))) * (1 + 1 / META_EVERY) / perFrame(this.opts.layout) / this.opts.fps;
    return out;
  }
  get running() { return !!this.timer; }
  start() { if (!this.enc || this.timer) return; this._t = performance.now(); this.timer = setInterval(() => this.frame(), 1000 / this.opts.fps); this.emit('state', 'running'); }
  pause() { if (!this.timer) return; clearInterval(this.timer); this.timer = null; this.elapsed += (performance.now() - this._t) / 1000; this.emit('state', 'paused'); }
  preview() { if (this.enc) this._paint(() => this.enc.meta); }
  frame() {
    this._paint(() => { this.shown++; return this.shown % META_EVERY === 1 ? this.enc.meta : this.enc.symbol(); });
    this.emit('frame', this.info()); if (this._rec && this.shown >= this._rec.until) this.stopRecording();
  }
  _paint(get) {
    const W = this.canvas.width, H = this.canvas.height, S = Math.min(W, H), x0 = (W - S) >> 1, y0 = (H - S) >> 1, c = this.ctx;
    const ecc = dens(this.opts.density)[1];
    c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
    if (+this.opts.layout === 4) { const h = S >> 1, g = Math.floor(S * 0.02); for (let i = 0; i < 4; i++) this._qr(get(), x0 + (i % 2) * h + (i % 2 ? g : 0), y0 + (i >> 1) * h + (i >> 1 ? g : 0), h - g, ecc); }
    else if (+this.opts.layout === 2) { const g = Math.floor(W * 0.03), s2 = Math.min(H, Math.floor((W - g) / 2)), xa = (W - 2 * s2 - g) >> 1, ya = (H - s2) >> 1; this._qr(get(), xa, ya, s2, ecc); this._qr(get(), xa + s2 + g, ya, s2, ecc); }
    else this._qr(get(), x0, y0, S, ecc);
  }
  _qr(bytes, x, y, size, ecc) {
    const q = QRCore.encode(BC.b45enc(bytes), ecc, { mask: this.shown & 7 }), g = q.grid;
    const n = q.size, m = Math.max(1, Math.floor(size / (n + 8))), o = Math.floor((size - n * m) / 2), c = this.ctx;
    this.modulePx = m; c.fillStyle = '#000';
    for (let r = 0; r < n; r++) { const row = g[r]; let k = 0; while (k < n) { if (row[k]) { const s0 = k; while (k < n && row[k]) k++; c.fillRect(x + o + s0 * m, y + o + r * m, (k - s0) * m, m); } else k++; } }
  }
  recordVideo() {
    if (!window.MediaRecorder || !this.canvas.captureStream) return Promise.reject(new Error('Video recording is not supported in this browser.'));
    const type = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'].find(t => MediaRecorder.isTypeSupported(t)) || '';
    const mr = new MediaRecorder(this.canvas.captureStream(this.opts.fps), { mimeType: type, videoBitsPerSecond: 16e6 }), parts = [];
    return new Promise(res => {
      mr.ondataavailable = e => e.data.size && parts.push(e.data);
      mr.onstop = () => res(new Blob(parts, { type: mr.mimeType }));
      this._rec = { mr, until: this.shown + Math.ceil(this.info().codesNeeded * 1.35 * (1 + 1 / META_EVERY)) };
      mr.start(1000); this.start();
    });
  }
  get recording() { return !!this._rec; }
  stopRecording() { if (!this._rec) return; const r = this._rec; this._rec = null; this.pause(); r.mr.stop(); }
}

/* ---------------- reader plumbing (worker pool running QRCore, main-thread fallback) ---------------- */
const READ_OPTS = { maxSide: 2000, invert: false };
function makePool(n) {
  const pool = [];
  try {
    const code = `var QRCore=(${QRCoreFactory.toString()})();onmessage=function(e){var d=e.data,r=null;var g={};try{r=QRCore.decode({width:d.w,height:d.h,data:new Uint8ClampedArray(d.buf)},Object.assign({diag:g},${JSON.stringify(READ_OPTS)}))}catch(x){}postMessage({ox:d.ox,oy:d.oy,bytes:r?r.bytes:null,corners:r?r.corners:null,seen:!!g.seen,ms:g.ms||0})}`;
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    for (let i = 0; i < n; i++) {
      const w = new Worker(url); w.busy = false;
      w.onmessage = e => { w.busy = false; const j = w.job; w.job = null; j && j(e.data); };
      w.onerror = e => { e.preventDefault && e.preventDefault(); pool.ok = false; w.busy = false; const j = w.job; w.job = null; j && j({ bytes: null, ox: 0, oy: 0 }); };
      pool.push(w);
    }
    pool.ok = true;
  } catch (e) { pool.ok = false; }
  return pool;
}
function readMain(img, ox, oy, opts = READ_OPTS) { const g = {}; let r = null; try { r = QRCore.decode(img, Object.assign({ diag: g }, opts)); } catch (e) { } return { ox, oy, bytes: r ? r.bytes : null, corners: r ? r.corners : null, seen: !!g.seen, ms: g.ms || 0 }; }

/* ---------------- Receiver: reads codes from a camera, video or images ---------------- */
class Receiver extends Emitter {
  constructor(opts = {}) {
    super(); this.opts = Object.assign({ workers: Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1)) }, opts);
    this.dec = new BC.Decoder(); this.completed = this.dec.ignore; this.result = null; this.stream = null; this.src = null; this.scanning = false; this.looping = false;
    this.inflight = 0; this.tick = 0; this.recent = []; this.finishing = false; this._lastP = 0;
    this.grab = document.createElement('canvas'); this.gx = this.grab.getContext('2d', { willReadFrequently: true });
    this.pool = this.opts.workers ? makePool(this.opts.workers) : Object.assign([], { ok: false });
    // the browser's own QR reader (Chrome on ChromeOS, macOS, Android; Safari): used alongside ours
    this.native = null; this.nbusy = false; this.looks = [];
    if (this.opts.native !== false && typeof BarcodeDetector !== 'undefined') {
      try { BarcodeDetector.getSupportedFormats().then(f => { if (f.includes('qr_code')) this.native = new BarcodeDetector({ formats: ['qr_code'] }); }).catch(() => { }); } catch (e) { }
    }
  }
  static async cameras() { try { return (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput').map((d, i) => ({ id: d.deviceId, label: d.label || `Camera ${i + 1}` })); } catch (e) { return []; } }
  async startCamera(video, { deviceId } = {}) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('This browser cannot open a camera here.');
    this.stopCamera();
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { deviceId: deviceId ? { exact: deviceId } : undefined, facingMode: deviceId ? undefined : 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } } });
    video.muted = true; video.playsInline = true; video.srcObject = this.stream; await video.play();
    this.src = video; this.scanning = true; this._run(); this.emit('state', 'camera');
  }
  stopCamera() { this.scanning = false; if (this.stream) { this.stream.getTracks().forEach(t => t.stop()); this.stream = null; this.emit('state', 'idle'); } }
  get cameraOn() { return !!this.stream; }
  async scanVideoFile(file) {
    this.stopCamera();
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.src = URL.createObjectURL(file);
    await new Promise(r => { v.onloadeddata = r; v.onerror = r; });
    v.playbackRate = 0.5; this.src = v; this.scanning = true; this._run();
    try { await v.play(); } catch (e) { }
    await new Promise(r => { v.onended = r; const iv = setInterval(() => { if (this.dec.done || !this.scanning) { clearInterval(iv); r(); } }, 300); });
    this.scanning = false; v.pause(); URL.revokeObjectURL(v.src); this._progress(true);
  }
  async scanImages(files) {
    this.stopCamera();
    for (const f of files) {
      if (this.dec.done) break;
      const bmp = await createImageBitmap(f), W = bmp.width, H = bmp.height; this.grab.width = W; this.grab.height = H; this.gx.drawImage(bmp, 0, 0);
      const hw = Math.ceil(W * 0.56), hh = Math.ceil(H * 0.56), regs = [[0, 0, W, H], [0, 0, hw, hh], [W - hw, 0, hw, hh], [0, H - hh, hw, hh], [W - hw, H - hh, hw, hh]];
      const outs = regs.map(([x, y, w, h]) => readMain(this.gx.getImageData(x, y, w, h), x, y, { maxSide: 4000, budget: 1500 }));
      if (this.native) { try { for (const c of await this.native.detect(bmp)) outs.push({ text: c.rawValue, ox: 0, oy: 0 }); } catch (e) { } }
      this._feed(outs);
    }
    this._progress(true);
  }
  reset() { this.completed.clear(); this.next(); this.emit('reset'); }
  next() { this.dec.reset(); this.result = null; this.recent = []; this.fresh = []; this._progress(true); }
  unlock(password) { return this._complete(password); }
  // what the camera has shown lately: 'none' (no code in view), 'small' (a code, but its squares are
  // too small for this camera), 'unreadable' (a code, big enough, but not read) or null (reading fine)
  hint() {
    const now = performance.now(); this.looks = this.looks.filter(l => now - l.t < 3000);
    if (!this.scanning || this.dec.done || this.looks.length < 6) return null;
    if (this.recent.length) {
      // reading well with big squares and a long way to go: a bigger code size (or two codes) would be quicker
      const p = this.progress(true), ms = this.looks.filter(l => l.ms).map(l => l.ms).sort((a, b) => a - b), med = ms.length ? ms[ms.length >> 1] : 0;
      const cur = p.codeSize, order = ['easy', 'standard', 'fast', 'fastest'], i = order.indexOf(cur);
      if (!p.eta || p.eta < 75 || !med || i < 0) return null;
      const to = med >= 9 && i < 2 ? 'fast' : med >= 6.5 && i < 2 ? order[i + 1] : med >= 9 && i === 2 ? 'fastest' : null;
      if (!to && this.dec.layout !== 0) return null;
      const f = to ? DENSITY[cur][0] / DENSITY[to][0] : 1;
      return { kind: 'faster', to, sideBySide: this.dec.layout === 0, now: p.eta, then: p.eta * f / (this.dec.layout === 0 ? 2 : 1) };
    }
    const seen = this.looks.filter(l => l.seen); if (!seen.length) return { kind: 'none' };
    const ms = seen.filter(l => l.ms).map(l => l.ms).sort((a, b) => a - b), med = ms.length ? ms[ms.length >> 1] : 0;
    return med && med < 3.5 ? { kind: 'small', px: Math.round(med * 10) / 10 } : { kind: 'unreadable', px: Math.round(med * 10) / 10 };
  }
  progress(noHint) {
    const d = this.dec, k = d.k, now = performance.now(); this.recent = this.recent.filter(t => now - t < 2000);
    this.fresh = (this.fresh || []).filter(t => now - t < 4000);
    const newRate = this.fresh.length / Math.min(4, Math.max(1, (now - (this.freshFrom || now)) / 1000));
    const eta = k && !d.done && newRate > 0 ? Math.max(0, needFor(k) - d.got) / newRate : null;
    return { blocks: k, solved: d.known, collected: d.got, needed: k ? needFor(k) : 0, rate: this.recent.length / 2, damaged: d.stats.bad, foreign: d.stats.other, repeats: d.stats.repeat, received: this.completed.size, done: d.done, percent: d.done ? 100 : k ? Math.min(99, Math.max(d.known / k, d.got / needFor(k) * 0.97) * 100) : 0, file: d.meta ? { name: d.meta.name, size: d.meta.origSize, encrypted: !!(d.meta.flags & 2) } : null, scanning: this.scanning, hint: noHint ? null : this.hint(), newRate, eta, codeSize: k ? BS_NAME[d.bs] || null : null, sideBySide: d.layout === 2, reader: this.native ? 'browser + Beamcode' : 'Beamcode' };
  }
  _progress(force) { const n = performance.now(); if (!force && n - this._lastP < 150) return; this._lastP = n; this.emit('progress', this.progress()); }
  _decode(img, ox, oy) {
    return new Promise(res => {
      const w = this.pool.ok && this.pool.find(x => !x.busy);
      if (w) { w.busy = true; w.job = res; w.postMessage({ buf: img.data.buffer, w: img.width, h: img.height, ox, oy }, [img.data.buffer]); return; }
      res(readMain(img, ox, oy));
    });
  }
  _regions(W, H, split) {
    if (!split) return [[0, 0, W, H]];
    if (split === 2) { const hw = Math.ceil(W * 0.56); return [[0, 0, hw, H], [W - hw, 0, hw, H]]; }
    const hw = Math.ceil(W * 0.56), hh = Math.ceil(H * 0.56); return [[0, 0, hw, hh], [W - hw, 0, hw, hh], [0, H - hh, hw, hh], [W - hw, H - hh, hw, hh]];
  }
  _run() { if (!this.looping) { this.looping = true; this._loop(); } }
  _loop() {
    if (!this.scanning) { this.looping = false; return; }
    try {
      const s = this.src;
      if (s && s.readyState >= 2 && !s.paused && s.videoWidth) {
        const split = (this.dec.layout === 1 || this.dec.layout === 2) && this.tick % 6 !== 0 ? this.dec.layout : 0, want = split === 1 ? 4 : split === 2 ? 2 : 1, pool = this.pool;
        const free = pool.ok ? pool.filter(w => !w.busy).length : (this.inflight ? 0 : 1);
        if (free >= Math.min(want, pool.ok ? pool.length : 1)) {
          this.tick++; const W = s.videoWidth, H = s.videoHeight;
          if (this.grab.width !== W || this.grab.height !== H) { this.grab.width = W; this.grab.height = H; }
          this.gx.drawImage(s, 0, 0, W, H); this.inflight++;
          Promise.all(this._regions(W, H, split).map(([x, y, w, h]) => this._decode(this.gx.getImageData(x, y, w, h), x, y)))
            .then(o => { this.inflight--; this.looks.push({ t: performance.now(), seen: o.some(r => r.seen || r.bytes), ms: Math.max(...o.map(r => r.ms || 0)) }); this._feed(o, W, H); });
        }
        if (this.native && !this.nbusy) {
          this.nbusy = true; const W = s.videoWidth, H = s.videoHeight;
          this.native.detect(s).then(list => {
            const o = list.map(c => ({ text: c.rawValue, ox: 0, oy: 0, corners: c.cornerPoints && c.cornerPoints.length === 4 ? c.cornerPoints : null }));
            if (o.length) this.looks.push({ t: performance.now(), seen: true, ms: 0 });
            this._feed(o, W, H, true);
          }).catch(() => { }).then(() => { this.nbusy = false; });
        }
      }
    } catch (e) { }
    requestAnimationFrame(() => this._loop());
  }
  _feed(outs, W, H, keepOverlay) {
    const seen = [];
    for (const o of outs) {
      const x = o.text != null ? o.text : o.bytes; if (!x) continue;
      let st = this.dec.push(x); const now = performance.now();
      // the student restarted with another code size (a new stream) and the old one has stalled: follow the new one
      if (st === 'other') {
        this.others = (this.others || []).filter(t => now - t < 3000); this.others.push(now);
        if (!this.dec.done && this.others.length >= 3 && now - (this.lastNew || 0) > 4000) { this.dec.reset(); this.others = []; this.fresh = []; this.emit('switched'); st = this.dec.push(x); }
      }
      if (st === 'new' || st === 'meta') { if (!this.fresh || !this.fresh.length) this.freshFrom = now; (this.fresh = this.fresh || []).push(now); this.lastNew = now; }
      if (st !== 'foreign') this.recent.push(now);
      if (o.corners) seen.push({ status: st, corners: o.corners.map(p => ({ x: p.x + o.ox, y: p.y + o.oy })) });
    }
    if (W && (!keepOverlay || seen.length)) this.emit('codes', { width: W, height: H, codes: seen });
    this._progress();
    if (this.dec.done && !this.finishing && !this.result) this._complete();
  }
  async _complete(password) {
    this.finishing = true;
    try {
      const r = await this.dec.finish(password); this.completed.add(r.session);
      if (!this.opts.keepScanning) { this.stopCamera(); this.scanning = false; }
      this.result = { name: r.name, bytes: r.bytes, verified: r.ok, details: r.details || {}, blob: new Blob([r.bytes]), receivedAt: new Date() };
      this._progress(true); this.emit('file', this.result);
    } catch (e) {
      if (e.message === 'PASSWORD' || e.message === 'WRONGPASS') this.emit('password', { wrong: e.message === 'WRONGPASS' });
      else this.emit('error', e);
    }
    this.finishing = false; return this.result;
  }
}

/* ---------------- shared component styles ---------------- */
const CSS = `
:host{display:block;container-type:inline-size;--a:var(--beam-accent,#00a862);--bg:var(--beam-bg,light-dark(#fff,#07130d));--ink:var(--beam-ink,light-dark(#0b0b10,#e8f3ec));--mute:var(--beam-muted,light-dark(#5a6068,#93a39a));--line:var(--beam-line,light-dark(#dfe5e2,#1f3329));--mist:var(--beam-soft,light-dark(#eafaf2,#0d2018));--card:var(--beam-card,light-dark(#fff,#0b1a13));--warn:light-dark(#b3261e,#ff8a80);--okc:light-dark(#007a48,#3fd48f);background:var(--bg);color:var(--ink);font:16px/1.55 var(--beam-font,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif)}
:host([hidden]){display:none}
*{box-sizing:border-box;min-width:0}[hidden]{display:none!important}
h2,h3{font-weight:650;line-height:1.1;margin:0;letter-spacing:-.01em}
button,select,input{font:inherit;color:inherit}
:focus-visible{outline:3px solid var(--a);outline-offset:2px}
.wrap{display:grid;grid-template-columns:minmax(260px,340px) minmax(0,1fr);min-height:var(--beam-min-height,560px)}
.side{padding:24px 20px 28px;display:flex;flex-direction:column;gap:16px;border-right:1px solid var(--line)}
.side h2{font-size:26px}.lede{margin:-6px 0 0;color:var(--mute)}
@container (max-width:760px){.wrap{grid-template-columns:minmax(0,1fr)}.side{border-right:0;order:2;padding:20px 16px}}
label.f{display:flex;flex-direction:column;gap:6px;font-size:14px;font-weight:600}
label.f small{font-weight:400;color:var(--mute)}
input[type=password],input[type=text],select{min-height:44px;font-size:16px;padding:8px 12px;border:1px solid var(--line);border-radius:10px;background:var(--card)}
input[type=range]{accent-color:var(--a);width:100%}
.row{display:flex;gap:10px;flex-wrap:wrap}.row>*{flex:1 1 120px}
.btn{white-space:nowrap;min-height:44px;padding:10px 18px;border-radius:10px;border:1px solid var(--line);background:var(--card);font-weight:600;cursor:pointer}
.btn.go{background:var(--a);border-color:var(--a);color:#fff}.btn:disabled{opacity:.45;cursor:not-allowed}
.drop{border:2px dashed var(--line);border-radius:14px;padding:16px;text-align:center;cursor:pointer;background:color-mix(in srgb,var(--a) 9%,var(--card))}
.drop.over,.drop:not(.fixed):hover{border-color:var(--a)}.drop.fixed{cursor:default;border-style:solid}.drop strong{display:block;overflow-wrap:anywhere}.drop span{color:var(--mute);font-size:14px}
.facts{display:grid;grid-template-columns:auto 1fr;gap:4px 14px;font-size:14px;margin:0}
.facts dt{color:var(--mute)}.facts dd{margin:0;font-weight:600;font-variant-numeric:tabular-nums;text-align:right;overflow-wrap:anywhere}
.msg{font-size:14px;color:var(--mute);margin:0}.err{color:var(--warn)}.ok{color:var(--okc);font-weight:600}
.stage{background:var(--a);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:clamp(14px,3cqi,40px)}
.stage:fullscreen{background:#fff;cursor:none;padding:0;gap:0}
.stage:fullscreen .hudbox{position:absolute;left:12px;bottom:10px;align-items:flex-start;gap:4px;max-width:min(320px,40vw);opacity:.85}
.stage:fullscreen .bar{width:100%}
.chk{display:flex;gap:10px;align-items:center;font-size:15px;font-weight:600;min-height:44px;cursor:pointer}.chk input{width:20px;height:20px;accent-color:var(--a)}
.hudbox{display:flex;flex-direction:column;align-items:center;gap:10px;width:100%}
.hud{display:flex;gap:16px;flex-wrap:wrap;justify-content:center;color:#fff;font-weight:500;font-size:15px;font-variant-numeric:tabular-nums;margin:0}
.stage:fullscreen .hud{color:#0b0b10}
.small{background:#0b0b10;padding:6px 12px;border-radius:8px}
.bar{width:min(100%,640px);height:8px;border-radius:4px;background:#ffffff40;overflow:hidden}.bar i{display:block;height:100%;width:0;background:#fff;transition:width .2s}
.cam{position:relative;width:min(100%,960px);border-radius:10px;overflow:hidden;background:#000}
.cam video{display:block;width:100%;height:auto}.cam canvas{position:absolute;inset:0;width:100%;height:100%}
.idle{aspect-ratio:16/9;display:grid;place-items:center;color:#fff;text-align:center;padding:20px;font-weight:500;font-size:18px}
.big{font-weight:650;font-size:clamp(34px,6cqi,52px);line-height:1;color:#fff;font-variant-numeric:tabular-nums}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:12px}.card h3{font-size:19px;overflow-wrap:anywhere}
@media (prefers-reduced-motion:reduce){*{transition:none!important}}`;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- <beam-send> ---------------- */
const HTMLBase = typeof HTMLElement !== 'undefined' ? HTMLElement : class { };
class BeamSendElement extends HTMLBase {
  static get observedAttributes() { return ['density', 'layout', 'fps', 'student', 'assignment', 'accept', 'simple']; }
  constructor() {
    super(); const r = this.attachShadow({ mode: 'open' });
    // simple (for young students): name, one big Start button, everything else under "More options"
    r.innerHTML = `<style>${CSS}
.big{min-height:64px;font-size:22px;border-radius:14px;width:100%}
.kid{margin:0;font-size:16px;color:var(--mute)}
#more>summary{cursor:pointer;font-weight:600;color:var(--mute);min-height:44px;display:flex;align-items:center;list-style:none}
#more>summary::before{content:'⚙️';margin-right:8px}
#more[open]>summary{margin-bottom:8px}
.more-body{display:flex;flex-direction:column;gap:16px}
:host([simple]) .full-only{display:none}
:host(:not([simple])) .simple-only,:host(:not([simple])) #more>summary{display:none}
:host([simple]) input[type=text]{font-size:20px;min-height:52px}
:host([simple]) label.f{font-size:16px}
#fsstop{display:none;position:absolute;top:14px;right:14px;z-index:2;min-height:56px;font-size:20px;padding:10px 22px;border-radius:14px;background:#0b0b10;color:#fff;border:0;cursor:pointer}
.stage:fullscreen #fsstop{display:block}
.stage:fullscreen.moved{cursor:default}
.stage:fullscreen .hud{font-size:20px;font-weight:600}
</style><div class="wrap" part="wrap"><section class="side" part="panel">
<h2 part="title" class="full-only">Send a file</h2><p class="lede full-only">Pick a file, press Start, and point the receiving webcam at this screen.</p>
<div class="drop" id="drop" tabindex="0" role="button" aria-label="Choose a file"><strong id="fname">Drop a file here</strong><span id="fsub">or click to choose (STL, 3MF, JSON, anything up to 20 MB)</span><input type="file" id="file" hidden></div>
<div class="row" id="details"><label class="f">Student name<input type="text" id="student" autocomplete="name" placeholder="Your name"></label><label class="f">Assignment<input type="text" id="assignment" placeholder="e.g. Bridge challenge"></label></div>
<button class="btn go big simple-only" id="go" disabled>▶ Show my code</button>
<p class="kid simple-only" id="kid">Then hold your screen up to your teacher's camera.</p>
<details id="more"><summary>More options (for teachers)</summary><div class="more-body">
<label class="f">Password <small>Optional. Encrypts the file with AES-256; the receiver needs it to open the file.</small><input type="password" id="pw" autocomplete="new-password" placeholder="No password"></label>
<div class="row"><label class="f">Code size<select id="density"><option value="easy">Easy (big squares)</option><option value="standard">Standard</option><option value="fast">Fast</option><option value="fastest">Fastest (small squares)</option></select></label>
<label class="f">Codes<select id="layout"><option value="1">1 at a time</option><option value="2">2 side by side</option><option value="4">4 (2×2)</option></select></label></div>
<label class="chk" title="The code fills the whole screen: the camera sees the biggest squares this screen can show"><input type="checkbox" id="fsopt"> Full screen when I press Start</label>
<label class="f"><span>Speed: <span id="fpsv"></span> codes per second</span><input type="range" id="fps" min="2" max="20"></label>
<dl class="facts"><dt id="frow" hidden>File</dt><dd id="fval" hidden>—</dd><dt>Original</dt><dd id="s-orig">—</dd><dt>After compression</dt><dd id="s-pay">—</dd><dt>Data blocks</dt><dd id="s-k">—</dd><dt>Estimated send time</dt><dd id="s-time">—</dd></dl>
<div class="row full-only"><button class="btn go" id="start" disabled>Start</button><button class="btn" id="full" disabled>Full screen</button></div>
<button class="btn" id="rec" disabled>Save stream as video</button>
<p class="msg" id="msg">If the receiving camera reads nothing, choose Easy. Faster sizes need a good camera and Full screen.</p></div></details></section>
<section class="stage" id="stage" part="stage"><button id="fsstop" aria-label="Stop">✕ Stop</button><canvas id="qr" width="600" height="600" style="background:#fff;border-radius:6px;max-width:100%"></canvas>
<div class="hudbox" id="hudbox"><p class="hud small" id="small" hidden>Codes are small here. Use Full screen or a bigger code size.</p>
<div class="hud"><span id="h1">Ready</span><span id="h2"></span><span id="h3"></span><span id="esc" hidden>Esc or ✕ Stop to stop</span></div><div class="bar" aria-hidden="true"><i id="bar"></i></div></div></section></div>`;
    const $ = id => r.getElementById(id); this.$ = $;
    this.sender = new Sender($('qr'), { density: densName(this.getAttribute('density') || 'standard'), layout: +(this.getAttribute('layout') || 1), fps: +(this.getAttribute('fps') || 10) });
    // full screen on Start: on when the host asks (fullscreen-on-start), then as the viewer last chose
    $('fsopt').onchange = () => { try { localStorage.setItem('beamcode.fullscreen', $('fsopt').checked ? '1' : '0'); } catch (e) { } };
    $('density').value = this.sender.opts.density; $('layout').value = String(this.sender.opts.layout); $('fps').value = this.sender.opts.fps; $('fpsv').textContent = this.sender.opts.fps;
    $('drop').onclick = () => !this.hasAttribute('no-picker') && $('file').click();
    $('drop').onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); $('file').click(); } };
    $('file').onchange = e => e.target.files[0] && this.load(e.target.files[0]);
    ['dragover', 'dragenter'].forEach(t => $('drop').addEventListener(t, e => { e.preventDefault(); $('drop').classList.add('over'); }));
    ['dragleave', 'drop'].forEach(t => $('drop').addEventListener(t, e => { e.preventDefault(); $('drop').classList.remove('over'); }));
    $('drop').addEventListener('drop', e => !this.hasAttribute('no-picker') && e.dataTransfer.files[0] && this.load(e.dataTransfer.files[0]));
    let pt; const reload = () => { if (this._file) { this._off(); $('fsub').textContent = 'Preparing…'; } clearTimeout(pt); pt = setTimeout(() => this._file && this.load(this._file).catch(() => { }), 450); }; // jumpstart-3d: the old code goes at once (a password just typed must not leave the unprotected code to start); load shows its own error
    $('pw').oninput = reload; $('student').oninput = reload; $('assignment').oninput = reload;
    this._applyAttrs();
    $('density').onchange = () => this.sender.set({ density: $('density').value });
    $('layout').onchange = () => { this.sender.set({ layout: +$('layout').value }); this._size(true); };
    $('fps').oninput = () => { $('fpsv').textContent = $('fps').value; this.sender.set({ fps: +$('fps').value }); };
    const startStop = async () => { if (this.sender.running) return this.sender.pause(); if ($('fsopt').checked && !this.shadowRoot.fullscreenElement) { try { await $('stage').requestFullscreen(); this._fsStarted = true; } catch (e) { } } this.sender.start(); };
    $('start').onclick = startStop; $('go').onclick = startStop;
    $('fsstop').onclick = () => { this.sender.pause(); try { document.exitFullscreen(); } catch (e) { } };
    let mt; $('stage').addEventListener('mousemove', () => { $('stage').classList.add('moved'); clearTimeout(mt); mt = setTimeout(() => $('stage').classList.remove('moved'), 2000); });
    $('full').onclick = async () => { try { await $('stage').requestFullscreen(); } catch (e) { } };
    $('rec').onclick = () => {
      if (this.sender.recording) return this.sender.stopRecording();
      this._msg('Recording… it stops on its own once enough codes are captured.'); $('rec').textContent = 'Stop recording';
      this.sender.recordVideo().then(b => { $('rec').textContent = 'Save stream as video'; const base = (this.sender.prep.name.replace(/\.[^.]+$/, '') || 'stream') + '.beam.' + (b.type.includes('mp4') ? 'mp4' : 'webm'); this._out('beam-video', { blob: b, name: base }, () => saveBlob(b, base)); this._msg('Video saved. A receiver can scan it with "Scan a recording".'); }).catch(e => this._msg(e.message, true));
    };
    this.sender.on('info', i => this._info(i)).on('frame', i => this._frame(i)).on('state', s => { $('start').textContent = s === 'running' ? 'Pause' : this.sender.shown ? 'Resume' : 'Start'; $('go').textContent = s === 'running' ? '⏸ Stop' : '▶ Show my code'; });
    this._ro = new ResizeObserver(() => this._size());
    // leaving full screen (Esc) stops a stream that full screen started
    this._fs = () => { const fs = this.shadowRoot.fullscreenElement === $('stage'); $('esc').hidden = !fs; if (!fs && this._fsStarted) { this._fsStarted = false; this.sender.pause(); } this._size(); };
  }
  _applyAttrs() {
    if (!this.hasAttribute('simple')) this.$('more').open = true;
    // full screen on Start: what this viewer last chose, otherwise what the host asks for
    let fsPref = null; try { fsPref = localStorage.getItem('beamcode.fullscreen'); } catch (e) { }
    this.$('fsopt').checked = fsPref != null ? fsPref === '1' : this.hasAttribute('fullscreen-on-start');
    const $ = this.$, lock = this.hasAttribute('lock-details');
    $('student').value = this.getAttribute('student') || $('student').value; $('assignment').value = this.getAttribute('assignment') || $('assignment').value;
    $('student').readOnly = $('assignment').readOnly = lock; $('details').hidden = this.hasAttribute('hide-details');
    if (this.hasAttribute('accept')) $('file').accept = this.getAttribute('accept');
    // no-picker: the host app supplies the file (load()), so the drop zone just names it
    const fixed = this.hasAttribute('no-picker'); $('drop').hidden = fixed; $('frow').hidden = $('fval').hidden = !fixed;
  }
  get details() { const $ = this.$; return { student: $('student').value.trim(), assignment: $('assignment').value.trim() }; }
  connectedCallback() { this._applyAttrs(); this._ro.observe(this.$('stage')); document.addEventListener('fullscreenchange', this._fs); }
  disconnectedCallback() { this._ro.disconnect(); document.removeEventListener('fullscreenchange', this._fs); this.sender.pause(); }
  attributeChangedCallback(n, o, v) { if (!this.sender) return; if (n === 'simple') { this.$('more').open = !this.hasAttribute('simple'); this._size(true); return; } if (n === 'student' || n === 'assignment' || n === 'accept') { this._applyAttrs(); if (n !== 'accept' && this._file) this.load(this._file); return; } if (v == null) return; const val = n === 'density' ? densName(v) : +v; this.sender.set({ [n]: val }); const el = this.$(n); if (el) el.value = String(val); if (n === 'fps') this.$('fpsv').textContent = v; }
  // jumpstart-3d: the host is changing the file (another format is being made): the code on screen goes, Start is off, and the old
  // file is dropped too, so a key in the password box meanwhile has nothing to reload (it reloaded the old format and turned Start
  // on). The host's next load() brings the new file and reads the password as it is then. One generation: the Sender's.
  clear() { this._file = null; this._off(); }
  _off() { this.sender.clear(); ['start', 'full', 'rec', 'go'].forEach(id => this.$(id).disabled = true); } // jumpstart-3d: code gone, Start off
  async load(input, opts = {}) {
    this._off(); // jumpstart-3d: Start is off while the file is prepared
    this._file = input; const nm = opts.name || input.name || 'file'; this.$('fname').textContent = nm; this.$('fval').textContent = nm; this.$('fsub').textContent = 'Preparing…';
    if (opts.password != null) this.$('pw').value = opts.password;
    if (opts.details) { if (opts.details.student != null) this.$('student').value = opts.details.student; if (opts.details.assignment != null) this.$('assignment').value = opts.details.assignment; }
    try { if (opts.details) this._extra = opts.details;
      const d = Object.assign({}, this._extra || {}, this.details);
      // a name typed over the host's name: its first / last no longer apply
      if (this._extra && this._extra.student && d.student !== this._extra.student) { delete d.first; delete d.last; }
      const i = await this.sender.load(input, { name: nm, password: this.$('pw').value, details: d }); if (!i) return null; /* jumpstart-3d: a newer load took over */ this.$('fsub').textContent = fmtB(i.originalSize) + (this.hasAttribute('no-picker') ? '' : ' · click to change'); return i; }
    catch (e) { this._msg(e.message, true); this.$('fsub').textContent = 'Choose another file'; throw e; }
  }
  start() { this.sender.start(); } pause() { this.sender.pause(); }
  _msg(t, err) { const m = this.$('msg'); m.textContent = t; m.className = 'msg' + (err ? ' err' : ''); }
  _out(type, detail, dflt) { const ev = new CustomEvent(type, { detail, bubbles: true, composed: true, cancelable: true }); if (this.dispatchEvent(ev) && dflt) dflt(); }
  // the code as big as the space allows: in full screen the whole screen (the progress line sits in a
  // corner over it), and twice as wide as high for two codes side by side, so low-resolution screens
  // (most Chromebooks are 1366 × 768) still show big squares
  _size(force) {
    const st = this.$('stage'), fs = this.shadowRoot.fullscreenElement === st, dpr = devicePixelRatio || 1, two = +this.sender.opts.layout === 2;
    const top = fs ? 0 : Math.max(0, st.getBoundingClientRect().top);
    const aw = fs ? innerWidth - 4 : st.clientWidth - 32, ah = fs ? innerHeight - (two ? 48 : 4) : Math.max(300, innerHeight - top - 64) - 80;
    let w, h;
    if (two) { w = Math.min(aw, Math.floor(ah * 2.06)); h = Math.floor(w / 2.06); }
    else w = h = Math.min(aw, ah);
    w = Math.max(220, Math.floor(w)); h = Math.max(two ? 107 : 220, Math.floor(h));
    const pw = Math.floor(w * dpr), ph = Math.floor(h * dpr), c = this.$('qr');
    if (force || c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; c.style.width = w + 'px'; c.style.height = h + 'px'; if (!this.sender.running) this.sender.preview(); this._small(); }
  }
  _small() { this.$('small').hidden = !this.sender.enc || this.sender.modulePx / (devicePixelRatio || 1) >= 3.5; }
  _info(i) {
    const $ = this.$; $('s-orig').textContent = fmtB(i.originalSize); $('s-pay').textContent = fmtB(i.payloadSize) + (i.compressed ? '' : ' · no gain');
    $('s-k').textContent = i.blocks.toLocaleString(); $('s-time').textContent = '≈ ' + fmtT(i.seconds);
    const est = this.sender.estimates(), NAMES = { easy: 'Easy', standard: 'Standard', fast: 'Fast', fastest: 'Fastest' };
    if (est) for (const o of $('density').options) o.textContent = `${NAMES[o.value]} · about ${fmtT(est[o.value])}`;
    ['start', 'full', 'rec', 'go'].forEach(id => $(id).disabled = false); this._size(); this._small();
    this._msg(i.encrypted ? 'Encrypted. Share the password separately from the stream.' : 'Ready. Anyone with Beamcode can read this stream; add a password to lock it.');
    this.dispatchEvent(new CustomEvent('beam-ready', { detail: i, bubbles: true, composed: true }));
  }
  _frame(i) {
    const $ = this.$; $('bar').style.width = i.percent + '%'; this._small();
    if (this.hasAttribute('simple')) {
      // words a 4th grader can follow
      const done = i.percent >= 100;
      $('h1').textContent = done ? '✅ Your teacher\'s screen should say it got it. Then press Stop.' : '📡 Sending… keep it in front of the camera';
      $('h2').textContent = done ? '' : Math.round(i.percent) + '%'; $('h3').textContent = '';
      return;
    }
    $('h1').textContent = i.shown.toLocaleString() + ' codes shown'; $('h2').textContent = Math.round(i.percent) + '% of a typical transfer'; $('h3').textContent = fmtT(i.elapsed);
  }
}

/* ---------------- zip (store) for "Download all" ---------------- */
function makeZip(files) {
  const enc = new TextEncoder(), parts = [], central = []; let off = 0;
  const d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xffff, dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xffff;
  for (const f of files) {
    const name = enc.encode(f.name), crc = BC.crc32(f.bytes), n = f.bytes.length;
    const lh = new Uint8Array(30 + name.length), lv = new DataView(lh.buffer);
    lv.setUint32(0, 0x04034b50, true); lv.setUint16(4, 20, true); lv.setUint16(6, 0x0800, true); lv.setUint16(10, dt, true); lv.setUint16(12, dd, true);
    lv.setUint32(14, crc, true); lv.setUint32(18, n, true); lv.setUint32(22, n, true); lv.setUint16(26, name.length, true); lh.set(name, 30);
    const ch = new Uint8Array(46 + name.length), cv = new DataView(ch.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(4, 20, true); cv.setUint16(6, 20, true); cv.setUint16(8, 0x0800, true); cv.setUint16(12, dt, true); cv.setUint16(14, dd, true);
    cv.setUint32(16, crc, true); cv.setUint32(20, n, true); cv.setUint32(24, n, true); cv.setUint16(28, name.length, true); cv.setUint32(42, off, true); ch.set(name, 46);
    parts.push(lh, f.bytes); central.push(ch); off += lh.length + n;
  }
  const cs = central.reduce((a, c) => a + c.length, 0), end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, files.length, true); ev.setUint16(10, files.length, true); ev.setUint32(12, cs, true); ev.setUint32(16, off, true);
  return new Blob([...parts, ...central, end], { type: 'application/zip' });
}
const safe = s => String(s || '').replace(/[^\p{L}\p{N} ._-]+/gu, '').trim().replace(/\s+/g, ' ').slice(0, 60);
function submissionName(r) {
  const pre = [r.details.student, r.details.assignment].map(safe).filter(Boolean).join(' - ');
  return (pre ? pre + ' - ' : '') + (safe(r.name) || 'file');
}

/* ---------------- <beam-receive> ---------------- */
class BeamReceiveElement extends HTMLBase {
  static get observedAttributes() { return ['collect', 'password']; }
  constructor() {
    super(); const r = this.attachShadow({ mode: 'open' }); this.submissions = [];
    r.innerHTML = `<style>${CSS}
.subs{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:8px;max-height:340px;overflow:auto}
.subs li{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:2px 10px;align-items:center;padding:8px 0;border-top:1px solid var(--line)}
.subs b{overflow-wrap:anywhere}.subs small{color:var(--mute);grid-column:1;overflow-wrap:anywhere}.subs button{grid-row:1/3;grid-column:2;min-height:40px;padding:6px 12px}
.flash{color:#fff;background:#0b0b10;padding:6px 12px;border-radius:8px}.tip{color:#0b0b10;background:#fff;padding:10px 14px;border-radius:10px;max-width:640px;text-align:center;line-height:1.4}</style>
<div class="wrap" part="wrap"><section class="side" part="panel">
<h2 part="title">Receive a file</h2><p class="lede">Aim your webcam at the sending screen so the codes fill most of the view.</p>
<label class="f">Camera<select id="cams"><option value="">Default camera</option></select></label>
<div class="row"><button class="btn go" id="cam">Start camera</button><button class="btn" id="clear">Clear</button></div>
<label class="chk"><input type="checkbox" id="collect"> Keep scanning for more submissions</label>
<label class="f" id="cpw-wrap" hidden>Class password <small>Optional. Used automatically for every locked submission.</small><input type="password" id="cpw" autocomplete="off" placeholder="None"></label>
<label class="f">Or scan a recording or photos <small>A video of the stream, or pictures of codes</small><input type="file" id="media" accept="video/*,image/*" multiple></label>
<dl class="facts"><dt>File</dt><dd id="r-name">waiting…</dd><dt>Size</dt><dd id="r-size">—</dd><dt>Encrypted</dt><dd id="r-enc">—</dd><dt>Codes collected</dt><dd id="r-got">0</dd><dt>Reading rate</dt><dd id="r-rate">0 / s</dd><dt>Damaged reads</dt><dd id="r-bad">0</dd></dl>
<div class="card" id="unlock" hidden><h3>This file is password-protected</h3><input type="password" id="pw" placeholder="Password" autocomplete="off"><button class="btn go" id="pwgo">Unlock</button><p class="msg err" id="pwbad" hidden>That password didn't work.</p></div>
<div class="card" id="result" hidden><h3 id="res-name"></h3><p class="msg" id="res-who"></p><p class="msg" id="res-check"></p><button class="btn go" id="dl">Download file</button><button class="btn" id="resend">Send this file again</button></div>
<div class="card" id="list" hidden><h3 id="list-h">Submissions</h3><ul class="subs" id="subs"></ul><button class="btn go" id="zip">Download all (.zip)</button></div>
<p class="msg" id="msg">Codes can be read in any order, and missed frames are fine: the receiver finishes as soon as it has enough of them.</p></section>
<section class="stage" part="stage"><div class="cam"><div class="idle" id="idle">Camera is off</div><video id="vid" playsinline muted hidden></video><canvas id="ov" hidden></canvas></div>
<div class="big" id="pct">0%</div><div class="bar" aria-hidden="true"><i id="bar"></i></div><p class="hud" id="state">Waiting for codes</p><p class="hud tip" id="tip" hidden></p><p class="hud flash" id="flash" hidden></p></section></div>`;
    const $ = id => r.getElementById(id); this.$ = $; const rc = this.receiver = new Receiver(); const ox = $('ov').getContext('2d');
    $('cam').onclick = () => rc.cameraOn ? this.stop() : this.start();
    $('cams').onchange = () => rc.cameraOn && this.start();
    $('clear').onclick = () => { rc.reset(); this._tried = null; $('result').hidden = $('unlock').hidden = true; ox.clearRect(0, 0, $('ov').width, $('ov').height); this._msg('Cleared. Ready for a new transfer.'); };
    $('collect').onchange = () => $('collect').checked ? this.setAttribute('collect', '') : this.removeAttribute('collect');
    $('media').onchange = async e => {
      const files = [...e.target.files]; e.target.value = ''; if (!files.length) return; this._camUi(false);
      try {
        const imgs = files.filter(f => f.type.startsWith('image/')), vids = files.filter(f => !f.type.startsWith('image/'));
        if (imgs.length) { this._msg('Scanning ' + imgs.length + ' image(s)…'); await rc.scanImages(imgs); }
        for (const v of vids) { if (rc.dec.done) break; this._msg('Scanning ' + v.name + '…'); await rc.scanVideoFile(v); }
        if (!rc.dec.done && !rc.result) this._msg(rc.dec.k ? 'Not enough codes yet: scan more of the stream.' : 'No new Beamcode codes were found.');
      } catch (er) { this._msg(er.message, true); }
    };
    $('pwgo').onclick = () => rc.unlock($('pw').value);
    $('pw').onkeydown = e => { if (e.key === 'Enter') rc.unlock($('pw').value); };
    $('dl').onclick = () => rc.result && saveBlob(rc.result.blob, rc.result.name);
    $('resend').onclick = () => rc.result && this.dispatchEvent(new CustomEvent('beam-resend', { detail: rc.result, bubbles: true, composed: true }));
    $('zip').onclick = () => this.downloadAll();
    $('subs').onclick = e => { const b = e.target.closest('button[data-i]'); if (b) { const s = this.submissions[+b.dataset.i]; saveBlob(s.blob, submissionName(s)); } };
    rc.on('progress', p => this._prog(p));
    rc.on('codes', d => {
      const c = $('ov'); if (c.width !== d.width || c.height !== d.height) { c.width = d.width; c.height = d.height; }
      ox.clearRect(0, 0, c.width, c.height); ox.lineWidth = Math.max(3, c.width / 250);
      for (const k of d.codes) { ox.strokeStyle = k.status === 'bad' ? '#ff5252' : k.status === 'repeat' ? '#4dabf7' : k.status === 'foreign' || k.status === 'other' ? '#ffb300' : '#00e083'; ox.beginPath(); k.corners.forEach((p, i) => ox[i ? 'lineTo' : 'moveTo'](p.x, p.y)); ox.closePath(); ox.stroke(); }
    });
    rc.on('switched', () => this._msg('The student restarted with a different code size: following the new stream.'));
    rc.on('password', p => {
      const cpw = this._classPw();
      if (cpw && this._tried !== rc.dec.session) { this._tried = rc.dec.session; rc.unlock(cpw); return; }
      $('unlock').hidden = false; $('pwbad').hidden = !p.wrong; $('pw').focus();
    });
    rc.on('error', e => this._msg('The file could not be rebuilt: ' + e.message, true));
    rc.on('file', f => this._got(f));
    this._sync();
  }
  attributeChangedCallback() { if (this.receiver) this._sync(); }
  _sync() {
    const $ = this.$, on = this.hasAttribute('collect');
    $('collect').checked = on; this.receiver.opts.keepScanning = on; $('cpw-wrap').hidden = !on || this.hasAttribute('password');
    this.shadowRoot.querySelector('h2').textContent = on ? 'Collect submissions' : 'Receive a file';
  }
  _classPw() { return this.getAttribute('password') || this.$('cpw').value || ''; }
  _got(f) {
    const $ = this.$, rc = this.receiver, who = [f.details.student, f.details.assignment].filter(Boolean).join(' · ');
    $('unlock').hidden = true; this._tried = null;
    this.dispatchEvent(new CustomEvent('beam-file', { detail: f, bubbles: true, composed: true }));
    if (this.hasAttribute('collect')) {
      this.submissions.push(f); this._renderList();
      const fl = $('flash'); fl.textContent = `Received ${f.details.student ? f.details.student + "'s " : ''}${f.name}. Ready for the next one.`; fl.hidden = false;
      clearTimeout(this._ft); this._ft = setTimeout(() => fl.hidden = true, 5000);
      rc.next(); return;
    }
    this._camUi(false); $('result').hidden = false; $('res-name').textContent = f.name; $('res-who').textContent = who; $('res-who').hidden = !who;
    $('res-check').innerHTML = f.verified ? '<span class="ok">Verified: an exact copy of the original (SHA-256 match).</span>' : '<span class="err">The checksum doesn\'t match the original. Try scanning again.</span>';
    $('dl').hidden = this.hasAttribute('no-download'); $('resend').hidden = this.hasAttribute('no-resend');
  }
  _renderList() {
    const $ = this.$, n = this.submissions.length; $('list').hidden = !n; $('list-h').textContent = n + (n === 1 ? ' submission' : ' submissions');
    $('zip').hidden = this.hasAttribute('no-download');
    $('subs').innerHTML = this.submissions.map((s, i) => `<li><b>${esc(s.details.student || 'No name')}</b><small>${esc([s.details.assignment, s.name, fmtB(s.bytes.length), s.receivedAt.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })].filter(Boolean).join(' · '))}${s.verified ? '' : ' · checksum failed'}</small>${this.hasAttribute('no-download') ? '' : `<button class="btn" data-i="${i}" aria-label="Download ${esc(s.name)}">Download</button>`}</li>`).reverse().join('');
  }
  downloadAll() { if (!this.submissions.length) return; const seen = {}; const files = this.submissions.map(s => { let n = submissionName(s); if (seen[n]) { const k = ++seen[n]; n = n.replace(/(\.[^.]*)?$/, m => ` (${k})` + m); } else seen[n] = 1; return { name: n, bytes: s.bytes }; }); saveBlob(makeZip(files), 'submissions.zip'); }
  clearSubmissions() { this.submissions = []; this._renderList(); }
  disconnectedCallback() { this.stop(); }
  async start() {
    const $ = this.$;
    try { await this.receiver.startCamera($('vid'), { deviceId: $('cams').value }); this._camUi(true); this._cams(); }
    catch (e) { this._msg('Camera unavailable: ' + (e.name === 'NotAllowedError' ? 'permission was denied.' : e.message), true); }
  }
  stop() { this.receiver.stopCamera(); this._camUi(false); }
  reset() { this.$('clear').click(); }
  _camUi(on) { const $ = this.$; $('vid').hidden = $('ov').hidden = !on; $('idle').hidden = on; $('cam').textContent = on ? 'Stop camera' : 'Start camera'; }
  async _cams() { const sel = this.$('cams'), cur = sel.value, list = await Receiver.cameras(); sel.innerHTML = '<option value="">Default camera</option>' + list.map(c => `<option value="${esc(c.id)}">${esc(c.label)}</option>`).join(''); sel.value = cur; }
  _msg(t, err) { const m = this.$('msg'); m.textContent = t; m.className = 'msg' + (err ? ' err' : ''); }
  _prog(p) {
    const $ = this.$; $('pct').textContent = (p.percent > 0 && p.percent < 10 && !p.done ? p.percent.toFixed(1) : Math.floor(p.percent)) + '%'; $('bar').style.width = p.percent + '%';
    $('r-got').textContent = p.collected.toLocaleString() + (p.blocks ? ' of ~' + p.needed.toLocaleString() : ''); $('r-rate').textContent = p.rate.toFixed(1) + ' / s'; $('r-bad').textContent = p.damaged.toLocaleString();
    if (p.file) { $('r-name').textContent = p.file.name; $('r-size').textContent = fmtB(p.file.size); $('r-enc').textContent = p.file.encrypted ? 'Yes' : 'No'; }
    else { $('r-name').textContent = 'waiting…'; $('r-size').textContent = $('r-enc').textContent = '—'; }
    $('state').textContent = p.done ? 'All data received' : !p.blocks ? (p.repeats > 3 ? 'That submission was already received' : p.scanning ? 'Looking for codes…' : 'Waiting for codes') : !p.file ? 'Receiving · waiting for the file header' : `Receiving · ${p.collected.toLocaleString()} of ~${p.needed.toLocaleString()} codes` + (p.eta != null ? ` · about ${fmtT(p.eta)} left` : '');
    const tip = $('tip'), H = p.hint;
    tip.hidden = !H;
    if (H) tip.textContent = H.kind === 'none' ? 'No code in view yet. Hold the student\'s screen so the code fills most of the camera picture.'
      : H.kind === 'small' ? `I can see a code, but its squares are too small for this camera (about ${H.px} camera pixels each). Move the screen closer, press Full screen on the student's computer, or choose Code size: Easy there.`
      : H.kind === 'faster' ? `Reading well. To finish sooner (about ${fmtT(H.then)} instead of ${fmtT(H.now)}), on the student's computer choose ${[H.to ? 'Code size: ' + H.to[0].toUpperCase() + H.to.slice(1) : '', H.sideBySide ? 'Codes: 2 side by side' : ''].filter(Boolean).join(' and ')} and press Start again. This screen will follow the new stream.`
      : 'I can see a code but can\'t read it yet. Hold the screen still and straight, tilt it away from lights or windows (glare), or choose Code size: Easy on the student\'s computer.';
    if (p.foreign > 5 && p.collected) this._msg('Codes from a different transfer are also in view and are being ignored. Press Clear to switch.');
    this.dispatchEvent(new CustomEvent('beam-progress', { detail: p, bubbles: true, composed: true }));
  }
}
if (typeof customElements !== 'undefined') {
  if (!customElements.get('beam-send')) customElements.define('beam-send', BeamSendElement);
  if (!customElements.get('beam-receive')) customElements.define('beam-receive', BeamReceiveElement);
}

const Beamcode = { version: '1.0.0', offline: true, Sender, Receiver, engine: BC, qr: QRCore, formatBytes: fmtB };
root.Beamcode = Beamcode;
})(typeof window !== 'undefined' ? window : globalThis);
export default (typeof window !== 'undefined' ? window : globalThis).Beamcode;
