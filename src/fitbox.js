// Fitted Case Maker: a box with a pocket shaped exactly like each item you put in it (tools,
// game pieces, a phone, pens…), a little looser by the fit gap, so each one sits snug in its own
// place. Our own tool (the idea of foam-style cut-outs for a toolbox, made printable).
//
// The items are looked at from above: each one's outline (its shadow on the ground) becomes a
// pocket, cut down from the top to a depth (a share of the item's height, or a set depth). The
// floor can follow the item's underside (a cradle: round things lie in a curved trough). Items can
// be your own objects or ready-made ones (batteries, pencils, cards…); with none, the case is a
// typed size with compartments. Finger holes help lift the items out. A lid can lift off (a lip
// that fits over a step round the top), sit flat on magnets, or swing on a pin hinge, with words,
// a shape or a traced picture engraved into or raised on it. Whole cases come as templates.
//
// Everything is built from plain parts the engine knows (boxes, cylinders and extruded outlines),
// so the case stays editable: open it again and change anything.

import { contours, simplifyRing, smoothRing, ringArea } from "./trace.js";

const r6 = (x) => Math.round(x * 1e6) / 1e6;
const T = (x = 0, y = 0, z = 0) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, r6(x), r6(y), r6(z), 1];
const prim = (kind, p) => ({ t: "prim", kind, p: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "number" ? r6(v) : v])), mods: [] });
const kid = (node, m = T(), hole = false) => ({ node, m, hole });
const group = (children) => ({ t: "group", children, mods: [] });
const PLANE = (z) => ({ o: [0, 0, r6(z)], x: [1, 0, 0], n: [0, 0, 1] });
const ringSegs = (ring) => ring.map((a, i) => ({ t: "line", a: [r6(a[0]), r6(a[1])], b: [r6(ring[(i + 1) % ring.length][0]), r6(ring[(i + 1) % ring.length][1])] }));
const extrudeRings = (rings, z, h) => ({ t: "extrude", regions: rings.map((r) => ({ outer: ringSegs(r) })), plane: PLANE(z), dist: r6(h), mode: "one", mods: [] });

// ------------------------------------------------------------------ outlines from above
// Each item: { id, name, V: world vertices (Float32Array), T: triangles }. Its outline is drawn
// into a grid of small squares (res mm), holes inside it filled (a pocket has no islands). The
// lowest point of the item over each square is kept too (its underside, for cradle pockets).
// jumpstart-3d: an item's squares grow with it above 1 m (0.5 mm squares of a house would fill the memory), and there is a limit, told in words
export const MAX_FIT = 20, MAX_ITEM = 2000, MAX_SQUARES = 16e6;
const PAD = 4; // jumpstart-3d: empty squares round each item
export function itemShadows(items, res0) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const info = items.map((it) => {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity, zl = Infinity, zh = -Infinity;
    const V = it.V;
    for (let i = 0; i < V.length; i += 3) { a = Math.min(a, V[i]); c = Math.max(c, V[i]); b = Math.min(b, V[i + 1]); d = Math.max(d, V[i + 1]); zl = Math.min(zl, V[i + 2]); zh = Math.max(zh, V[i + 2]); }
    x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, d);
    return { box: [a, b, c, d], zlo: zl, zhi: zh };
  });
  const big = Math.max(x1 - x0, y1 - y0, 1);
  const base = res0 || Math.max(0.15, Math.min(0.5, big / 900)), pad = PAD;
  // jumpstart-3d: every size is checked before any grid is made
  let squares = 0;
  info.forEach((q, k) => {
    const [a, b, c, d] = q.box, own = Math.max(c - a, d - b), name = items[k].name || "An item";
    if (!Number.isFinite(own + q.zhi - q.zlo)) throw new Error(name + " has no shape to make a pocket for");
    if (own > MAX_ITEM) throw new Error(name + " is too big for a fitted case: " + MAX_ITEM / 1000 + " m across is the most");
    q.res = Math.max(base, own / 2000);
    squares += (Math.ceil((c - a) / q.res) + 2 * pad) * (Math.ceil((d - b) / q.res) + 2 * pad);
  });
  if (squares > MAX_SQUARES) throw new Error("These items are too big or too many for one case. Take some out");
  return items.map((it, k) => {
    const [a, b, c, d] = info[k].box, res = info[k].res;
    const ox = a - pad * res, oy = b - pad * res;
    const W = Math.ceil((c - a) / res) + 2 * pad, H = Math.ceil((d - b) / res) + 2 * pad;
    const mask = new Uint8Array(W * H), low = new Float32Array(W * H).fill(Infinity);
    const V = it.V, Tr = it.T, zl = info[k].zlo;
    const P = (i) => [(V[i * 3] - ox) / res, (V[i * 3 + 1] - oy) / res, V[i * 3 + 2] - zl];
    for (let t = 0; t < Tr.length; t += 3) fillTri(mask, low, W, H, P(Tr[t]), P(Tr[t + 1]), P(Tr[t + 2]));
    fillHoles(mask, W, H);
    return { id: it.id, name: it.name, tpl: it.tpl || null, mask, low, W, H, ox, oy, res, zlo: zl, zhi: info[k].zhi, height: info[k].zhi - zl };
  });
}
// a triangle's squares (those whose middles are inside it), and its height over each (the lowest
// kept); thin slivers get their corners too
function fillTri(mask, low, W, H, A, B, C) {
  const [ax, ay] = A, [bx, by] = B, [cx, cy] = C;
  const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cy)));
  const E = [[A, B], [B, C], [C, A]];
  for (let y = y0; y <= y1; y++) {
    const yc = y + 0.5;
    let lo = Infinity, hi = -Infinity, zlo = 0, zhi = 0;
    for (const [[px, py, pz], [qx, qy, qz]] of E) {
      if ((py <= yc && qy > yc) || (qy <= yc && py > yc)) {
        const t = (yc - py) / (qy - py), x = px + t * (qx - px), z = pz + t * (qz - pz);
        if (x < lo) { lo = x; zlo = z; }
        if (x > hi) { hi = x; zhi = z; }
      }
    }
    if (lo > hi) continue;
    const xa = Math.max(0, Math.round(lo)), xb = Math.min(W - 1, Math.round(hi) - 1);
    for (let x = xa; x <= xb; x++) {
      const i = y * W + x, z = hi - lo > 1e-9 ? zlo + ((x + 0.5 - lo) / (hi - lo)) * (zhi - zlo) : Math.min(zlo, zhi);
      mask[i] = 1; if (z < low[i]) low[i] = z;
    }
  }
  for (const [px, py, pz] of [A, B, C]) { const x = Math.floor(px), y = Math.floor(py); if (x >= 0 && y >= 0 && x < W && y < H) { const i = y * W + x; mask[i] = 1; if (pz < low[i]) low[i] = pz; } }
}
// jumpstart-3d: an item's outline as it is saved with the case, so its pocket is still there on Edit when the item itself can't be read (deleted, in
// another design, not built yet): the edges of its squares in half squares, and for a cradle its underside on at most 64 x 64 cells (the lowest
// point of each, in 0.01 mm, so the item always still fits).
// (An item is at most about 2,010 squares across: see res in itemShadows.)
const MOST_NUMBERS = 40000, MOST_ACROSS = 2100, CELLS = 64;
export function packOutline(sh, withLow) {
  const rings = contours(sh.mask, sh.W, sh.H).map((r) => simplifyRing(r, 0.3)).filter((r) => r.length > 2).map((r) => r.flat().map((v) => Math.round(v * 2)));
  const rec = { name: String(sh.name || "").slice(0, 80), at: [r6(sh.ox), r6(sh.oy)], res: r6(sh.res), size: [sh.W, sh.H], h: r6(sh.height), rings };
  if (withLow && sh.low) {
    const nx = Math.min(CELLS, sh.W), ny = Math.min(CELLS, sh.H), low = Array(nx * ny).fill(-1);
    for (let i = 0; i < sh.mask.length; i++) if (sh.mask[i]) {
      const c = Math.floor(((i / sh.W | 0) * ny) / sh.H) * nx + Math.floor(((i % sh.W) * nx) / sh.W), v = Number.isFinite(sh.low[i]) ? Math.max(0, Math.floor(sh.low[i] * 100)) : 0;
      if (low[c] < 0 || v < low[c]) low[c] = v;
    }
    rec.low = low;
  }
  return rec;
}
// a saved outline from a design file: checked, or null
export function cleanOutline(o) {
  const num = (v, lo, hi) => Number.isFinite(v) && v >= lo && v <= hi, whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi, pair = (v, ok) => Array.isArray(v) && v.length === 2 && v.every(ok);
  if (!o || typeof o !== "object" || !pair(o.at, (v) => num(v, -1e5, 1e5)) || !num(o.res, 0.01, 1) || !pair(o.size, (v) => whole(v, 1, MOST_ACROSS)) || !num(o.h, 0, 1e5)) return null;
  const [W, H] = o.size, cells = Math.min(CELLS, W) * Math.min(CELLS, H);
  if (!Array.isArray(o.rings) || !o.rings.length || o.rings.length > 500 || !o.rings.every((r) => Array.isArray(r) && r.length > 5 && r.length % 2 === 0) || o.rings.reduce((n, r) => n + r.length, 0) > MOST_NUMBERS) return null;
  if (!o.rings.every((r) => r.every((v, i) => whole(v, 0, 2 * (i % 2 ? H : W))))) return null;
  const low = Array.isArray(o.low) && o.low.length === cells && o.low.every((v) => whole(v, -1, 1e7)) ? { low: o.low.slice() } : {};
  return { name: typeof o.name === "string" ? o.name.slice(0, 80) : "", at: o.at.slice(), res: o.res, size: [W, H], h: o.h, rings: o.rings.map((r) => r.slice()), ...low };
}
// a checked saved outline back as what itemShadows gives, moved by [dx, dy]
export function openOutline(id, rec, [dx, dy] = [0, 0]) {
  const [W, H] = rec.size, mask = new Uint8Array(W * H), low = rec.low && new Float32Array(W * H).fill(Infinity), nx = Math.min(CELLS, W), ny = Math.min(CELLS, H);
  for (let y = 0; y < H; y++) {
    const yc = 2 * y + 1, xs = [];
    for (const r of rec.rings) for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > yc) !== (r[j + 1] > yc)) xs.push(r[i] + ((yc - r[i + 1]) / (r[j + 1] - r[i + 1])) * (r[j] - r[i]));
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil((xs[k] - 1) / 2)); x < W && 2 * x + 1 <= xs[k + 1]; x++) {
      mask[y * W + x] = 1;
      if (low) low[y * W + x] = Math.max(0, rec.low[Math.floor((y * ny) / H) * nx + Math.floor((x * nx) / W)]) / 100;
    }
  }
  const at = [rec.at[0] + dx, rec.at[1] + dy];
  return { id, name: rec.name, tpl: null, mask, low, W, H, ox: at[0], oy: at[1], res: rec.res, zlo: 0, zhi: rec.h, height: rec.h, rec: { ...rec, at } };
}
// how much a saved outline holds, in numbers
export const outlineSize = (rec) => rec.rings.reduce((n, r) => n + r.length, 0) + (rec.low ? rec.low.length : 0);
// where an outline starts (its lowest x and y, without the empty squares round it)
export const outlineCorner = (at, res) => [at[0] + PAD * res, at[1] + PAD * res];
function fillHoles(mask, W, H) {
  const out = new Uint8Array(W * H), st = [];
  for (let x = 0; x < W; x++) { st.push(x, (H - 1) * W + x); }
  for (let y = 0; y < H; y++) { st.push(y * W, y * W + W - 1); }
  while (st.length) {
    const i = st.pop();
    if (out[i] || mask[i]) continue;
    out[i] = 1;
    const x = i % W, y = (i / W) | 0;
    if (x > 0) st.push(i - 1); if (x < W - 1) st.push(i + 1); if (y > 0) st.push(i - W); if (y < H - 1) st.push(i + W);
  }
  for (let i = 0; i < W * H; i++) if (!out[i]) mask[i] = 1;
}
// squared distance (in squares) from every square to the nearest ink square (Felzenszwalb)
function edt(mask, W, H) {
  const INF = 1e20, f = new Float64Array(Math.max(W, H)), d = new Float64Array(Math.max(W, H)), v = new Int32Array(Math.max(W, H)), z = new Float64Array(Math.max(W, H) + 1);
  const D = new Float64Array(W * H);
  for (let i = 0; i < W * H; i++) D[i] = mask[i] ? 0 : INF;
  const pass = (n) => {
    let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
    for (let q = 1; q < n; q++) {
      let s;
      while (true) { const p = v[k]; s = ((f[q] + q * q) - (f[p] + p * p)) / (2 * q - 2 * p); if (s <= z[k] && k > 0) k--; else break; }
      if (s <= z[k]) { v[0] = q; z[0] = -INF; z[1] = INF; k = 0; continue; }
      k++; v[k] = q; z[k] = s; z[k + 1] = INF;
    }
    k = 0;
    for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const p = v[k]; d[q] = (q - p) * (q - p) + f[p]; }
  };
  for (let x = 0; x < W; x++) { for (let y = 0; y < H; y++) f[y] = D[y * W + x]; pass(H); for (let y = 0; y < H; y++) D[y * W + x] = d[y]; }
  for (let y = 0; y < H; y++) { for (let x = 0; x < W; x++) f[x] = D[y * W + x]; pass(W); for (let x = 0; x < W; x++) D[y * W + x] = d[x]; }
  return D;
}
// the outline grown by r mm, as a new grid with room round it; with low, the underside too: the
// lowest point within r of each square, so the item still drops in with the gap all round
function grow(sh, r, withLow = false) {
  const pad = Math.ceil(r / sh.res) + 3, W = sh.W + 2 * pad, H = sh.H + 2 * pad, m = new Uint8Array(W * H);
  for (let y = 0; y < sh.H; y++) for (let x = 0; x < sh.W; x++) if (sh.mask[y * sh.W + x]) m[(y + pad) * W + x + pad] = 1;
  if (r > 0) {
    const D = edt(m, W, H), rr = (r / sh.res) ** 2;
    for (let i = 0; i < W * H; i++) if (D[i] <= rr) m[i] = 1;
  }
  const g = { mask: m, W, H, ox: sh.ox - pad * sh.res, oy: sh.oy - pad * sh.res, res: sh.res };
  if (withLow && sh.low) {
    const L = new Float32Array(W * H).fill(Infinity);
    for (let y = 0; y < sh.H; y++) for (let x = 0; x < sh.W; x++) { const i = y * sh.W + x, v = sh.low[i]; if (sh.mask[i]) L[(y + pad) * W + x + pad] = isFinite(v) ? v : 0; }
    // the lowest within r: a running minimum across, then up (a square, near enough for a small r)
    const k = Math.max(1, Math.round(r / sh.res));
    // jumpstart-3d: the same values with a queue, so a wide gap takes no longer than a small one
    const q = new Int32Array(Math.max(W, H)), line = new Float32Array(Math.max(W, H));
    const lowest = (at, step, n) => {
      for (let i = 0; i < n; i++) line[i] = L[at + i * step];
      let head = 0, tail = 0, next = 0;
      for (let i = 0; i < n; i++) {
        for (; next < n && next <= i + k; next++) { while (tail > head && line[q[tail - 1]] >= line[next]) tail--; q[tail++] = next; }
        while (q[head] < i - k) head++;
        L[at + i * step] = line[q[head]];
      }
    };
    for (let y = 0; y < H; y++) lowest(y * W, 1, W);
    for (let x = 0; x < W; x++) lowest(x, W, H);
    for (let i = 0; i < W * H; i++) if (m[i] && !isFinite(L[i])) L[i] = 0;
    g.low = L;
  }
  return g;
}
// a grid's outlines in mm (smoothed so the stair steps of the squares don't show), as regions:
// { outer, holes } (an outline inside another is a hole in it)
function regionsOf(g, minArea = 1) {
  const rings = [];
  for (const r0 of contours(g.mask, g.W, g.H)) {
    const r = simplifyRing(smoothRing(r0, 2), 0.12);
    if (r.length < 3) continue;
    const mm = r.map(([x, y]) => [g.ox + x * g.res, g.oy + y * g.res]);
    const A = ringArea(mm);
    if (Math.abs(A) < minArea) continue;
    rings.push({ r: A < 0 ? mm.reverse() : mm, A: Math.abs(A) });
  }
  return nestRings(rings);
}
// rings (each turned the same way) into regions: biggest first; a ring inside an odd number of
// bigger ones is a hole in the one just round it
export function nestRings(rings) {
  rings.sort((a, b) => b.A - a.A);
  const inside = (p, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const [xi, yi] = r[i], [xj, yj] = r[j]; if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c; } return c; };
  const regs = [], all = [];
  for (const it of rings) {
    const outs = all.filter((o) => inside(it.r[0], o.r));
    const node = { r: it.r, reg: null };
    if (outs.length % 2 === 0) { node.reg = { outer: it.r, holes: [] }; regs.push(node.reg); }
    else { const host = outs[outs.length - 1]; if (host.reg) host.reg.holes.push(it.r.slice().reverse()); }
    all.push(node);
  }
  return regs;
}
const outlines = (g, minArea) => regionsOf(g, minArea).map((x) => x.outer);
// the item's long direction (from its squares), for finger holes at its ends or sides
function longAxis(sh) {
  let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0;
  for (let y = 0; y < sh.H; y += 2) for (let x = 0; x < sh.W; x += 2) if (sh.mask[y * sh.W + x]) { const px = sh.ox + (x + 0.5) * sh.res, py = sh.oy + (y + 0.5) * sh.res; n++; sx += px; sy += py; sxx += px * px; syy += py * py; sxy += px * py; }
  if (!n) return { c: [0, 0], d: [1, 0] };
  const mx = sx / n, my = sy / n, a = sxx / n - mx * mx, b = sxy / n - mx * my, c = syy / n - my * my;
  const th = 0.5 * Math.atan2(2 * b, a - c);
  return { c: [mx, my], d: [Math.cos(th), Math.sin(th)] };
}

// ------------------------------------------------------------------ ready-made items
// Everyday things to make pockets for, without modelling them first. Each is a few plain parts in
// its own frame (the middle at 0, 0, resting on z = 0); the same parts give its outline and, if
// it is put in its pocket, a body. Sizes are typical; type a fit gap for loose or tight.
const RY = (x, y, z) => [0, 0, -1, 0, 0, 1, 0, 0, 1, 0, 0, 0, r6(x), r6(y), r6(z), 1]; // lying along X
const lyingCyl = (d, L, x = -L / 2) => ({ kind: "cylinder", p: { w: d, d, h: L }, m: RY(x, 0, d / 2) });
const lyingPrism = (d, L, sides) => ({ kind: "prism", p: { w: d, d, h: L, sides }, m: RY(-L / 2, 0, d / 2) });
const flat = (kind, w, d, h, extra = {}) => ({ kind, p: { w, d, h, ...extra }, m: T() });
export const FIT_ITEMS = [
  ["aa", "AA battery", [lyingCyl(14.5, 50.5)]],
  ["aaa", "AAA battery", [lyingCyl(10.5, 44.5)]],
  ["9v", "9V battery", [flat("box", 48.5, 26.5, 17.5)]],
  ["coincell", "Coin cell (CR2032)", [flat("cylinder", 20, 20, 3.2)]],
  ["pencil", "Pencil", [lyingPrism(7.5, 175, 6)]],
  ["pen", "Pen", [lyingCyl(11, 145)]],
  ["marker", "Marker", [lyingCyl(18, 135)]],
  ["crayon", "Crayon", [lyingCyl(8.5, 92)]],
  ["glue", "Glue stick", [lyingCyl(28, 98)]],
  ["eraser", "Eraser", [flat("box", 45, 20, 12)]],
  ["ruler", "Ruler (15 cm)", [flat("box", 160, 32, 2.5)]],
  ["cards", "Deck of cards", [flat("box", 64, 89, 17)]],
  ["sleeved", "Sleeved card deck", [flat("box", 68, 93, 32)]],
  ["dice16", "Dice (16 mm)", [flat("box", 16, 16, 16)]],
  ["dice12", "Dice (12 mm)", [flat("box", 12, 12, 12)]],
  ["coin", "Coin (25 mm)", [flat("cylinder", 25, 25, 2)]],
  ["token", "Game token (20 mm)", [flat("cylinder", 20, 20, 4)]],
  ["sd", "SD card", [flat("box", 24, 32, 2.1)]],
  ["microsd", "microSD card", [flat("box", 11, 15, 1)]],
  ["usb", "USB stick", [flat("box", 20, 58, 9)]],
  ["phone", "Phone (medium)", [flat("box", 72, 150, 9, { rv: 8 })]],
  ["calc", "Calculator", [flat("box", 80, 155, 18, { rv: 4 })]],
  ["earbuds", "Earbud case", [flat("box", 50, 60, 25, { rv: 12 })]],
  ["watch", "Watch face", [flat("cylinder", 42, 42, 12)]],
  ["screwdriver", "Screwdriver", [lyingCyl(30, 95, -97.5), lyingCyl(6, 100, -2.5)]],
  ["hexkey", "Hex key set (folding)", [flat("box", 75, 20, 14, { rv: 6 })]],
  ["tape", "Tape measure", [flat("box", 65, 65, 35, { rv: 10 })]],
  ["glasses", "Glasses (folded)", [flat("box", 145, 40, 38, { rv: 15 })]],
];
// a ready-made item's mesh (world = its own frame), from the same parts as its body
export function templateMesh(id) {
  const t = FIT_ITEMS.find((x) => x[0] === id);
  if (!t) return null;
  const V = [], Tr = [];
  for (const part of t[2]) {
    const p = part.p;
    let poly;
    if (part.kind === "cylinder") poly = Array.from({ length: 64 }, (_, i) => [(p.w / 2) * Math.cos((2 * Math.PI * i) / 64), (p.d / 2) * Math.sin((2 * Math.PI * i) / 64)]);
    else if (part.kind === "prism") poly = Array.from({ length: p.sides }, (_, i) => { const a = Math.PI / 2 + (2 * Math.PI * i) / p.sides; return [(p.w / 2) * Math.cos(a), (p.d / 2) * Math.sin(a)]; });
    else {
      const rv = Math.min(p.rv || 0, p.w / 2 - 0.01, p.d / 2 - 0.01), w = p.w / 2, d = p.d / 2;
      if (rv > 0) { poly = []; for (const [cx, cy, a0] of [[w - rv, d - rv, 0], [-w + rv, d - rv, 90], [-w + rv, -d + rv, 180], [w - rv, -d + rv, 270]]) for (let i = 0; i <= 8; i++) { const a = ((a0 + (90 * i) / 8) * Math.PI) / 180; poly.push([cx + rv * Math.cos(a), cy + rv * Math.sin(a)]); } }
      else poly = [[-w, -d], [w, -d], [w, d], [-w, d]];
    }
    const m = part.m, n = poly.length, base = V.length / 3;
    const put = (x, y, z) => V.push(m[0] * x + m[4] * y + m[8] * z + m[12], m[1] * x + m[5] * y + m[9] * z + m[13], m[2] * x + m[6] * y + m[10] * z + m[14]);
    for (const [x, y] of poly) put(x, y, 0);
    for (const [x, y] of poly) put(x, y, p.h);
    put(0, 0, 0); put(0, 0, p.h);
    const c0 = base + 2 * n, c1 = c0 + 1;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n; Tr.push(base + i, base + j, base + n + j, base + i, base + n + j, base + n + i, c0, base + j, base + i, c1, base + n + i, base + n + j); }
  }
  return { V: new Float32Array(V), T: new Uint32Array(Tr) };
}
// a ready-made item as a body's node
export function templateNode(id) {
  const t = FIT_ITEMS.find((x) => x[0] === id);
  if (!t) return null;
  const kids = t[2].map((q) => kid(prim(q.kind, { r: 0, c: 0, ...q.p }), q.m));
  return kids.length === 1 && kids[0].m.every((v, i) => v === T()[i]) ? kids[0].node : group(kids);
}
export const templateName = (id) => (FIT_ITEMS.find((x) => x[0] === id) || [0, id])[1];

export const FIT_DEFAULTS = {
  shape: "rounded", // box: rect, rounded, circle
  style: "block", // block: solid with pockets; light: thin cups round each item, less plastic
  fit: 0.5, // gap all round each item
  depthMode: "share", // share: a share of each item's height; set: one depth for all
  depthPct: 60, depth: 15,
  cradle: false, cradleStep: 1, // pockets that follow the item's underside, in steps this tall
  floor: 2, wall: 6, cupWall: 1.6, radius: 6,
  layout: "keep", // keep: where they are now; row: lined up, neatly spaced
  spacing: 6,
  fingers: "ends", // none, ends, sides
  fingerD: 20,
  auto: true, w: 120, d: 80, h: 30, // the box's size when not fitted to the items
  cols: 1, rows: 1, divider: 1.6, // an empty case (no items): compartments
  lid: "none", // none, lip, magnets, hinge
  lidT: 2, lipH: 4, clear: 0.25,
  magnetD: 6, magnetH: 3,
  pinD: 3, // the hinge's pin
  lidShow: "beside", // beside (laid out to print) or closed (on the case)
  art: "none", artText: "", artFont: "sans", artShape: "star", artRings: null, artSize: 60, artMode: "engrave", artDepth: 0.8,
  tpl: [], // ready-made items: [{ id, n }]
};
export const FIT_PRESETS = [
  ["tools", "Tool tray", { style: "block", fit: 0.6, depthPct: 60, fingers: "sides", fingerD: 22, lid: "none" }],
  ["game", "Game pieces", { style: "light", fit: 0.4, depthPct: 70, fingers: "ends", fingerD: 16, lid: "lip" }],
  ["case", "Carry case", { style: "block", fit: 0.5, depthPct: 55, fingers: "ends", fingerD: 20, lid: "magnets" }],
  ["display", "Display stand", { style: "block", fit: 0.3, depthPct: 35, fingers: "none", lid: "none" }],
];
// whole cases, ready to make (with ready-made items, or just a size and compartments)
export const FIT_TEMPLATES = [
  ["pencilcase", "Pencil case", { tpl: [{ id: "pencil", n: 6 }, { id: "eraser", n: 1 }, { id: "ruler", n: 1 }], style: "block", cradle: true, depthPct: 65, fingers: "ends", fingerD: 12, lid: "hinge", art: "text", artText: "PENCILS", shape: "rounded" }],
  ["battery", "Battery box", { tpl: [{ id: "aa", n: 8 }, { id: "aaa", n: 6 }, { id: "9v", n: 1 }], style: "block", cradle: true, depthPct: 60, fingers: "none", lid: "lip", art: "shape", artShape: "star", shape: "rounded" }],
  ["cards", "Card deck box", { tpl: [{ id: "cards", n: 2 }], style: "block", cradle: false, depthPct: 80, fingers: "sides", fingerD: 22, lid: "magnets", art: "shape", artShape: "heart", shape: "rounded" }],
  ["sdcards", "Memory card holder", { tpl: [{ id: "sd", n: 6 }, { id: "microsd", n: 6 }, { id: "usb", n: 2 }], style: "block", depthPct: 70, fingers: "ends", fingerD: 10, lid: "magnets", art: "text", artText: "CARDS", shape: "rounded" }],
  ["art", "Art supplies", { tpl: [{ id: "marker", n: 4 }, { id: "crayon", n: 8 }, { id: "glue", n: 1 }], style: "light", cradle: true, depthPct: 60, fingers: "ends", fingerD: 18, lid: "hinge", art: "text", artText: "ART", shape: "rounded" }],
  ["tools", "Screwdriver tray", { tpl: [{ id: "screwdriver", n: 3 }, { id: "hexkey", n: 1 }, { id: "tape", n: 1 }], style: "block", cradle: true, depthPct: 55, fingers: "sides", fingerD: 24, lid: "none", shape: "rect" }],
  ["games", "Game pieces box", { tpl: [{ id: "dice16", n: 5 }, { id: "token", n: 12 }, { id: "cards", n: 1 }], style: "light", depthPct: 70, fingers: "ends", fingerD: 16, lid: "lip", art: "shape", artShape: "star", shape: "rounded" }],
  ["dicetray", "Dice tray (no items)", { tpl: [], auto: false, w: 140, d: 100, h: 22, cols: 1, rows: 1, lid: "none", art: "none", shape: "rounded", radius: 10 }],
  ["beads", "Bead organiser (no items)", { tpl: [], auto: false, w: 160, d: 100, h: 20, cols: 5, rows: 3, lid: "hinge", art: "shape", artShape: "heart", shape: "rounded" }],
  ["trinket", "Round trinket box (no items)", { tpl: [], auto: false, w: 90, d: 90, h: 35, cols: 1, rows: 1, lid: "lip", art: "shape", artShape: "star", shape: "circle" }],
];

// ------------------------------------------------------------------ the case
// shadows: from itemShadows (it may be empty: then the case is the size typed, with compartments).
// Returns { parts: [{ key, name, node, dx, dy, z, color }], size, info, places }
// places: where each item's outline sits in the box (box coordinates: the box's middle at 0, 0,
// its bottom at z = 0), so the items can be put into their pockets.
export function fitCase(shadows, o0) {
  const o = { ...FIT_DEFAULTS, ...o0 };
  const fit = Math.max(0, Math.min(MAX_FIT, +o.fit || 0)); // jumpstart-3d: at most MAX_FIT
  // jumpstart-3d: the grids grown by the gap, together
  if (shadows.reduce((n, sh) => { const p = 2 * (Math.ceil(fit / sh.res) + 3); return n + (sh.W + p) * (sh.H + p); }, 0) > 2 * MAX_SQUARES) throw new Error("The fit gap is too big for this many items");
  const cradle = !!o.cradle;
  // each item's pocket outline and where it goes
  const items = shadows.map((sh) => {
    const g = grow(sh, fit, cradle);
    const regs = regionsOf(g);
    if (!regs.length) throw new Error(`${sh.name || "An item"} has no outline from above`);
    const rings = regs.map((r) => r.outer);
    let lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (const r of rings) for (const p of r) { lo = [Math.min(lo[0], p[0]), Math.min(lo[1], p[1])]; hi = [Math.max(hi[0], p[0]), Math.max(hi[1], p[1])]; }
    const depth = o.depthMode === "set" ? Math.max(0.5, +o.depth || 1) : Math.max(0.5, (sh.height * Math.max(5, Math.min(100, +o.depthPct || 60))) / 100);
    return { sh, g, rings, lo, hi, depth, ax: longAxis(sh), shift: [0, 0] };
  });
  // lined up: left to right in rows, the tallest first (ready-made items are always lined up)
  if (items.length && (o.layout === "row" || items.some((it) => it.sh.tpl))) {
    const gap = Math.max(1, +o.spacing || 6);
    const sizes = items.map((it) => [it.hi[0] - it.lo[0], it.hi[1] - it.lo[1]]);
    const total = sizes.reduce((s, z) => s + (z[0] + gap) * (z[1] + gap), 0), rowW = Math.max(Math.sqrt(total) * 1.3, ...sizes.map((z) => z[0]));
    let x = 0, y = 0, rowH = 0;
    const order = items.map((_, i) => i).sort((a, b) => sizes[b][1] - sizes[a][1] || sizes[b][0] - sizes[a][0]);
    for (const i of order) {
      const [w, d] = sizes[i];
      if (x > 0 && x + w > rowW) { x = 0; y -= rowH + gap; rowH = 0; }
      items[i].shift = [x - items[i].lo[0], y - d - items[i].lo[1]];
      x += w + gap; rowH = Math.max(rowH, d);
    }
  }
  const mv = (it, p) => [p[0] + it.shift[0], p[1] + it.shift[1]];
  let lo = [0, 0], hi = [0, 0];
  if (items.length) {
    lo = [Infinity, Infinity]; hi = [-Infinity, -Infinity];
    for (const it of items) { const a = mv(it, it.lo), b = mv(it, it.hi); lo = [Math.min(lo[0], a[0]), Math.min(lo[1], a[1])]; hi = [Math.max(hi[0], b[0]), Math.max(hi[1], b[1])]; }
  }
  const fr = o.fingers === "none" || !items.length ? 0 : Math.max(4, +o.fingerD || 20) / 2;
  const lid = ["lip", "magnets", "hinge"].includes(o.lid) ? o.lid : "none";
  const magnets = lid === "magnets";
  let wall = Math.max(1.2, +o.wall || 6);
  if (magnets) wall = Math.max(wall, (+o.magnetD || 6) + 3);
  const cx = (lo[0] + hi[0]) / 2, cy = (lo[1] + hi[1]) / 2;
  const floor = Math.max(0.6, +o.floor || 2);
  const maxDepth = items.length ? Math.max(...items.map((it) => it.depth)) : 0;
  let W, D, H, fitNote = "";
  if (items.length) {
    W = hi[0] - lo[0] + 2 * wall; D = hi[1] - lo[1] + 2 * wall; H = floor + maxDepth;
    if (!o.auto) {
      const w = Math.max(5, +o.w || 0), d = Math.max(5, +o.d || 0), h = Math.max(1, +o.h || 0);
      if (w < W - 1e-6 || d < D - 1e-6) fitNote = ` The items need a case at least ${W.toFixed(1)} x ${D.toFixed(1)}, so it was made that big.`;
      W = Math.max(W, w); D = Math.max(D, d);
      if (h < H - 1e-6) fitNote += ` The pockets need ${H.toFixed(1)} of height, so it was made that tall.`;
      H = Math.max(H, h);
    }
  } else {
    // no items: the size typed
    W = Math.max(10, +o.w || 120); D = Math.max(10, +o.d || 80); H = Math.max(floor + 2, +o.h || 30);
    W = Math.max(W, 2 * wall + 4); D = Math.max(D, 2 * wall + 4);
  }
  const circle = o.shape === "circle";
  let R = 0;
  if (circle) {
    if (items.length) { for (const it of items) for (const r of it.rings) for (const p0 of r) { const p = mv(it, p0); R = Math.max(R, Math.hypot(p[0] - cx, p[1] - cy)); } R += wall; if (!o.auto) R = Math.max(R, Math.max(+o.w || 0, +o.d || 0) / 2); }
    else R = Math.max(W, D) / 2;
    W = D = 2 * R;
  }
  const rad = circle ? 0 : o.shape === "rounded" ? Math.max(0, Math.min(+o.radius || 0, W / 2 - 0.5, D / 2 - 0.5)) : 0;
  // box coordinates: the middle at 0, 0
  const toBox = (it, p) => [p[0] + it.shift[0] - cx, p[1] + it.shift[1] - cy];
  const kids = [];
  const lipH = lid === "lip" ? Math.max(1, Math.min(+o.lipH || 4, H - floor - 0.5)) : 0;
  const lipT = lid === "lip" ? Math.max(0.8, Math.min(wall * 0.5, 2.4)) : 0;
  const outer = (w, d, h, z = 0, rr = rad) => circle ? kid(prim("cylinder", { w, d: w, h }), T(0, 0, z)) : kid(prim("box", { w, d, h, rv: rr }), T(0, 0, z));
  const inner = (inset, h, z) => kid(circle ? prim("cylinder", { w: W - 2 * inset, d: W - 2 * inset, h }) : prim("box", { w: W - 2 * inset, d: D - 2 * inset, h, rv: Math.max(0, rad - inset) }), T(0, 0, z), true);
  if (items.length && o.style === "light") {
    // a floor, the outside wall and thin cups round each pocket
    const t = Math.max(0.8, Math.min(+o.cupWall || 1.6, wall));
    const cups = items.map((it) => outlines(grow(it.g, t)).map((r) => r.map((p) => toBox(it, p))));
    // quick way: the space between the cups is one shape (the inside, with a hole for each cup),
    // cut from a solid block in one go; it needs the cups apart from each other and the wall
    const bb = (rs) => { let a = [Infinity, Infinity], b = [-Infinity, -Infinity]; for (const r of rs) for (const p of r) { a = [Math.min(a[0], p[0]), Math.min(a[1], p[1])]; b = [Math.max(b[0], p[0]), Math.max(b[1], p[1])]; } return [a, b]; };
    const boxes = cups.map(bb), lim = circle ? W / 2 - t - 0.3 : null;
    const apart = boxes.every(([a, b], i) => boxes.every(([c, d], j) => j <= i || a[0] > d[0] + 0.3 || c[0] > b[0] + 0.3 || a[1] > d[1] + 0.3 || c[1] > b[1] + 0.3))
      && cups.every((rs) => rs.every((r) => r.every((p) => circle ? Math.hypot(p[0], p[1]) < lim : Math.abs(p[0]) < W / 2 - t - 0.3 && Math.abs(p[1]) < D / 2 - t - 0.3)));
    if (apart) {
      kids.push(outer(W, D, H));
      const ins = insideRing(W - 2 * t, D - 2 * t, Math.max(0, rad - t), circle);
      kids.push(kid({ t: "extrude", regions: [{ outer: ringSegs(ins), holes: cups.flat().map((r) => ringSegs(r.slice().reverse())) }], plane: PLANE(floor), dist: r6(H - floor + 1), mode: "one", mods: [] }, T(), true));
    } else {
      kids.push(outer(W, D, floor));
      // (the wall is its own part, so cutting its inside doesn't cut the cups)
      kids.push(kid(group([outer(W, D, H), inner(t, H + 2, floor)])));
      for (const rs of cups) kids.push(kid(extrudeRings(rs, floor / 2, H - floor / 2)));
    }
  } else kids.push(outer(W, D, H));
  // no items: open inside, split into compartments
  let cells = 0;
  if (!items.length) {
    const cols = Math.max(1, Math.min(20, Math.round(+o.cols || 1))), rows = Math.max(1, Math.min(20, Math.round(+o.rows || 1)));
    const dv = Math.max(0.8, +o.divider || 1.6), iw = W - 2 * wall, idp = D - 2 * wall;
    if (cols === 1 && rows === 1) kids.push(inner(wall, H, floor));
    else {
      const cw = (iw - (cols - 1) * dv) / cols, ch = (idp - (rows - 1) * dv) / rows;
      if (cw < 3 || ch < 3) throw new Error("Too many compartments for this size");
      const cr = Math.min(2, cw / 2 - 0.1, ch / 2 - 0.1);
      for (let c = 0; c < cols; c++) for (let r = 0; r < rows; r++) {
        const x = -iw / 2 + cw / 2 + c * (cw + dv), y = -idp / 2 + ch / 2 + r * (ch + dv);
        if (circle && Math.hypot(Math.abs(x) + cw / 2, Math.abs(y) + ch / 2) > W / 2 - wall * 0.5) continue;
        kids.push(kid(prim("box", { w: cw, d: ch, h: H, rv: cr }), T(x, y, floor), true));
      }
    }
    cells = cols * rows;
  }
  // the step round the top for the lid's lip
  if (lipH) {
    if (circle) kids.push(kid(prim("tube", { w: W + 2, d: W + 2, h: lipH + 1, wall: lipT + 1 }), T(0, 0, H - lipH), true));
    else kids.push(kid(group([kid(prim("box", { w: W + 2, d: D + 2, h: lipH + 1 })), kid(prim("box", { w: W - 2 * lipT, d: D - 2 * lipT, h: lipH + 3, rv: Math.max(0, rad - lipT) }), T(0, 0, -1), true)]), T(0, 0, H - lipH), true));
  }
  // the pockets, cut down from the top (in steps that follow the underside, for a cradle), and
  // the finger holes
  let steps = 0;
  // lined up, the pockets can't touch, so they all go in as one compound and cut in one go (much
  // quicker than one cut each); items where they are might overlap, so they're cut one by one
  const lined = items.length > 1 && (o.layout === "row" || items.some((it) => it.sh.tpl));
  const pockets = [];
  // (finger holes are cut before the pockets: after them, it takes several times longer)
  const fingers = [];
  const pocket = (node) => { if (lined) pockets.push(node); else kids.push(kid(node, T(), true)); };
  for (const it of items) {
    const side = cradle && it.g.low ? sideCradle(it, Math.max(0.15, Math.min(0.5, (+o.cradleStep || 1) / 2)), Math.min(fit, 0.5)) : null;
    if (side) {
      // a smooth cradle: the item's cross-section, pushed along it (a run for each part of it
      // with its own shape, like a screwdriver's handle and shaft)
      for (const run of side) {
        const ob = toBox(it, run.o);
        const poly = run.prof.map(([t, u]) => [r6(t), r6(Math.min(H + 1, H - it.depth + u))]);
        const ring = [[poly[0][0], H + 1], ...poly, [poly[poly.length - 1][0], H + 1]];
        pocket({ t: "extrude", regions: [{ outer: ringSegs(ring) }], plane: { o: [r6(ob[0]), r6(ob[1]), 0], x: [r6(-run.d[1]), r6(run.d[0]), 0], n: [r6(run.d[0]), r6(run.d[1]), 0] }, dist: r6(run.len), mode: "one", mods: [] });
      }
      steps += side.length;
    } else if (cradle && it.g.low) {
      const n = Math.max(1, Math.min(20, Math.ceil(it.depth / Math.max(0.2, +o.cradleStep || 1))));
      const step = it.depth / n, g = it.g, L = g.low, lift = Math.min(fit, 0.5);
      let prevAny = 0;
      // each step is a slab from its floor to the next step's floor (the bigger outlines above
      // cover the rest); the slabs only touch, so they go in as one compound and cut in one go
      const slabs = [];
      for (let k = 0; k < n; k++) {
        // the squares where the underside (less the gap) is below the top of this step
        const m = new Uint8Array(g.W * g.H);
        let any = 0;
        for (let i = 0; i < m.length; i++) if (g.mask[i] && L[i] - lift < (k + 1) * step) { m[i] = 1; any++; }
        // nothing new at this step: the cut below already reaches the top
        if (!any || any === prevAny) continue;
        prevAny = any;
        const regs = regionsOf({ ...g, mask: m }, 0.5);
        if (!regs.length) continue;
        slabs.push({ k, regs });
      }
      slabs.forEach((sl, j) => {
        const z0 = H - it.depth + sl.k * step, z1 = j + 1 < slabs.length ? H - it.depth + slabs[j + 1].k * step : H + 1;
        sl.node = extrudeRegions(sl.regs.map((r) => ({ outer: r.outer.map((p) => toBox(it, p)), holes: r.holes.map((h) => h.map((p) => toBox(it, p))) })), z0, z1 - z0);
      });
      steps += slabs.length;
      if (lined || slabs.length === 1) slabs.forEach((sl) => pocket(sl.node));
      else if (slabs.length) kids.push(kid({ t: "group", op: "compound", children: slabs.map((sl) => kid(sl.node)), mods: [] }, T(), true));
    } else {
      const rings = it.rings.map((r) => r.map((p) => toBox(it, p)));
      pocket(extrudeRings(rings, H - it.depth, it.depth + 1));
    }
    if (fr) {
      const rings = it.rings.map((r) => r.map((p) => toBox(it, p)));
      const c = toBox(it, it.ax.c), d = o.fingers === "sides" ? [-it.ax.d[1], it.ax.d[0]] : it.ax.d;
      let smin = Infinity, smax = -Infinity;
      for (const r of rings) for (const p of r) { const s = (p[0] - c[0]) * d[0] + (p[1] - c[1]) * d[1]; smin = Math.min(smin, s); smax = Math.max(smax, s); }
      for (const s of [smin, smax]) {
        // a finger hole half over the pocket's edge, kept inside the box's wall
        let p = [c[0] + d[0] * (s + Math.sign(s) * fr * 0.15), c[1] + d[1] * (s + Math.sign(s) * fr * 0.15)];
        const keep = Math.max(1.2, wall * 0.4) + fr;
        if (circle) { const Lc = Math.hypot(p[0], p[1]), lim = W / 2 - keep; if (Lc > lim && Lc > 1e-9) p = [(p[0] * lim) / Lc, (p[1] * lim) / Lc]; }
        else p = [Math.max(-W / 2 + keep, Math.min(W / 2 - keep, p[0])), Math.max(-D / 2 + keep, Math.min(D / 2 - keep, p[1]))];
        fingers.push({ p, node: kid(prim("cylinder", { w: 2 * fr, d: 2 * fr, h: it.depth + 1 }), T(p[0], p[1], H - it.depth)) });
      }
    }
  }
  // finger holes in as few cuts as can be: each cut a set of holes that don't touch each other
  const sets = [];
  for (const f of fingers) {
    const set = sets.find((S) => S.every((g) => Math.hypot(g.p[0] - f.p[0], g.p[1] - f.p[1]) > 2 * fr + 0.3));
    if (set) set.push(f); else sets.push([f]);
  }
  for (const S of sets) kids.push(S.length === 1 ? { ...S[0].node, hole: true } : kid({ t: "group", op: "compound", children: S.map((f) => f.node), mods: [] }, T(), true));
  if (pockets.length) kids.push(kid({ t: "group", op: "compound", children: pockets.map((n) => kid(n)), mods: [] }, T(), true));

  // magnets in the top corners (and the lid's matching ones)
  const magPts = [];
  if (magnets) {
    const md = +o.magnetD || 6, mh = +o.magnetH || 3, inset = wall / 2;
    const pts = circle ? [0, 1, 2, 3].map((k) => [Math.cos(Math.PI / 4 + (k * Math.PI) / 2) * (W / 2 - inset), Math.sin(Math.PI / 4 + (k * Math.PI) / 2) * (W / 2 - inset)]) : [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) => [sx * (W / 2 - Math.max(inset, rad * 0.3 + inset * 0.7)), sy * (D / 2 - Math.max(inset, rad * 0.3 + inset * 0.7))]);
    for (const p of pts) { kids.push(kid(prim("cylinder", { w: md + 0.2, d: md + 0.2, h: mh + 0.2 + 1 }), T(p[0], p[1], H - mh - 0.2), true)); magPts.push(p); }
  }
  // the hinge: knuckles along the back, round one pin; the case has the outer ones, the lid the others
  const pinD = Math.max(1.5, +o.pinD || 3), kr = Math.max(2.5, pinD / 2 + 1.6);
  const hingeL = circle ? W * 0.5 : Math.max(20, W - 2 * Math.max(rad, 4) - 4), hingeY = D / 2 + kr + 0.3;
  const knuckles = (forLid, z0) => {
    const out = [], n = hingeL > 60 ? 5 : 3, g = 0.4, seg = (hingeL - (n - 1) * g) / n;
    // where the case's back is under the hinge (a round case curves away at the ends)
    const yb = circle ? Math.sqrt(Math.max(0, (W / 2) ** 2 - (hingeL / 2) ** 2)) - 1.5 : D / 2 - 1.5;
    for (let i = 0; i < n; i++) {
      if ((i % 2 === 1) !== forLid) continue;
      const x0 = -hingeL / 2 + i * (seg + g);
      out.push(kid(prim("cylinder", { w: 2 * kr, d: 2 * kr, h: seg }), RY(x0, hingeY, z0)));
      out.push(kid(prim("box", { w: seg, d: hingeY - yb, h: kr }), T(x0 + seg / 2, (yb + hingeY) / 2, forLid ? z0 : z0 - kr)));
    }
    // the pin's hole through them all
    out.push(kid(prim("cylinder", { w: pinD + 0.5, d: pinD + 0.5, h: hingeL + 2 }), RY(-hingeL / 2 - 1, hingeY, z0), true));
    return out;
  };
  // (a group fuses all its solids, then cuts all its holes)
  const box = group(lid === "hinge" ? [...kids, ...knuckles(false, H)] : kids);
  const parts = [{ key: "main", name: "Case", node: box, dx: 0, dy: 0, z: 0, color: "#4d7cc7", kind: "case" }];
  // the lid: room inside for any item that stands up out of its pocket
  const stickUp = items.length ? Math.max(0, ...items.map((it) => it.sh.height - it.depth)) : 0;
  let lidInfo = "";
  if (lid !== "none") {
    const cl = Math.max(0, +o.clear || 0.25);
    // thick enough for its magnets, or for the hinge's knuckles when it prints upside down
    const lt = Math.max(0.8, +o.lidT || 2, magnets ? (+o.magnetH || 3) + 1 : 0, lid === "hinge" ? kr + 0.2 : 0);
    const lk = [];
    let top, closedZ;
    if (lid === "lip") {
      // a cap: its skirt goes over the plateau and rests on the step
      const cav = lipH + (stickUp > 0 ? stickUp + 0.5 : 0.3);
      lk.push(outer(W, D, cav + lt));
      if (circle) lk.push(kid(prim("cylinder", { w: W - 2 * lipT + 2 * cl, d: W - 2 * lipT + 2 * cl, h: cav + 1 }), T(0, 0, -1), true));
      else lk.push(kid(prim("box", { w: W - 2 * lipT + 2 * cl, d: D - 2 * lipT + 2 * cl, h: cav + 1, rv: Math.max(0, rad - lipT + cl) }), T(0, 0, -1), true));
      top = cav + lt; closedZ = H - lipH;
      lidInfo = ` The lid's rim slides over a ${lipH.toFixed(1)} step round the top (${cl} gap).`;
    } else {
      // flat, on the top: a recess underneath for items that stand up
      const cav = stickUp > 0 ? stickUp + 0.5 : 0;
      lk.push(outer(W, D, lt + cav));
      if (cav > 0) lk.push(inner(wall, cav + 1, -1));
      top = lt + cav; closedZ = H;
      if (magnets) {
        const md = +o.magnetD || 6, mh = +o.magnetH || 3;
        for (const p of magPts) lk.push(kid(prim("cylinder", { w: md + 0.2, d: md + 0.2, h: mh + 0.2 + 1 }), T(p[0], p[1], -1), true));
        lidInfo = ` ${magPts.length} magnet holes (${md} x ${mh}) in the top corners and the lid's: put the magnets in the right way round so they pull together.`;
      } else {
        lk.push(...knuckles(true, 0));
        lidInfo = ` The lid swings on a hinge at the back: push the ${pinD} pin (printed beside it, or a piece of ${pinD <= 2 ? "1.75 mm filament" : "rod or a nail"}) through the knuckles.`;
      }
    }
    // artwork on the lid's top: engraved into it or raised on it
    const art = lidArt(o, W, D, circle);
    if (art) {
      const dep = Math.max(0.2, +o.artDepth || 0.8);
      if (o.artMode === "raise") lk.push(kid(art(dep), T(0, 0, top)));
      else lk.push(kid(art(dep + 1), T(0, 0, top - dep), true));
    }
    // lid's solids first, then its holes (a group cuts every hole from all its solids)
    const ln = group([...lk.filter((k) => !k.hole), ...lk.filter((k) => k.hole)]);
    const closed = o.lidShow === "closed";
    // laid out to print, it is turned over (its flat top on the plate) beside the case
    // jumpstart-3d: the body is turned over (turned), not the shape inside it, so a fillet or a name you put on the lid fits it both ways round
    if (closed) parts.push({ key: "lid", name: "Lid", node: ln, dx: 0, dy: 0, z: closedZ, color: "#e0a43a", kind: "lid" });
    else parts.push({ key: "lid", name: "Lid", node: ln, turned: true, dx: W + 12, dy: 0, z: top + (o.artMode === "raise" && art ? Math.max(0.2, +o.artDepth || 0.8) : 0), color: "#e0a43a", kind: "lid" });
    if (lid === "hinge") parts.push({ key: "pin", name: "Hinge pin", node: prim("cylinder", { w: pinD, d: pinD, h: hingeL - 0.5 }), dx: closed ? W / 2 + 10 : W + 12 + W / 2 + 10, dy: 0, z: 0, color: "#888888", kind: "pin" });
  }
  const places = items.map((it) => ({ id: it.sh.id, tpl: it.sh.tpl, shift: [it.shift[0] - cx, it.shift[1] - cy], floorZ: H - it.depth, zlo: it.sh.zlo }));
  const n = items.length;
  const info = (n ? `${n} pocket${n > 1 ? "s" : ""}${cradle ? " shaped to each item's underside" : ""}, ${fit} gap all round.` : `An empty case${cells > 1 ? ` with ${cells} compartments` : ""}.`) + ` Case ${W.toFixed(1)} x ${D.toFixed(1)} x ${H.toFixed(1)}.` + (stickUp > 0.01 && lid === "none" ? ` Items stand up to ${stickUp.toFixed(1)} out of their pockets.` : "") + lidInfo + fitNote;
  return { parts, size: [W, D, H], info, places, steps };
}
// A cradle that is the same all along an item (or along a few parts of it), like a battery, pen
// or screwdriver lying down: its cross-section (the underside across the item) pushed along it.
// Returns runs { o: start point (item coords), d: along, len, prof: [[t, height above the lowest
// point]] } or null when the underside changes along the item (then it's cut in steps).
function sideCradle(it, tol, lift) {
  const g = it.g, L = g.low, res = g.res, d = it.ax.d, c = it.ax.c, q = [-d[1], d[0]];
  // the grown outline's extent along and across
  let s0 = Infinity, s1 = -Infinity, t0 = Infinity, t1 = -Infinity;
  for (let y = 0; y < g.H; y++) for (let x = 0; x < g.W; x++) if (g.mask[y * g.W + x]) {
    const px = g.ox + (x + 0.5) * res - c[0], py = g.oy + (y + 0.5) * res - c[1], s = px * d[0] + py * d[1], t = px * q[0] + py * q[1];
    s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t);
  }
  const ns = Math.round((s1 - s0) / res) + 1, nt = Math.round((t1 - t0) / res) + 1;
  if (ns < 3 || nt < 3 || ns * nt > 4e6) return null;
  const at = (si, ti) => {
    const s = s0 + si * res, t = t0 + ti * res, wx = c[0] + d[0] * s + q[0] * t, wy = c[1] + d[1] * s + q[1] * t;
    const x = Math.floor((wx - g.ox) / res), y = Math.floor((wy - g.oy) / res);
    if (x < 0 || y < 0 || x >= g.W || y >= g.H || !g.mask[y * g.W + x]) return Infinity;
    return L[y * g.W + x];
  };
  const cols = [];
  for (let si = 0; si < ns; si++) { const col = new Float32Array(nt); for (let ti = 0; ti < nt; ti++) col[ti] = at(si, ti); cols.push(col); }
  // runs of columns that are alike (the same shape across, within tol; the same width, within 2)
  const alike = (a, b) => {
    let miss = 0;
    for (let ti = 0; ti < nt; ti++) {
      const fa = isFinite(a[ti]), fb = isFinite(b[ti]);
      if (fa !== fb) { if (++miss > 2) return false; continue; }
      if (fa && Math.abs(a[ti] - b[ti]) > tol) return false;
    }
    return true;
  };
  const runs = [];
  let start = 0;
  for (let si = 1; si <= ns; si++) if (si === ns || !alike(cols[start], cols[si])) { runs.push([start, si - 1]); start = si; }
  // short runs are the rounded corners of the fit gap at the ends, or where one part meets the
  // next (a handle and its shaft): they join the longer run beside them (cut a little deeper
  // there). Many of them mean a slope or a rounded end: not this kind of shape.
  const short = ([a, b]) => b - a + 1 < Math.max(3, 2 / res);
  let shortLen = 0;
  for (const r of runs) if (short(r)) shortLen += r[1] - r[0] + 1;
  if (shortLen > 0.15 * ns) return null;
  for (let i = 0; runs.length > 1 && i < runs.length; ) {
    if (!short(runs[i])) { i++; continue; }
    const left = i > 0 ? runs[i - 1] : null, right = i + 1 < runs.length ? runs[i + 1] : null;
    const into = !left ? right : !right ? left : (left[1] - left[0] >= right[1] - right[0] ? left : right);
    into[0] = Math.min(into[0], runs[i][0]); into[1] = Math.max(into[1], runs[i][1]);
    runs.splice(i, 1);
    i = 0;
  }
  if (runs.length > 6) return null;
  const out = [];
  for (const [a, b] of runs) {
    // the lowest across the run, at each place across
    const prof = [];
    for (let ti = 0; ti < nt; ti++) {
      let mn = Infinity;
      for (let si = a; si <= b; si++) mn = Math.min(mn, cols[si][ti]);
      if (isFinite(mn)) prof.push([t0 + ti * res, Math.max(0, mn - lift)]);
    }
    if (prof.length < 2) continue;
    // the ends of the cross-section go straight up to the top
    const P = simplifyLine(prof, 0.04);
    P.unshift([P[0][0] - res / 2, P[0][1]]); P.push([P[P.length - 1][0] + res / 2, P[P.length - 1][1]]);
    const sa = s0 + a * res - res / 2, sb = s0 + b * res + res / 2;
    out.push({ o: [c[0] + d[0] * sa, c[1] + d[1] * sa], d, len: sb - sa, prof: P.map(([t, u]) => [t, u]) });
  }
  return out.length ? out : null;
}
// the inside outline of a case: a rounded rectangle, or a circle, as points
function insideRing(w, d, r, circle) {
  if (circle) return Array.from({ length: 96 }, (_, i) => [(w / 2) * Math.cos((2 * Math.PI * i) / 96), (w / 2) * Math.sin((2 * Math.PI * i) / 96)]);
  r = Math.min(r, w / 2 - 0.01, d / 2 - 0.01);
  if (r <= 0.01) return [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  const P = [];
  for (const [cx, cy, a0] of [[w / 2 - r, -d / 2 + r, -90], [w / 2 - r, d / 2 - r, 0], [-w / 2 + r, d / 2 - r, 90], [-w / 2 + r, -d / 2 + r, 180]]) for (let i = 0; i <= 8; i++) { const a = ((a0 + (90 * i) / 8) * Math.PI) / 180; P.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
  return P;
}
// Douglas-Peucker on an open line
function simplifyLine(P, tol) {
  if (P.length < 3) return P.slice();
  const keep = new Uint8Array(P.length); keep[0] = keep[P.length - 1] = 1;
  const st = [[0, P.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(), [ax, ay] = P[a], [bx, by] = P[b], dx = bx - ax, dy = by - ay, Ln = Math.hypot(dx, dy) || 1e-12;
    let bi = -1, bd = tol;
    for (let i = a + 1; i < b; i++) { const dd = Math.abs((P[i][0] - ax) * dy - (P[i][1] - ay) * dx) / Ln; if (dd > bd) { bd = dd; bi = i; } }
    if (bi > 0) { keep[bi] = 1; st.push([a, bi], [bi, b]); }
  }
  return P.filter((_, i) => keep[i]);
}
const extrudeRegions = (regs, z, h) => ({ t: "extrude", regions: regs.map((r) => ({ outer: ringSegs(r.outer), holes: (r.holes || []).map(ringSegs) })), plane: PLANE(z), dist: r6(h), mode: "one", mods: [] });

// the lid's artwork, centred, as a part of a given height (or null)
export const ART_SHAPES = [["star", "Star"], ["heart", "Heart"], ["circle", "Circle"], ["hexagon", "Hexagon"]];
function lidArt(o, W, D, circle) {
  const span = (circle ? W * 0.7 : Math.min(W, D)) * Math.max(10, Math.min(95, +o.artSize || 60)) / 100;
  if (o.art === "text" && String(o.artText || "").trim()) {
    const s = String(o.artText).trim().slice(0, 40);
    // fits across (about 0.62 of the size per letter) and not taller than half the span
    const across = (circle ? W * 0.7 : W * 0.85) * Math.max(10, Math.min(95, +o.artSize || 60)) / 100;
    const size = Math.max(3, Math.min(span * 0.5, across / (0.62 * s.length)));
    return (h) => prim("text", { text: s, size, h, font: o.artFont || "sans" });
  }
  if (o.art === "shape") {
    const k = o.artShape || "star";
    if (k === "circle") return (h) => prim("cylinder", { w: span, d: span, h });
    if (k === "hexagon") return (h) => prim("prism", { w: span, d: span, h, sides: 6 });
    if (k === "heart") return (h) => prim("heart", { w: span, d: span * 0.9, h });
    return (h) => prim("star", { w: span, d: span, h, points: 5, inner: 0.45 });
  }
  if (o.art === "picture" && Array.isArray(o.artRings) && o.artRings.length) {
    // the traced picture's outlines (a unit box), scaled to the span
    const rings = o.artRings.map((r) => r.map(([x, y]) => [x * span, y * span])).map((r) => { const A = ringArea(r); return { r: A < 0 ? r.slice().reverse() : r, A: Math.abs(A) }; });
    const regs = nestRings(rings);
    return (h) => extrudeRegions(regs, 0, h);
  }
  return null;
}
// a traced picture (trace.js rings, in pixels with y down) as outlines in a unit box, for the lid
export function artFromTrace(rings, W, H) {
  const k = 1 / Math.max(W, H);
  return rings.slice(0, 200).map((r) => r.map(([x, y]) => [r6((x - W / 2) * k), r6((H / 2 - y) * k)]));
}
