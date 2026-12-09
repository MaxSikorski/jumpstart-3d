// Scan vision (Scan Studio): reading the size-coded QR markers on the scan mat and scale tags, and
// working out where the camera was for each picture.
//  - Every QR code in a picture is found (not just one), with its four outer corners.
//  - Mat codes say where they are on the mat and how big they are printed: "JSM:k:size" (k = 0..15
//    round the mat); loose scale tags say their size: "JST:id:size". Sizes are in mm, so a scan
//    comes out the real size, and tags of different sizes can be told apart and measured.
//  - From the corners: the lens (focal length, from how the flat mat is foreshortened) and the
//    camera's position and direction for each picture (a homography to start, then refined).
// No libraries; the QR reader is the same one Class Quest uses (reads mirrored webcams too).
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

function binarize(gray, W, H, win) {
  const bin = new Uint8Array(W * H);
  if (!win) { // one threshold for the whole picture (Otsu)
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

// grey values of a picture (ImageData-like), shrunk by an integer factor
export function grayOf(img, sc = 1) {
  const { width: W0, height: H0, data } = img, W = Math.floor(W0 / sc), H = Math.floor(H0 / sc);
  const g = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let s = 0;
    for (let dy = 0; dy < sc; dy++) for (let dx = 0; dx < sc; dx++) { const i = ((y * sc + dy) * W0 + x * sc + dx) * 4; s += data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114; }
    g[y * W + x] = s / (sc * sc);
  }
  return { g, W, H };
}
// how sharp a picture is (variance of the Laplacian over a grey image): blurry frames are skipped
export function sharpness({ g, W, H }) {
  let s = 0, s2 = 0, n = 0;
  for (let y = 1; y < H - 1; y += 2) for (let x = 1; x < W - 1; x += 2) { const i = y * W + x; const l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - W] - g[i + W]; s += l; s2 += l * l; n++; }
  return n ? s2 / n - (s / n) ** 2 : 0;
}

// Every QR code in the picture: [{ text, corners: [[x, y] × 4] (outer corners: top-left, top-right,
// bottom-right, bottom-left of the code as printed), n (modules across) }]
export function detectCodes(img, opts = {}) {
  const maxSide = opts.maxSide || 1600;
  const sc = Math.max(1, Math.ceil(Math.max(img.width, img.height) / maxSide));
  const { g, W, H } = grayOf(img, sc);
  const found = new Map();
  let finders = [];
  const wins = opts.quick ? [Math.max(9, (Math.min(W, H) / 12) | 1), 0] : [Math.max(9, (Math.min(W, H) / 16) | 1), Math.max(9, (Math.min(W, H) / 8) | 1), 0];
  for (const win of wins) {
    const bin = binarize(g, W, H, win);
    const r = decodeAll(bin, W, H, opts.max || 40);
    for (const c of r.codes) if (!found.has(c.text)) found.set(c.text, c);
    if (r.finders.length > finders.length) finders = r.finders;
    if (opts.want && found.size >= opts.want) break;
  }
  const up = ([x, y]) => [x * sc + (sc - 1) / 2, y * sc + (sc - 1) / 2];
  const codes = [...found.values()].map((c) => ({ ...c, corners: c.corners.map(up), finders: c.finders.map(up) }));
  // every finder square seen (codes that couldn't be read still show them): [x, y, size]
  codes.finders = finders.map((f) => [...up([f.x, f.y]), f.ms * sc]);
  return codes;
}

function decodeAll(bin, W, H, maxCodes) {
  const NONE = { codes: [], finders: [] };
  const at = (x, y) => (x >= 0 && y >= 0 && x < W && y < H ? bin[(y | 0) * W + (x | 0)] : 0);
  const ratioOk = (c) => { const t = c[0] + c[1] + c[2] + c[3] + c[4]; if (t < 7) return false; const m = t / 7, v = m / 1.6; return Math.abs(m - c[0]) < v && Math.abs(m - c[1]) < v && Math.abs(3 * m - c[2]) < 3 * v && Math.abs(m - c[3]) < v && Math.abs(m - c[4]) < v; };
  // runs along a line through (cx, cy) in direction (dx, dy): returns centre offset and total, or null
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
    // vertical check
    const v = runsAround(cx, y, 0, 1, mod * 4);
    if (!v) return;
    const cy = v.center;
    const h = runsAround(cx, cy, 1, 0, mod * 4);
    if (!h) return;
    const d = runsAround(h.center, cy, 1, 1, mod * 4); // diagonal
    if (!d) return;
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
    // centre of the dark middle run
    const lo = -(back2 - 1), hi = f2 - 1, mid = (lo + hi) / 2;
    return { center: (dx ? cx : cy) + mid * (dx || dy) / (dx && dy ? 1 : 1) * 1, total: c[0] + c[1] + c[2] + c[3] + c[4] };
  }
  function inside(x, y) { return x >= 0 && y >= 0 && x < W && y < H; }
  if (found.length < 3) return { codes: [], finders: found };
  // module size measured along the lines between the finders (right for any rotation)
  const along = (A, B) => {
    const L = Math.hypot(B.x - A.x, B.y - A.y), ux = (B.x - A.x) / L, uy = (B.y - A.y) / L, lim = A.ms * 6;
    const half = (sx) => { let k = 0, st = 0; while (k < lim) { const d = at(A.x + ux * sx * k, A.y + uy * sx * k); if (st === 0 && !d) st = 1; else if (st === 1 && d) st = 2; else if (st === 2 && !d) return k; k += 0.5; } return null; };
    const a1 = half(1), a2 = half(-1);
    return a1 && a2 ? (a1 + a2) / 7 : null;
  };
  // the timing lines (row 6 and column 6 alternate dark and light between the finders)
  function timingOk(tl, tr, bl, n) {
    const ux = [(tr.x - tl.x) / (n - 7), (tr.y - tl.y) / (n - 7)], uy = [(bl.x - tl.x) / (n - 7), (bl.y - tl.y) / (n - 7)];
    let good = 0, all = 0;
    for (let c = 8; c <= n - 9; c++) {
      const want = c % 2 === 0 ? 1 : 0;
      // row 6 (along the top) and column 6 (down the left), module centres
      const a = at(tl.x + ux[0] * (c - 3) + uy[0] * 3, tl.y + ux[1] * (c - 3) + uy[1] * 3);
      const b = at(tl.x + uy[0] * (c - 3) + ux[0] * 3, tl.y + uy[1] * (c - 3) + ux[1] * 3);
      good += (a === want) + (b === want); all += 2;
    }
    return good >= all * 0.7;
  }
  // every set of three finders that makes a right-angled corner, best first
  const cand = found.sort((a, b) => b.n - a.n).slice(0, 64);
  const tri = [];
  for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) for (let k = j + 1; k < cand.length; k++) {
    const P = [cand[i], cand[j], cand[k]];
    const msA = (P[0].ms + P[1].ms + P[2].ms) / 3;
    if (P.some((p) => Math.abs(p.ms - msA) > msA * 0.45)) continue;
    const d = [[0, 1], [1, 2], [0, 2]].map(([a, b]) => Math.hypot(P[a].x - P[b].x, P[a].y - P[b].y));
    const li = d.indexOf(Math.max(...d)), tl = li === 0 ? 2 : li === 1 ? 0 : 1, o = [0, 1, 2].filter((q) => q !== tl);
    const a = d.filter((_, q) => q !== li), hyp = d[li];
    // finders 14 (version 1) to 50 (version 10) modules apart, the two sides alike
    if (Math.min(...a) < msA * 10 || Math.max(...a) > msA * 60 || Math.max(...a) > Math.min(...a) * 1.9) continue;
    const score = Math.abs(a[0] - a[1]) / Math.max(...a) + Math.abs(hyp - Math.hypot(a[0], a[1])) / hyp;
    if (score < 0.45) tri.push({ score, tl: P[tl], b: P[o[0]], c: P[o[1]], msA });
  }
  tri.sort((p, q) => p.score - q.score);
  const used = new Set(), out = [];
  let tries = 0;
  for (const t of tri) {
    if (used.has(t.tl) || used.has(t.b) || used.has(t.c)) continue;
    if (++tries > maxCodes * 3 || out.length >= maxCodes) break;
    let { tl, b: tr, c: bl } = t;
    if ((tr.x - tl.x) * (bl.y - tl.y) - (tr.y - tl.y) * (bl.x - tl.x) < 0) [tr, bl] = [bl, tr];
    const mss = [along(tl, tr), along(tr, tl), along(tl, bl), along(bl, tl)].filter(Boolean);
    const ms = mss.length ? mss.reduce((x, y) => x + y, 0) / mss.length : t.msA;
    const d1 = Math.hypot(tr.x - tl.x, tr.y - tl.y) / ms, d2 = Math.hypot(bl.x - tl.x, bl.y - tl.y) / ms;
    let dim = Math.round((d1 + d2) / 2) + 7;
    switch (dim & 3) { case 0: dim++; break; case 2: dim--; break; case 3: dim += 2; break; }
    let r = null;
    for (const dd of [0, -4, 4]) {
      const n = dim + dd, ver = (n - 17) / 4;
      if (ver < 1 || ver > 15) continue;
      // a real code has the dotted timing lines between its finders: a quick check first
      if (!timingOk(tl, tr, bl, n)) continue;
      r = readGrid(tl, tr, bl, ms, n, ver, true);
      if (r) { r.n = n; break; }
    }
    if (!r) continue;
    used.add(t.tl); used.add(t.b); used.add(t.c);
    const n = r.n, P = (gx, gy) => (r.tr ? r.T(gy, gx) : r.T(gx, gy));
    out.push({ text: r.text, n, mir: r.tr, corners: [P(0, 0), P(n, 0), P(n, n), P(0, n)], finders: [P(3.5, 3.5), P(n - 3.5, 3.5), P(3.5, n - 3.5)] });
  }
  void NONE;
  return { codes: out, finders: found };
  function readGrid(tl, tr, bl, ms, n, ver, quick = false) {
    // the fourth point: the bottom-right alignment pattern (version 2+), or the corner; when the
    // picture is tilted these are only estimates, so nearby points are tried too
    const br = { x: tr.x - tl.x + bl.x, y: tr.y - tl.y + bl.y };
    let src, starts;
    if (ver >= 2) {
      const k = 1 - 3 / (n - 7), ex = tl.x + k * (br.x - tl.x), ey = tl.y + k * (br.y - tl.y);
      const ap = findAlign(ex, ey, ms);
      src = [[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5], [n - 6.5, n - 6.5]];
      starts = ap ? [[ap.x, ap.y], [ex, ey]] : [[ex, ey]];
    } else { src = [[3.5, 3.5], [n - 3.5, 3.5], [3.5, n - 3.5], [n - 3.5, n - 3.5]]; starts = [[br.x, br.y]]; }
    const ux = [(tr.x - tl.x) / (n - 7), (tr.y - tl.y) / (n - 7)], uy = [(bl.x - tl.x) / (n - 7), (bl.y - tl.y) / (n - 7)];
    const offs = [[0, 0]];
    for (let r = 0.75; r <= (quick ? 1.51 : 3.01); r += 0.75) for (let a = -r; a <= r + 1e-9; a += 0.75) for (let b = -r; b <= r + 1e-9; b += 0.75) if (Math.max(Math.abs(a), Math.abs(b)) > r - 0.7) offs.push([a, b]);
    let fmtSeen = false;
    for (const st of starts) for (const [a, b] of offs) {
      const p4 = [st[0] + ux[0] * a + uy[0] * b, st[1] + ux[1] * a + uy[1] * b];
      const T = quadToQuad(src, [[tl.x, tl.y], [tr.x, tr.y], [bl.x, bl.y], p4]);
      const grid = Array.from({ length: n }, () => new Uint8Array(n));
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const q = T(x + 0.5, y + 0.5); grid[y][x] = at(q[0], q[1]); }
      const r = readCodes(grid, n, ver);
      if (r != null) return { text: r, T, tr: false };
      // a mirrored camera (many laptop webcams and Chromebooks flip the picture) shows the code
      // flipped, which reads as the code turned over its diagonal: read it transposed
      const tg = Array.from({ length: n }, (_, y) => Uint8Array.from({ length: n }, (_, x) => grid[x][y]));
      const r2 = readCodes(tg, n, ver);
      if (r2 != null) return { text: r2, T, tr: true };
    }
    void fmtSeen;
    return null;
  }
  function findAlign(ex, ey, ms) {
    const R = Math.ceil(ms * 6);
    let best = null;
    for (let y = Math.round(ey - R); y <= ey + R; y++) for (let x = Math.round(ex - R); x <= ex + R; x++) {
      if (!at(x, y)) continue;
      // a dark centre, light ring, dark ring: check runs both ways
      const ok = (dx, dy) => { let k = 1, l = 0, d = 0; while (at(x + dx * k, y + dy * k) && k < ms * 2) k++; const c1 = k; while (!at(x + dx * k, y + dy * k) && k - c1 < ms * 2) { l++; k++; } const c2 = k; while (at(x + dx * k, y + dy * k) && k - c2 < ms * 2) { d++; k++; } return l > ms * 0.4 && l < ms * 1.8 && d > ms * 0.4 && c1 < ms * 1.6; };
      if (ok(1, 0) && ok(-1, 0) && ok(0, 1) && ok(0, -1)) { const s = Math.hypot(x - ex, y - ey); if (!best || s < best.s) best = { x: x + 0.5, y: y + 0.5, s }; }
    }
    return best;
  }
}
// perspective from the grid square to the picture
function quadToQuad(src, dst) {
  const sq2q = (p) => {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = p; // order: TL, TR, BL, BR
    const dx3 = x0 - x1 + x3 - x2, dy3 = y0 - y1 + y3 - y2;
    if (Math.abs(dx3) < 1e-9 && Math.abs(dy3) < 1e-9) return [x1 - x0, x2 - x0, x0, y1 - y0, y2 - y0, y0, 0, 0, 1];
    const dx1 = x1 - x3, dx2 = x2 - x3, dy1 = y1 - y3, dy2 = y2 - y3, den = dx1 * dy2 - dx2 * dy1;
    const g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
    return [x1 - x0 + g * x1, x2 - x0 + h * x2, x0, y1 - y0 + g * y1, y2 - y0 + h * y2, y0, g, h, 1];
  };
  const A = sq2q(dst), B = sq2q(src);
  // inverse of B (adjugate)
  const [a, b, c, d, e, f, g, h, i] = B;
  const Bi = [e * i - f * h, c * h - b * i, b * f - c * e, f * g - d * i, a * i - c * g, c * d - a * f, d * h - e * g, b * g - a * h, a * e - b * d];
  const M = (P, Q) => [P[0] * Q[0] + P[1] * Q[3] + P[2] * Q[6], P[0] * Q[1] + P[1] * Q[4] + P[2] * Q[7], P[0] * Q[2] + P[1] * Q[5] + P[2] * Q[8], P[3] * Q[0] + P[4] * Q[3] + P[5] * Q[6], P[3] * Q[1] + P[4] * Q[4] + P[5] * Q[7], P[3] * Q[2] + P[4] * Q[5] + P[5] * Q[8], P[6] * Q[0] + P[7] * Q[3] + P[8] * Q[6], P[6] * Q[1] + P[7] * Q[4] + P[8] * Q[7], P[6] * Q[2] + P[7] * Q[5] + P[8] * Q[8]];
  const T = M(A, Bi);
  return (x, y) => { const w = T[6] * x + T[7] * y + T[8]; return [(T[0] * x + T[1] * y + T[2]) / w, (T[3] * x + T[4] * y + T[5]) / w]; };
}
// grid of modules → text
function readCodes(grid, n, ver) {
  const fmt1 = (() => { let b = 0; const get = (x, y) => grid[y][x]; const seq = []; for (let i = 0; i <= 5; i++) seq.push(get(8, i)); seq.push(get(8, 7), get(8, 8), get(7, 8)); for (let i = 9; i < 15; i++) seq.push(get(14 - i, 8)); seq.forEach((v, i) => (b |= v << i)); return b; })();
  const fmt2 = (() => { let b = 0; const seq = []; for (let i = 0; i < 8; i++) seq.push(grid[8][n - 1 - i]); for (let i = 8; i < 15; i++) seq.push(grid[n - 15 + i][8]); seq.forEach((v, i) => (b |= v << i)); return b; })();
  let mask = -1, bestD = 99;
  for (let m = 0; m < 8; m++) { const f = qrFormatBits(m); for (const g of [fmt1, fmt2]) { let x = f ^ g, d = 0; while (x) { d += x & 1; x >>>= 1; } if (d < bestD) { bestD = d; mask = m; } } }
  if (bestD > 3) return null;
  const fn = qrFunctionMap(ver), e = QR_EC_M[ver];
  const bits = [];
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < n; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? n - 1 - vert : vert;
      if (!fn[y][x]) bits.push(grid[y][x] ^ (qrMask(mask, x, y) ? 1 : 0));
    }
  }
  const nb = e[1] + e[3], total = e[1] * (e[2] + e[0]) + e[3] * (e[4] + e[0]);
  const cw = []; for (let i = 0; i < total; i++) { let b = 0; for (let k = 0; k < 8; k++) b = (b << 1) | (bits[i * 8 + k] || 0); cw.push(b); }
  const lens = []; for (let g = 0; g < 2; g++) for (let b = 0; b < e[1 + g * 2]; b++) lens.push(e[2 + g * 2]);
  const blocks = lens.map((L) => ({ d: [], ec: [], L }));
  let p = 0; const maxD = Math.max(...lens);
  for (let i = 0; i < maxD; i++) for (const b of blocks) if (i < b.L) b.d.push(cw[p++]);
  for (let i = 0; i < e[0]; i++) for (const b of blocks) b.ec.push(cw[p++]);
  const data = [];
  for (const b of blocks) { const fixed = rsCorrect([...b.d, ...b.ec], e[0]); if (!fixed) return null; data.push(...fixed.slice(0, b.L)); }
  // segments (byte mode)
  let bp = 0; const rd = (len) => { let v = 0; for (let i = 0; i < len; i++) { v = (v << 1) | ((data[bp >>> 3] >>> (7 - (bp & 7))) & 1); bp++; } return v; };
  const out = [];
  while (bp + 4 <= data.length * 8) {
    const mode = rd(4);
    if (mode === 0) break;
    if (mode !== 4) return null;
    const cnt = rd(ver <= 9 ? 8 : 16);
    for (let i = 0; i < cnt; i++) out.push(rd(8));
  }
  try { return new TextDecoder().decode(new Uint8Array(out)); } catch (er) { return null; }
}
// Reed–Solomon error correction (codewords, number of check bytes) → corrected or null
function rsCorrect(msg, nsym) {
  const synd = []; let err = false;
  for (let i = 0; i < nsym; i++) { let s = 0; for (const c of msg) s = gmul(s, GF_EXP[i]) ^ c; synd.push(s); if (s) err = true; }
  if (!err) return msg;
  // Berlekamp–Massey
  let C = [1], B = [1], L = 0, m = 1, bb = 1;
  for (let n = 0; n < nsym; n++) {
    let d = synd[n]; for (let i = 1; i <= L; i++) d ^= gmul(C[i] || 0, synd[n - i]);
    if (d === 0) { m++; continue; }
    const T = C.slice(), coef = gmul(d, GF_EXP[255 - GF_LOG[bb]]);
    while (C.length < B.length + m) C.push(0);
    for (let i = 0; i < B.length; i++) C[i + m] ^= gmul(coef, B[i]);
    if (2 * L <= n) { L = n + 1 - L; B = T; bb = d; m = 1; } else m++;
  }
  // Chien search: error positions
  const N = msg.length, pos = [];
  for (let i = 0; i < N; i++) { const xi = GF_EXP[(255 - i) % 255]; let s = 0; for (let k = C.length - 1; k >= 0; k--) s = gmul(s, xi) ^ (C[k] || 0); if (s === 0) pos.push(N - 1 - i); }
  if (pos.length !== L) return null;
  // Forney
  const out = msg.slice();
  // error evaluator Ω = S(x)·C(x) mod x^nsym
  const S = synd, Om = new Array(nsym).fill(0);
  for (let i = 0; i < nsym; i++) for (let j = 0; j <= i && j < C.length; j++) Om[i] ^= gmul(C[j] || 0, S[i - j]);
  for (const p of pos) {
    const xpow = N - 1 - p, X = GF_EXP[xpow], Xi = GF_EXP[(255 - xpow) % 255];
    let num = 0; for (let i = nsym - 1; i >= 0; i--) num = gmul(num, Xi) ^ Om[i];
    let den = 0; for (let i = 1; i < C.length; i += 2) den ^= gmul(C[i] || 0, GF_EXP[(GF_LOG[Xi] * (i - 1)) % 255]);
    if (!den) return null;
    const mag = gmul(X, gmul(num, GF_EXP[255 - GF_LOG[den]]));
    out[p] ^= mag;
  }
  // check
  for (let i = 0; i < nsym; i++) { let s = 0; for (const c of out) s = gmul(s, GF_EXP[i]) ^ c; if (s) return null; }
  return out;
}

// ================================================================== markers and the mat
// The mat: 180 mm square, 16 codes (24 mm) round its edge, the object in the middle circle.
// Mat coordinates: mm, centre of the mat at 0, x to the right, y away from you, z up.
export const MAT = (() => {
  // 190 × 250 mm (fits Letter and A4), 14 codes of 32 mm round the edge
  const S = 32, EX = 79, EY = 109, codes = [];
  for (const [x, y] of [[-EX, EY], [-EX, EY / 2], [-EX, 0], [-EX, -EY / 2], [-EX, -EY], [-EX / 3, -EY], [EX / 3, -EY], [EX, -EY], [EX, -EY / 2], [EX, 0], [EX, EY / 2], [EX, EY], [EX / 3, EY], [-EX / 3, EY]]) codes.push([+x.toFixed(3), +y.toFixed(3)]);
  return { w: 190, h: 250, code: S, codes, area: 58, text: (k) => `JSM:${k}:${S}` };
})();
// what a code says: a mat code (where it is and its size) or a scale tag (its size)
export function parseMarker(text) {
  const m = /^JS(M|T):(\d+):(\d+(?:\.\d+)?)$/.exec(String(text || "").trim());
  if (!m) return null;
  return { kind: m[1] === "M" ? "mat" : "tag", id: +m[2], size: +m[3], key: (m[1] === "M" ? "M" : "T") + m[2] };
}
// the four outer corners of a mat code on the mat (mm, z = 0), in the order detectCodes gives
export function matCorners(k, size = MAT.code, scale = 1) {
  const [cx, cy] = MAT.codes[k], h = (size / 2) * scale;
  return [[cx * scale - h, cy * scale + h, 0], [cx * scale + h, cy * scale + h, 0], [cx * scale + h, cy * scale - h, 0], [cx * scale - h, cy * scale - h, 0]];
}
// the three finder squares of a mat code on the mat (top-left, top-right, bottom-left), n modules
export function matFinders(k, n = 21, size = MAT.code, scale = 1) {
  const [cx, cy] = MAT.codes[k], m = (size * scale) / n, x0 = cx * scale - (size * scale) / 2, y0 = cy * scale + (size * scale) / 2;
  return [[x0 + 3.5 * m, y0 - 3.5 * m, 0], [x0 + (n - 3.5) * m, y0 - 3.5 * m, 0], [x0 + 3.5 * m, y0 - (n - 3.5) * m, 0]];
}
// a code's own square (its centre at 0, flat, the same corner order)
export function tagCorners(size) { const h = size / 2; return [[-h, h, 0], [h, h, 0], [h, -h, 0], [-h, -h, 0]]; }

// ================================================================== small linear algebra
const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm3 = (a) => Math.hypot(a[0], a[1], a[2]);
// solve A x = b (n×n, Gaussian elimination with pivoting); A as array of rows
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-14) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / r[i]);
}
// homography from plane points (x, y) to picture points (u, v): least squares with h33 = 1,
// points normalised first
export function homography(src, dst) {
  if (src.length < 4) return null;
  const nrm = (P) => { let mx = 0, my = 0; for (const p of P) { mx += p[0]; my += p[1]; } mx /= P.length; my /= P.length; let d = 0; for (const p of P) d += Math.hypot(p[0] - mx, p[1] - my); d = d / P.length || 1; const s = Math.SQRT2 / d; return { s, mx, my, P: P.map((p) => [(p[0] - mx) * s, (p[1] - my) * s]) }; };
  const A = nrm(src), B = nrm(dst);
  const N = Array.from({ length: 8 }, () => new Array(8).fill(0)), r = new Array(8).fill(0);
  for (let i = 0; i < A.P.length; i++) {
    const [x, y] = A.P[i], [u, v] = B.P[i];
    const rows = [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]];
    for (const row of rows) for (let a = 0; a < 8; a++) { r[a] += row[a] * row[8]; for (let c = 0; c < 8; c++) N[a][c] += row[a] * row[c]; }
  }
  const h = solve(N, r);
  if (!h) return null;
  const Hn = [[h[0], h[1], h[2]], [h[3], h[4], h[5]], [h[6], h[7], 1]];
  // undo the normalisation: H = Tb^-1 Hn Ta
  const Ta = [[A.s, 0, -A.s * A.mx], [0, A.s, -A.s * A.my], [0, 0, 1]];
  const Tbi = [[1 / B.s, 0, B.mx], [0, 1 / B.s, B.my], [0, 0, 1]];
  const mul = (P, Q) => P.map((row) => [0, 1, 2].map((c) => row[0] * Q[0][c] + row[1] * Q[1][c] + row[2] * Q[2][c]));
  return mul(Tbi, mul(Hn, Ta));
}
// the focal length (pixels) from one homography of a flat target, with the centre of the picture
// as the lens centre and square pixels (Zhang's constraints, one unknown); null when the view is
// too square-on to tell
export function focalFromH(H, cx, cy) {
  // h1, h2 with the centre moved to 0
  const c = (j) => [H[0][j] - cx * H[2][j], H[1][j] - cy * H[2][j], H[2][j]];
  const a = c(0), b = c(1);
  // h1^T w h2 = 0 and h1^T w h1 = h2^T w h2 with w = diag(1/f², 1/f², 1)
  const est = [];
  const d1 = a[2] * b[2]; if (Math.abs(d1) > 1e-12) { const f2 = -(a[0] * b[0] + a[1] * b[1]) / d1; if (f2 > 0) est.push(Math.sqrt(f2)); }
  const d2 = a[2] * a[2] - b[2] * b[2]; if (Math.abs(d2) > 1e-12) { const f2 = -((a[0] * a[0] + a[1] * a[1]) - (b[0] * b[0] + b[1] * b[1])) / d2; if (f2 > 0) est.push(Math.sqrt(f2)); }
  if (!est.length) return null;
  return est.reduce((p, q) => p + q, 0) / est.length;
}
// rotation from an axis-angle vector, and back
export function rodrigues(r) {
  const th = norm3(r);
  if (th < 1e-12) return [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  const k = [r[0] / th, r[1] / th, r[2] / th], c = Math.cos(th), s = Math.sin(th), v = 1 - c;
  return [[c + k[0] * k[0] * v, k[0] * k[1] * v - k[2] * s, k[0] * k[2] * v + k[1] * s], [k[1] * k[0] * v + k[2] * s, c + k[1] * k[1] * v, k[1] * k[2] * v - k[0] * s], [k[2] * k[0] * v - k[1] * s, k[2] * k[1] * v + k[0] * s, c + k[2] * k[2] * v]];
}
export function rotToVec(R) {
  const tr = R[0][0] + R[1][1] + R[2][2], th = Math.acos(Math.max(-1, Math.min(1, (tr - 1) / 2)));
  if (th < 1e-9) return [0, 0, 0];
  if (Math.PI - th < 1e-6) { // 180°: from the diagonal
    const x = Math.sqrt(Math.max(0, (R[0][0] + 1) / 2)), y = Math.sqrt(Math.max(0, (R[1][1] + 1) / 2)) * (R[0][1] >= 0 ? 1 : -1), z = Math.sqrt(Math.max(0, (R[2][2] + 1) / 2)) * (R[0][2] >= 0 ? 1 : -1);
    return [x * th, y * th, z * th];
  }
  const s = th / (2 * Math.sin(th));
  return [(R[2][1] - R[1][2]) * s, (R[0][2] - R[2][0]) * s, (R[1][0] - R[0][1]) * s];
}
// camera pose from the homography of a flat target (z = 0) and the lens: world → camera R, t
export function poseFromH(H, f, cx, cy) {
  const Ki = (v) => [(v[0] - cx * v[2]) / f, (v[1] - cy * v[2]) / f, v[2]];
  let r1 = Ki([H[0][0], H[1][0], H[2][0]]), r2 = Ki([H[0][1], H[1][1], H[2][1]]), t = Ki([H[0][2], H[1][2], H[2][2]]);
  const l = 2 / (norm3(r1) + norm3(r2));
  r1 = r1.map((x) => x * l); r2 = r2.map((x) => x * l); t = t.map((x) => x * l);
  if (t[2] < 0) { r1 = r1.map((x) => -x); r2 = r2.map((x) => -x); t = t.map((x) => -x); }
  // make the two axes square to each other (split the difference) and add the third
  const n1 = norm3(r1), n2 = norm3(r2); r1 = r1.map((x) => x / n1); r2 = r2.map((x) => x / n2);
  const c = r1.map((x, i) => x + r2[i]), d = r1.map((x, i) => x - r2[i]), nc = norm3(c), nd = norm3(d);
  const a1 = c.map((x, i) => (x / nc + d[i] / nd) / Math.SQRT2), a2 = c.map((x, i) => (x / nc - d[i] / nd) / Math.SQRT2);
  const a3 = cross3(a1, a2);
  const R = [[a1[0], a2[0], a3[0]], [a1[1], a2[1], a3[1]], [a1[2], a2[2], a3[2]]];
  return { R, t };
}
export function project(cam, p) {
  const { R, t, f, cx, cy } = cam;
  const x = R[0][0] * p[0] + R[0][1] * p[1] + R[0][2] * p[2] + t[0], y = R[1][0] * p[0] + R[1][1] * p[1] + R[1][2] * p[2] + t[1], z = R[2][0] * p[0] + R[2][1] * p[1] + R[2][2] * p[2] + t[2];
  return [f * x / z + cx, f * y / z + cy, z];
}
// refine a pose (and the focal length too, if asked) to match the points: Levenberg–Marquardt on
// the reprojection error; world points P (3D), picture points Q (2D)
export function refinePose(cam, P, Q, opts = {}) {
  let r = rotToVec(cam.R), t = [...cam.t], f = cam.f;
  const withF = !!opts.focal, np = withF ? 7 : 6;
  const resid = (rr, tt, ff) => { const R = rodrigues(rr), c = { R, t: tt, f: ff, cx: cam.cx, cy: cam.cy }, out = []; for (let i = 0; i < P.length; i++) { const q = project(c, P[i]); out.push(q[0] - Q[i][0], q[1] - Q[i][1]); } return out; };
  const pack = () => [...r, ...t, ...(withF ? [f] : [])];
  const unpack = (x) => [x.slice(0, 3), x.slice(3, 6), withF ? x[6] : f];
  let x = pack(), e = resid(r, t, f), err = e.reduce((s, v) => s + v * v, 0), lam = 1e-3;
  for (let it = 0; it < (opts.iters || 25); it++) {
    const J = [];
    for (let k = 0; k < np; k++) { const h = k < 3 ? 1e-6 : k < 6 ? 1e-4 * Math.max(1, Math.abs(x[k])) : 1e-3 * x[k]; const x2 = [...x]; x2[k] += h; const [a, b, c] = unpack(x2); const e2 = resid(a, b, c); J.push(e2.map((v, i) => (v - e[i]) / h)); }
    const A = Array.from({ length: np }, (_, i) => Array.from({ length: np }, (_, j) => { let s = 0; for (let q = 0; q < e.length; q++) s += J[i][q] * J[j][q]; return s; }));
    const g = Array.from({ length: np }, (_, i) => { let s = 0; for (let q = 0; q < e.length; q++) s += J[i][q] * e[q]; return -s; });
    let improved = false;
    for (let tries = 0; tries < 8; tries++) {
      const Ad = A.map((row, i) => row.map((v, j) => (i === j ? v * (1 + lam) + 1e-12 : v)));
      const dx = solve(Ad, g);
      if (!dx) { lam *= 10; continue; }
      const x2 = x.map((v, i) => v + dx[i]);
      const [a, b, c] = unpack(x2);
      const e2 = resid(a, b, c), err2 = e2.reduce((s, v) => s + v * v, 0);
      if (err2 < err) { x = x2; e = e2; err = err2; lam = Math.max(1e-7, lam / 4); improved = true; break; }
      lam *= 8;
    }
    if (!improved || err < 1e-10) break;
  }
  const [a, b, c] = unpack(x);
  return { R: rodrigues(a), t: b, f: c, cx: cam.cx, cy: cam.cy, rms: Math.sqrt(err / Math.max(1, P.length)) };
}
// where the camera is (world), and which way it looks
export function camCenter(cam) { const { R, t } = cam; return [0, 1, 2].map((i) => -(R[0][i] * t[0] + R[1][i] * t[1] + R[2][i] * t[2])); }

// ================================================================== a whole picture
// The camera for a picture from the codes in it. known: Map key → world corners (mat codes are
// known from the start; loose tags are learnt as they are seen beside known ones). Returns
// { cam, used, rms } or null. f: the focal length in pixels (null: work it out from this picture).
export function solveView(codes, W, H, known, f = null, opts = {}) {
  const cx = W / 2, cy = H / 2;
  const P = [], Q = [], used = [];
  for (const c of codes) {
    const m = parseMarker(c.text);
    if (!m) continue;
    const wc = known.get(m.key);
    if (!wc) continue;
    for (let i = 0; i < 4; i++) { P.push(wc[i]); Q.push(c.corners[i]); }
    used.push(m.key);
  }
  if (used.length < 1) return null;
  // a start from the codes that are flat on the table (z = 0)
  const flat = P.map((p, i) => i).filter((i) => Math.abs(P[i][2]) < 1e-6);
  let H0 = flat.length >= 4 ? homography(flat.map((i) => P[i]), flat.map((i) => Q[i])) : null;
  let start;
  let ff = f;
  if (H0) {
    if (!ff) ff = focalFromH(H0, cx, cy);
    if (!ff || !(ff > 0.2 * W && ff < 6 * W)) ff = f || 0.85 * Math.max(W, H);
    start = poseFromH(H0, ff, cx, cy);
  } else {
    // a single tag standing somewhere: its own square, then moved by where it is in the world
    const c0 = codes.find((c) => { const m = parseMarker(c.text); return m && known.has(m.key); });
    const m0 = parseMarker(c0.text), sq = tagCorners(m0.size), wc = known.get(m0.key);
    const Ht = homography(sq.map((p) => p), c0.corners);
    ff = ff || 0.85 * Math.max(W, H);
    const pt = poseFromH(Ht, ff, cx, cy);
    // world corners = A·square + o: undo it (A from the tag's world corners)
    const ex = wc[1].map((v, i) => (v - wc[0][i]) / m0.size), ey = wc[0].map((v, i) => (v - wc[3][i]) / m0.size), ez = cross3(ex, ey);
    const o = wc.reduce((s, p) => s.map((v, i) => v + p[i] / 4), [0, 0, 0]);
    const A = [[ex[0], ey[0], ez[0]], [ex[1], ey[1], ez[1]], [ex[2], ey[2], ez[2]]];
    // cam = Rt·(A^T (X - o)) + tt
    const R = pt.R.map((row) => [0, 1, 2].map((c) => row[0] * A[c][0] + row[1] * A[c][1] + row[2] * A[c][2]));
    const t = pt.t.map((v, i) => v - (R[i][0] * o[0] + R[i][1] * o[1] + R[i][2] * o[2]));
    start = { R, t };
  }
  let cam = refinePose({ ...start, f: ff, cx, cy }, P, Q, { focal: !f && !!opts.refineFocal && used.length >= 4 });
  if (!(cam.rms < (opts.maxRms || Math.max(4, W / 160)))) return null;
  // the mat's other codes, read or not: their finder squares are where the layout says, so every
  // finder seen near a predicted place adds a point (codes too small or blurred to read still help)
  let extra = 0;
  if (opts.matScale != null && codes.finders && codes.finders.length) {
    const P2 = [...P], Q2 = [...Q], taken = new Set();
    for (let k = 0; k < MAT.codes.length; k++) {
      if (used.includes("M" + k)) continue;
      for (const w of matFinders(k, 21, MAT.code, opts.matScale)) {
        const q = project(cam, w);
        if (!(q[2] > 0)) continue;
        let best = -1, bd = Infinity;
        codes.finders.forEach((fd, i) => { const d = Math.hypot(fd[0] - q[0], fd[1] - q[1]); if (d < bd) { bd = d; best = i; } });
        if (best >= 0 && !taken.has(best) && bd < Math.max(3, codes.finders[best][2] * 2.5)) { taken.add(best); P2.push(w); Q2.push(codes.finders[best].slice(0, 2)); extra++; }
      }
    }
    if (extra >= 3) {
      const c2 = refinePose(cam, P2, Q2, { focal: !f && !!opts.refineFocal });
      if (c2.rms < cam.rms * 2.5 + 1) cam = c2;
    }
  }
  // a camera under the table, or a single code with few other squares to back it up, isn't trusted
  const cc = camCenter(cam);
  if (opts.matScale != null && cc[2] < 10) return null;
  const ok = used.length >= 2 || extra >= 15;
  return { cam, used, rms: cam.rms, points: P.length + extra, extra, ok };
}
// learn where loose tags are from a picture whose camera is known: their corners in the world
export function placeTags(codes, cam, known, learnt) {
  for (const c of codes) {
    const m = parseMarker(c.text);
    if (!m || m.kind !== "tag" || known.has(m.key)) continue;
    const sq = tagCorners(m.size), Ht = homography(sq, c.corners);
    if (!Ht) continue;
    const pt = refinePose({ ...poseFromH(Ht, cam.f, cam.cx, cam.cy), f: cam.f, cx: cam.cx, cy: cam.cy }, sq, c.corners);
    if (!(pt.rms < 3)) continue;
    // tag → camera → world
    const toWorld = (p) => { const pc = [0, 1, 2].map((i) => pt.R[i][0] * p[0] + pt.R[i][1] * p[1] + pt.R[i][2] * p[2] + pt.t[i]).map((v, i) => v - cam.t[i]); return [0, 1, 2].map((i) => cam.R[0][i] * pc[0] + cam.R[1][i] * pc[1] + cam.R[2][i] * pc[2]); };
    const w = sq.map(toWorld);
    const l = learnt.get(m.key) || { sum: sq.map(() => [0, 0, 0]), n: 0 };
    w.forEach((p, i) => { for (let k = 0; k < 3; k++) l.sum[i][k] += p[k]; });
    l.n++;
    learnt.set(m.key, l);
    if (l.n >= 3) known.set(m.key, l.sum.map((s) => s.map((v) => v / l.n)));
  }
}
export function matKnown(scale = 1) { const k = new Map(); MAT.codes.forEach((_, i) => k.set("M" + i, matCorners(i, MAT.code, scale))); return k; }
