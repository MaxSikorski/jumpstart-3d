// Gameboard Maker: board games to print. A board is a base with tiles on top (each colour its own
// part, so a 3MF keeps the colours), words on tiles, raised levels (hills, stairs, upper rooms),
// peg holes, walls and a frame, and it can be cut into panels that fold up for storage (held flat
// by magnets and pins). Playing pieces and gear come with it: pawns, a chess set, checkers, discs,
// pegs and peg cars, dice and a dice tray, a spinner, card holders and card trays, houses, coins,
// ships, chain-reaction pieces and flip frames.
//
// Templates are original layouts in the style of well-known kinds of board game (four in a row,
// a property loop, a life path, chess and checkers, a ship hunt grid, a race home, a face-flip
// board, a haunted-house escape, a chain-reaction trap and a hex island), or a blank grid. No
// game's name, artwork or wording is used.
//
// Everything is ordinary engine parts (boxes, cylinders, revolved and extruded outlines, text), so
// every part is an editable body after OK.

const r6 = (x) => Math.round(x * 1e6) / 1e6;
const D2R = Math.PI / 180;

// ------------------------------------------------------------------ small helpers
const T = (x = 0, y = 0, z = 0) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const Rz = (deg) => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return [c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; };
const Rx = (deg) => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return [1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1]; };
const Ry = (deg) => { const c = Math.cos(deg * D2R), s = Math.sin(deg * D2R); return [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1]; };
export function mul(...ms) {
  let a = ms[0];
  for (let k = 1; k < ms.length; k++) {
    const b = ms[k], o = new Array(16);
    for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
    a = o;
  }
  return a;
}
const clean = (m) => m.map((v) => (Math.abs(v) < 1e-12 ? 0 : r6(v)));
const prim = (kind, p) => ({ t: "prim", kind, p: Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "number" ? r6(v) : v])), mods: [] });
const kid = (node, m = T(), hole = false) => ({ node, m: clean(m), hole });
const group = (children, op) => ({ t: "group", ...(op ? { op } : {}), children, mods: [] });
const cyl = (d, h) => prim("cylinder", { w: d, d, h });
const box = (w, d, h, rv = 0) => prim("box", { w, d, h, ...(rv ? { rv } : {}) });
// a closed outline (x, y) extruded up from z0 by h
function slab(poly, z0, h) {
  const P = poly.map(([x, y]) => [r6(x), r6(y)]);
  const outer = P.map((a, i) => ({ t: "line", a, b: P[(i + 1) % P.length] })).filter((s) => Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) > 1e-4);
  return { t: "extrude", regions: [{ outer, holes: [] }], plane: { o: [0, 0, r6(z0)], x: [1, 0, 0], n: [0, 0, 1] }, dist: r6(Math.max(0.05, h)), mode: "one", mods: [] };
}
// a closed outline (r, z) spun round the z axis
function spun(pts) {
  const P = pts.map(([r, z]) => [r6(Math.max(0, r)), r6(z)]);
  const outer = P.map((a, i) => ({ t: "line", a, b: P[(i + 1) % P.length] })).filter((s) => Math.hypot(s.a[0] - s.b[0], s.a[1] - s.b[1]) > 1e-4);
  return { t: "revolve", regions: [{ outer, holes: [] }], plane: { o: [0, 0, 0], x: [1, 0, 0], n: [0, -1, 0] }, axisWorld: { o: [0, 0, 0], d: [0, 0, 1] }, angle: 360, mods: [] };
}
// a side outline (x, z) extruded w along y (centred)
function side(pts, w) {
  const P = pts.map(([x, z]) => [r6(x), r6(z)]);
  const outer = P.map((a, i) => ({ t: "line", a, b: P[(i + 1) % P.length] }));
  return { t: "extrude", regions: [{ outer, holes: [] }], plane: { o: [0, r6(w / 2), 0], x: [1, 0, 0], n: [0, -1, 0] }, dist: r6(w), mode: "one", mods: [] };
}
const text = (s, size, h, font = "sans") => prim("text", { text: String(s).slice(0, 24), size, h, font });
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const circlePoly = (cx, cy, r, n = 28) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos((i / n) * 2 * Math.PI), cy + r * Math.sin((i / n) * 2 * Math.PI)]);
// a polygon moved in by d (convex outlines: each side moved in, corners re-met)
function inset(poly, d) {
  const n = poly.length;
  let area = 0; for (let i = 0; i < n; i++) { const a = poly[i], b = poly[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
  const s = area > 0 ? 1 : -1, lines = [];
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    const nx = (-dy / l) * s, ny = (dx / l) * s;
    lines.push([[a[0] + nx * d, a[1] + ny * d], [dx, dy]]);
  }
  const out = [];
  for (let i = 0; i < n; i++) {
    const [p1, d1] = lines[(i + n - 1) % n], [p2, d2] = lines[i];
    const den = d1[0] * d2[1] - d1[1] * d2[0];
    if (Math.abs(den) < 1e-9) { out.push(p2); continue; }
    const t = ((p2[0] - p1[0]) * d2[1] - (p2[1] - p1[1]) * d2[0]) / den;
    out.push([p1[0] + d1[0] * t, p1[1] + d1[1] * t]);
  }
  return out;
}
const centroid = (poly) => { let x = 0, y = 0; for (const p of poly) { x += p[0]; y += p[1]; } return [x / poly.length, y / poly.length]; };
export function insidePoly(poly, x, y) {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}

// ------------------------------------------------------------------ colours
export const PALETTE = [
  ["cream", "#f3ead2"], ["white", "#ffffff"], ["black", "#262a30"], ["red", "#d64541"], ["orange", "#f08a24"], ["yellow", "#f4c430"],
  ["green", "#3c9d5d"], ["teal", "#2aa198"], ["blue", "#2f6fd1"], ["navy", "#24366b"], ["purple", "#8a4fc8"], ["pink", "#e86aa6"],
  ["brown", "#8a5a3b"], ["grey", "#9aa3ad"], ["sky", "#8cc8f0"], ["lime", "#9bd14b"],
];
const HEX = Object.fromEntries(PALETTE);

// ------------------------------------------------------------------ layouts
// Each tile: { poly (its outline, before the gap), color, text, level, peg, kind }
function gridTiles(cols, rows, cell, x0, y0, colorAt, extra = {}) {
  const t = [];
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) t.push({ poly: rect(x0 + i * cell, y0 + j * cell, x0 + (i + 1) * cell, y0 + (j + 1) * cell), color: colorAt(i, j), text: "", level: 0, peg: !!extra.peg, kind: "cell", ij: [i, j] });
  return t;
}
// a square loop of n tiles a side (corners bigger), clockwise from the bottom right corner
function loopTiles(n, cell, corner, opts = {}) {
  const L = 2 * corner + (n - 2) * cell, h = L / 2, t = [];
  const sides = [
    // bottom (right to left), left (bottom to top), top (left to right), right (top to bottom)
    (k) => rect(h - corner - (k + 1) * cell, -h, h - corner - k * cell, -h + corner),
    (k) => rect(-h, -h + corner + k * cell, -h + corner, -h + corner + (k + 1) * cell),
    (k) => rect(-h + corner + k * cell, h - corner, -h + corner + (k + 1) * cell, h),
    (k) => rect(h - corner, h - corner - (k + 1) * cell, h, h - corner - k * cell),
  ];
  const corners = [rect(h - corner, -h, h, -h + corner), rect(-h, -h, -h + corner, -h + corner), rect(-h, h - corner, -h + corner, h), rect(h - corner, h - corner, h, h)];
  for (let s = 0; s < 4; s++) {
    t.push({ poly: corners[s], color: opts.cornerColor || "cream", text: "", level: 0, kind: "corner", side: s, rot: [0, -90, 180, 90][s] });
    for (let k = 0; k < n - 2; k++) t.push({ poly: sides[s](k), color: opts.color || "cream", text: "", level: 0, kind: "side", side: s, rot: [0, -90, 180, 90][s], k });
  }
  return { tiles: t, L };
}
// tiles along a centre line (a list of points): each tile `len` long and `w` wide
function pathTiles(line, w, len, colors, levelAt) {
  // the line's length so far at each point
  const acc = [0];
  for (let i = 1; i < line.length; i++) acc.push(acc[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
  const total = acc[acc.length - 1];
  const at = (s) => {
    let i = 1; while (i < acc.length - 1 && acc[i] < s) i++;
    const a = line[i - 1], b = line[i], u = (s - acc[i - 1]) / Math.max(1e-9, acc[i] - acc[i - 1]);
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return { p: [a[0] + dx * u, a[1] + dy * u], n: [-dy / l, dx / l] };
  };
  const n = Math.max(1, Math.floor(total / len)), step = total / n, out = [];
  for (let k = 0; k < n; k++) {
    const L = [], R = [];
    for (let q = 0; q <= 4; q++) { const s = k * step + (q / 4) * step; const { p, n: nn } = at(Math.min(total - 1e-6, s)); L.push([p[0] + (nn[0] * w) / 2, p[1] + (nn[1] * w) / 2]); R.push([p[0] - (nn[0] * w) / 2, p[1] - (nn[1] * w) / 2]); }
    const mid = at(k * step + step / 2);
    out.push({ poly: [...R, ...L.reverse()], color: colors[k % colors.length], text: "", level: levelAt ? levelAt(k, n) : 0, kind: "path", k, rot: Math.atan2(mid.n[1], mid.n[0]) / D2R - 90 });
  }
  return out;
}
// a back-and-forth path filling a box, with round turns
function serpentine(x0, y0, x1, y1, rows) {
  const pts = [], gap = (y1 - y0) / rows;
  for (let r = 0; r < rows; r++) {
    const y = y0 + gap * (r + 0.5), ltr = r % 2 === 0;
    const xa = ltr ? x0 + gap / 2 : x1 - gap / 2, xb = ltr ? x1 - gap / 2 : x0 + gap / 2;
    pts.push([xa, y], [xb, y]);
    if (r < rows - 1) {
      // a half circle up to the next row
      const cx = xb, cy = y + gap / 2, R = gap / 2, sgn = ltr ? 1 : -1;
      for (let i = 1; i < 12; i++) { const a = -Math.PI / 2 + (i / 12) * Math.PI; pts.push([cx + sgn * R * Math.cos(a), cy + R * Math.sin(a)]); }
    }
  }
  return pts;
}
function hexTiles(rings, size, colors) {
  const out = [], w = Math.sqrt(3) * size;
  for (let q = -rings; q <= rings; q++) for (let r = -rings; r <= rings; r++) {
    const s = -q - r; if (Math.abs(s) > rings) continue;
    const cx = w * (q + r / 2), cy = 1.5 * size * r;
    const poly = Array.from({ length: 6 }, (_, i) => [cx + size * Math.cos((i * 60 + 30) * D2R), cy + size * Math.sin((i * 60 + 30) * D2R)]);
    out.push({ poly, color: colors[(Math.abs(q * 7 + r * 3)) % colors.length], text: "", level: 0, kind: "hex", ring: Math.max(Math.abs(q), Math.abs(r), Math.abs(s)) });
  }
  return out;
}

// ------------------------------------------------------------------ templates
export const BOARD_TEMPLATES = [
  ["grid", "Blank grid"],
  ["chess", "Chess & checkers"],
  ["property", "Property loop"],
  ["life", "Life path (hills & a spinner)"],
  ["race", "Race home"],
  ["ships", "Ship hunt (fold-up grids)"],
  ["four", "Four in a row (stand-up frame)"],
  ["faces", "Face flip (guessing board)"],
  ["haunted", "Haunted house escape (two levels)"],
  ["trap", "Chain-reaction trap"],
  ["hex", "Hex island"],
];
export const ASSETS = [
  ["pawn", "Pawns"], ["chess", "Chess set"], ["checker", "Checkers"], ["disc", "Discs (four in a row)"], ["peg", "Pegs"], ["car", "Peg cars"],
  ["die", "Dice"], ["dicetray", "Dice tray"], ["spinner", "Spinner"], ["cardholder", "Card holder"], ["cardtray", "Card tray"], ["house", "Houses"],
  ["hotel", "Big buildings"], ["coin", "Coins"], ["ship", "Ships"], ["ramp", "Ramp"], ["stairs", "Stairs"], ["cage", "Drop cage"], ["ball", "Marbles"], ["flip", "Flip frames"],
];
export const BOARD_DEFAULTS = {
  template: "property", size: 400, size2: 400, thick: 6, corner: 6, frame: true, frameH: 3, frameW: 6, tileH: 1, gap: 1, levelH: 6,
  labels: true, textMode: "raise", font: "sans", title: "", fold: "none", magnets: true, magnetD: 6, magnetH: 2, offset: 0.15,
  cols: 8, rows: 8, pegHoles: false, pegD: 3.6, players: 4,
  colors: {}, texts: {}, levels: {}, pegs: {},
  assets: {}, show: "built",
};
// what each template starts with (settings and pieces)
const PRESETS = {
  grid: { size: 300, size2: 300, cols: 8, rows: 8, assets: { pawn: 4, die: 1 } },
  chess: { size: 340, size2: 340, assets: { chess: 1, checker: 24 } },
  property: { thick: 8, size: 480, size2: 480, fold: "two", players: 6, assets: { pawn: 6, die: 2, house: 32, hotel: 12, cardtray: 2, coin: 20 } },
  life: { thick: 8, size: 520, size2: 380, fold: "two", assets: { car: 6, peg: 24, spinner: 1, house: 8 } },
  race: { thick: 8, size: 420, size2: 420, fold: "two", players: 4, assets: { pawn: 16, cardholder: 1 } },
  ships: { thick: 8, size: 300, size2: 560, fold: "two", pegHoles: true, assets: { ship: 10, peg: 60 } },
  four: { assets: { disc: 42 } },
  faces: { assets: { flip: 24 } },
  haunted: { thick: 8, size: 420, size2: 420, fold: "two", assets: { pawn: 4, die: 1, stairs: 1 } },
  trap: { size: 480, size2: 360, assets: { ramp: 1, stairs: 1, cage: 1, ball: 3, pawn: 4, spinner: 1 } },
  hex: { size: 400, size2: 400, assets: { pawn: 4, die: 2, house: 12 } },
};
export function applyTemplate(o, tpl) {
  const p = PRESETS[tpl] || {};
  return { ...o, ...p, template: tpl, colors: {}, texts: {}, levels: {}, pegs: {}, assets: { ...(p.assets || {}) }, fold: p.fold || "none", pegHoles: !!p.pegHoles };
}
const PLAYER = ["red", "blue", "green", "yellow", "purple", "orange"];

// the tiles of a board (before the user's paint, words, levels and pegs)
function layout(o) {
  const W = o.size, D = o.size2, m = (o.frame ? o.frameW : 0) + 6;
  let tiles = [], walls = [], title = o.title, extra = [];
  const tpl = o.template;
  if (tpl === "grid") {
    const cols = Math.max(1, Math.min(30, o.cols | 0)), rows = Math.max(1, Math.min(30, o.rows | 0));
    const cell = Math.min((W - 2 * m) / cols, (D - 2 * m) / rows);
    tiles = gridTiles(cols, rows, cell, (-cols * cell) / 2, (-rows * cell) / 2, (i, j) => ((i + j) % 2 ? "cream" : "green"));
  } else if (tpl === "chess") {
    const cell = Math.min(W, D) / 9.8, x0 = -4 * cell;
    tiles = gridTiles(8, 8, cell, x0, x0, (i, j) => ((i + j) % 2 ? "cream" : "brown"));
    if (o.labels) for (let i = 0; i < 8; i++) {
      extra.push({ text: "abcdefgh"[i], at: [x0 + (i + 0.5) * cell, x0 - cell * 0.28], size: cell * 0.22 });
      extra.push({ text: String(i + 1), at: [x0 - cell * 0.28, x0 + (i + 0.5) * cell], size: cell * 0.22 });
    }
  } else if (tpl === "property") {
    const n = 11, side = Math.min(W, D) - 2 * m, cell = side / (2 * 1.6 + (n - 2)), corner = cell * 1.6;
    const lp = loopTiles(n, cell, corner);
    tiles = lp.tiles;
    // colour bands on the inner edge of side tiles, in groups
    const bandC = ["purple", "sky", "pink", "orange", "red", "yellow", "green", "navy"];
    let g = 0;
    for (const t of lp.tiles) if (t.kind === "side") {
      const skip = t.k === 2 || t.k === 5; // a few plain tiles (cards, taxes, stations…)
      if (skip) continue;
      const [x0, y0] = t.poly[0], [x1, y1] = t.poly[2], bd = corner * 0.24;
      const band = t.side === 0 ? rect(x0, y1 - bd, x1, y1) : t.side === 1 ? rect(x1 - bd, y0, x1, y1) : t.side === 2 ? rect(x0, y0, x1, y0 + bd) : rect(x0, y0, x0 + bd, y1);
      // the tile itself gives up the band's strip
      t.poly = t.side === 0 ? rect(x0, y0, x1, y1 - bd) : t.side === 1 ? rect(x0, y0, x1 - bd, y1) : t.side === 2 ? rect(x0, y0 + bd, x1, y1) : rect(x0 + bd, y0, x1, y1);
      tiles.push({ poly: band, color: bandC[(t.side * 2 + (t.k > 5 ? 1 : 0)) % bandC.length], text: "", level: 0, kind: "band", side: t.side, rot: t.rot });
      g++;
    }
    const cn = ["START", "REST", "FREE", "GO BACK"];
    lp.tiles.filter((t) => t.kind === "corner").forEach((t, i) => { t.text = cn[i]; });
    // a middle area for cards
    const c = side / 2 - corner - 6;
    tiles.push({ poly: rect(-c * 0.8, -c * 0.8, -c * 0.3, -c * 0.45), color: "orange", text: "CARDS", level: 0, kind: "card", rot: 0 });
    tiles.push({ poly: rect(c * 0.3, c * 0.45, c * 0.8, c * 0.8), color: "sky", text: "CARDS", level: 0, kind: "card", rot: 0 });
    title = title || "PROPERTY LOOP";
  } else if (tpl === "life") {
    const line = serpentine(-W / 2 + m, -D / 2 + m, W / 2 - m - 90, D / 2 - m, 4);
    const cols = ["yellow", "green", "sky", "orange", "pink", "lime"];
    tiles = pathTiles(line, 34, 30, cols, (k, n) => { const u = k / n; return Math.max(0, Math.round(2.2 * Math.sin(u * Math.PI * 3) ** 2 * (u > 0.15 && u < 0.85 ? 1 : 0))); });
    tiles[0].text = "START"; tiles[0].color = "cream"; tiles[tiles.length - 1].text = "FINISH"; tiles[tiles.length - 1].color = "cream";
    tiles.forEach((t, i) => { if (i && i % 7 === 0 && i < tiles.length - 1) { t.text = "PAY DAY"; t.color = "green"; } });
    // the spinner's place
    tiles.push({ poly: circlePoly(W / 2 - m - 45, 0, 40), color: "white", text: "", level: 0, kind: "spin" });
    title = title || "LIFE PATH";
  } else if (tpl === "race") {
    const n = 16, side = Math.min(W, D) - 2 * m, cell = side / n;
    const lp = loopTiles(n, cell, cell);
    tiles = lp.tiles.map((t) => ({ ...t, color: "white" }));
    // each side: a start circle and a lane home of 5 squares, in a player's colour
    const h = side / 2;
    for (let s = 0; s < 4; s++) {
      const col = PLAYER[s];
      const rot = (p) => { const a = [0, -90, 180, 90][s] * D2R; return [p[0] * Math.cos(a) - p[1] * Math.sin(a), p[0] * Math.sin(a) + p[1] * Math.cos(a)]; };
      const laneX = h - cell * 2.5;
      for (let k = 0; k < 5; k++) tiles.push({ poly: rect(laneX - cell / 2, -h + cell * (1 + k), laneX + cell / 2, -h + cell * (2 + k)).map(rot), color: col, text: k === 4 ? "HOME" : "", level: 0, kind: "lane", rot: [0, -90, 180, 90][s] });
      tiles.push({ poly: circlePoly(...rot([h - cell * 5, -h + cell * 2.4]), cell * 1.2), color: col, text: "START", level: 0, kind: "start", rot: [0, -90, 180, 90][s] });
      // slide arrows
      lp.tiles.filter((t) => t.side === s && t.kind === "side" && (t.k === 1 || t.k === 9)).forEach((t) => { t.color = col; });
    }
    title = title || "RACE HOME";
  } else if (tpl === "ships") {
    // two 10 x 10 grids, one on each panel (the board folds up between them)
    const cell = Math.min(W - 2 * m - 14, D / 2 - 2 * m - 14) / 10, x0 = -5 * cell + 7;
    for (const [y0, col] of [[-D / 4 - 5 * cell + 7, "blue"], [D / 4 - 5 * cell + 7, "navy"]]) {
      tiles.push(...gridTiles(10, 10, cell, x0, y0, () => col, { peg: true }));
      if (o.labels) for (let i = 0; i < 10; i++) {
        extra.push({ text: "ABCDEFGHIJ"[i], at: [x0 + (i + 0.5) * cell, y0 - cell * 0.4], size: cell * 0.36 });
        extra.push({ text: String(i + 1), at: [x0 - cell * 0.5, y0 + (i + 0.5) * cell], size: cell * 0.32 });
      }
    }
    title = "";
  } else if (tpl === "haunted") {
    const n = 12, cell = (Math.min(W, D) - 2 * m) / n, x0 = -n * cell / 2;
    tiles = gridTiles(n, n, cell, x0, x0, (i, j) => ((i + j) % 2 ? "grey" : "cream"));
    // the upper floor (back half, right), stairs up to it, trap tiles and the way out
    for (const t of tiles) {
      const [i, j] = t.ij;
      if (i >= 6 && j >= 7) { t.level = 2; t.color = (i + j) % 2 ? "purple" : "pink"; }
      if (i === 5 && j >= 8 && j <= 9) { t.level = 1; t.color = "brown"; }   // stairs, half way
      if (i === 4 && j >= 8 && j <= 9) { t.level = 0.5; t.color = "brown"; }
      if ((i === 3 && j === 3) || (i === 8 && j === 4) || (i === 2 && j === 9) || (i === 9 && j === 10)) { t.color = "red"; t.text = "TRAP"; }
      if (i === 6 && j === 0) { t.color = "green"; t.text = "EXIT"; }
    }
    // walls between rooms (raised strips)
    const wall = (xa, ya, xb, yb) => walls.push({ poly: xa === xb ? rect(xa - 1.5, ya, xa + 1.5, yb) : rect(xa, ya - 1.5, xb, ya + 1.5) });
    wall(x0 + 4 * cell, x0, x0 + 4 * cell, x0 + 5 * cell); wall(x0 + 8 * cell, x0, x0 + 8 * cell, x0 + 4 * cell);
    wall(x0, x0 + 6 * cell, x0 + 3 * cell, x0 + 6 * cell); wall(x0 + 8 * cell, x0 + 4 * cell, x0 + 12 * cell, x0 + 4 * cell);
    title = title || "";
  } else if (tpl === "trap") {
    const line = serpentine(-W / 2 + m, -D / 2 + m, W / 2 - m, D / 2 - m - 70, 3);
    tiles = pathTiles(line, 32, 30, ["yellow", "orange", "sky", "lime"]);
    tiles[0].text = "START"; tiles[tiles.length - 1].text = "CHEESE?";
    tiles.forEach((t, i) => { if (i && i % 6 === 0) { t.color = "red"; t.text = "CRANK"; } });
    // a platform for the trap pieces at the back
    tiles.push({ poly: rect(-W / 2 + m, D / 2 - m - 62, W / 2 - m, D / 2 - m), color: "grey", text: "", level: 1, kind: "stage" });
    title = "";
  } else if (tpl === "hex") {
    const rings = 3, size = (Math.min(W, D) - 2 * m) / (2 * ((rings + 1) * 1.75 + 1.05));
    tiles = hexTiles(rings, size, ["green", "lime", "yellow", "brown", "grey"]);
    // water round it: a ring of blue
    for (const t of hexTiles(rings + 1, size, ["sky"])) if (t.ring === rings + 1) tiles.push({ ...t, color: "sky" });
    title = "";
  }
  return { tiles, walls, extra, title };
}

// ------------------------------------------------------------------ pieces
const pawnNode = (d = 13, h = 26) => spun([[0, 0], [d / 2, 0], [d / 2, h * 0.08], [d * 0.36, h * 0.14], [d * 0.24, h * 0.55], [d * 0.18, h * 0.62], [d * 0.3, h * 0.66], [d * 0.3, h * 0.7], [d * 0.16, h * 0.72],
  ...Array.from({ length: 9 }, (_, i) => { const a = -Math.PI / 2 + ((i + 1) / 10) * Math.PI; return [d * 0.26 * Math.cos(a) + 0, h * 0.86 + d * 0.26 * Math.sin(a)]; }), [0, h * 0.86 + d * 0.26]]);
function chessPiece(kind, s = 1) {
  const base = (r, top) => [[0, 0], [r, 0], [r, 2.5 * s], [r * 0.82, 3.6 * s], [r * 0.62, top]];
  const R = 11 * s;
  if (kind === "pawn") return pawnNode(20 * s, 34 * s);
  if (kind === "rook") {
    const n = spun([...base(R, 6 * s), [R * 0.5, 26 * s], [R * 0.72, 28 * s], [R * 0.72, 36 * s], [0, 36 * s]]);
    const cuts = [0, 60, 120].map((a) => kid(box(R * 1.8, 3 * s, 5 * s), mul(Rz(a), T(0, 0, 32 * s)), true));
    return group([kid(n), ...cuts]);
  }
  if (kind === "bishop") {
    const n = spun([...base(R, 6 * s), [R * 0.42, 28 * s], [R * 0.66, 30 * s], [R * 0.4, 31.5 * s], [R * 0.5, 36 * s], [R * 0.35, 41 * s], [R * 0.12, 44 * s], [0, 46 * s]]);
    return group([kid(n), kid(box(R * 1.2, 2 * s, 7 * s), mul(T(0, 0, 37 * s), Ry(35)), true)]);
  }
  if (kind === "queen") {
    const n = spun([...base(R * 1.05, 6 * s), [R * 0.42, 34 * s], [R * 0.72, 36 * s], [R * 0.45, 38 * s], [R * 0.68, 46 * s], [0, 46 * s]]);
    const balls = Array.from({ length: 8 }, (_, i) => kid(prim("sphere", { w: 3.4 * s, d: 3.4 * s, h: 3.4 * s }), mul(Rz(i * 45), T(R * 0.62, 0, 44.6 * s))));
    return group([kid(n), ...balls, kid(prim("sphere", { w: 6 * s, d: 6 * s, h: 6 * s }), T(0, 0, 45 * s))]);
  }
  if (kind === "king") {
    const n = spun([...base(R * 1.05, 6 * s), [R * 0.44, 36 * s], [R * 0.74, 38 * s], [R * 0.46, 40 * s], [R * 0.62, 47 * s], [0, 48 * s]]);
    return group([kid(n), kid(box(3 * s, 3 * s, 10 * s), T(0, 0, 47 * s)), kid(box(8 * s, 3 * s, 3 * s), T(0, 0, 51.5 * s))]);
  }
  // knight: a round foot with a horse-head outline on it (our own outline)
  const foot = spun([...base(R, 6 * s), [R * 0.62, 8 * s], [0, 8 * s]]);
  const head = [[-7, 7.5], [8, 7.5], [8.5, 16], [7, 24], [9.5, 30], [8, 34], [3, 38], [-1, 41], [-3, 39], [-8, 36], [-10.5, 31], [-9, 29], [-4, 30], [-2, 26], [-7, 18]].map(([x, z]) => [x * s, z * s]);
  return group([kid(foot), kid(side(head, 9 * s))]);
}
function piece(kind, k, o) {
  // returns { node, color, box: [w, d, h], name }
  const pc = (i) => PLAYER[i % PLAYER.length];
  switch (kind) {
    case "pawn": return { node: pawnNode(), color: PLAYER[k % Math.max(1, Math.min(6, o.players || 4))], size: [13, 13, 29], name: "Pawn" };
    case "checker": return { node: group([kid(cyl(30, 7)), kid(prim("tube", { w: 24, d: 24, h: 1.5, wall: 2 }), T(0, 0, 6), true)]), color: k % 2 ? "black" : "red", size: [30, 30, 7], name: "Checker" };
    case "disc": return { node: group([kid(cyl(30, 5.5)), kid(prim("tube", { w: 22, d: 22, h: 1, wall: 1.6 }), T(0, 0, 4.6), true)]), color: k % 2 ? "yellow" : "red", size: [30, 30, 5.5], name: "Disc" };
    case "peg": { const d = o.pegD - 2 * o.offset; return { node: group([kid(cyl(d, 12)), kid(cyl(d + 2.4, 2), T(0, 0, 12)), kid(prim("sphere", { w: d + 2, d: d + 2, h: d + 2 }), T(0, 0, 13))]), color: ["blue", "pink", "red", "white"][k % 4], size: [d + 2.4, d + 2.4, 15 + d], name: "Peg" }; }
    case "car": {
      const L = 44, W = 22, holes = [];
      for (let i = 0; i < 6; i++) holes.push(kid(cyl(o.pegD + 2 * o.offset, 8), T(-12 + (i % 3) * 9, i < 3 ? -5 : 5, 4), true));
      const wheels = [-14, 14].flatMap((x) => [-1, 1].map((y) => kid(cyl(10, 4), mul(T(x, y * (W / 2), 5), Rx(90), T(0, 0, -2)))));
      return { node: group([kid(box(L, W, 9, 6), T(0, 0, 2)), kid(box(12, W - 2, 10, 4), T(14, 0, 2)), ...wheels, kid(compound(holes), T(), true)]), color: pc(k), size: [L, W + 4, 12], name: "Peg car" };
    }
    case "die": {
      const s = 16, pip = 3.2, pips = [];
      const faces = [[0, 0, 1, 1], [0, 0, -1, 6], [1, 0, 0, 2], [-1, 0, 0, 5], [0, 1, 0, 3], [0, -1, 0, 4]];
      const spots = { 1: [[0, 0]], 2: [[-1, -1], [1, 1]], 3: [[-1, -1], [0, 0], [1, 1]], 4: [[-1, -1], [1, -1], [-1, 1], [1, 1]], 5: [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], 6: [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]] };
      for (const [nx, ny, nz, v] of faces) for (const [a, b] of spots[v]) {
        const u = a * 4.2, w = b * 4.2;
        const p = nz ? [u, w, s / 2 + nz * s / 2] : nx ? [nx * s / 2, u, s / 2 + w] : [u, ny * s / 2, s / 2 + w];
        pips.push(kid(prim("sphere", { w: pip, d: pip, h: pip }), T(p[0], p[1], p[2] - pip / 2)));
      }
      return { node: group([kid(prim("box", { w: s, d: s, h: s, r: 2.2 })), kid(compound(pips), T(), true)]), color: "white", size: [s, s, s], name: "Die" };
    }
    case "dicetray": return { node: group([kid(box(110, 80, 18, 18)), kid(box(100, 70, 20, 14), T(0, 0, 2.5), true)]), color: "navy", size: [110, 80, 18], name: "Dice tray" };
    case "spinner": return null; // made in parts (below)
    case "cardholder": {
      // a stand that holds cards leaning back in a slot
      const P = [[-30, 0], [30, 0], [30, 6], [8, 6], [2, 30], [-3, 30], [3, 6], [-2, 6], [-8, 22], [-13, 22], [-6, 6], [-30, 6]];
      return { node: side(P, 90), color: "grey", size: [60, 90, 30], name: "Card holder" };
    }
    case "cardtray": return { node: group([kid(box(100, 72, 14, 4)), kid(box(94, 66, 14, 3), T(0, 0, 2), true), kid(cyl(30, 20), T(0, -36, 6), true)]), color: "teal", size: [100, 72, 14], name: "Card tray" };
    case "house": return { node: side([[-6, 0], [6, 0], [6, 8], [0, 13], [-6, 8]], 10), color: "green", size: [12, 10, 13], name: "House" };
    case "hotel": return { node: side([[-11, 0], [11, 0], [11, 10], [0, 17], [-11, 10]], 12), color: "red", size: [22, 12, 17], name: "Big building" };
    case "coin": return { node: group([kid(cyl(26, 2.6)), kid(prim("star", { points: 5, inner: 0.45, w: 14, d: 14, h: 1 }), T(0, 0, 2), true)]), color: "yellow", size: [26, 26, 2.6], name: "Coin" };
    case "ship": {
      const n = 2 + (k % 4), L = n * 14 + 6, holes = [];
      for (let i = 0; i < n; i++) holes.push(kid(cyl(o.pegD + 2 * o.offset, 8), T(-L / 2 + 10 + i * 14, 0, 2), true));
      const hull = [[-L / 2, -6], [L / 2 - 8, -6], [L / 2, 0], [L / 2 - 8, 6], [-L / 2, 6]];
      return { node: group([kid(slab(hull, 0, 7)), kid(compound(holes), T(), true)]), color: "grey", size: [L, 12, 7], name: `Ship (${n} pegs)` };
    }
    case "ramp": return { node: group([kid(side([[-60, 0], [60, 0], [60, 4], [-60, 40]], 30)), kid(side([[-62, 4], [62, 4], [62, 6], [-62, 42]], 18), T(0, 0, 0), true)]), color: "orange", size: [120, 30, 40], name: "Ramp" };
    case "stairs": { const st = []; for (let i = 0; i < 5; i++) st.push(kid(box(16, 30, 6 * (i + 1)), T(-32 + i * 16, 0, 0))); return { node: group(st), color: "brown", size: [80, 30, 30], name: "Stairs" }; }
    case "cage": {
      const bars = Array.from({ length: 10 }, (_, i) => kid(cyl(3, 50), mul(Rz(i * 36), T(24, 0, 3))));
      return { node: group([kid(prim("tube", { w: 54, d: 54, h: 3, wall: 6 })), ...bars, kid(cyl(54, 3), T(0, 0, 52)), kid(cyl(8, 10), T(0, 0, 54))]), color: "purple", size: [54, 54, 64], name: "Drop cage" };
    }
    case "ball": return { node: prim("sphere", { w: 16, d: 16, h: 16 }), color: "white", size: [16, 16, 16], name: "Marble" };
    case "flip": {
      // a picture frame that rocks on a round bottom edge in the board's grooves
      return { node: group([kid(box(44, 3, 56)), kid(box(36, 4, 44), T(0, 0, 8), true), kid(box(38, 1.2, 50), T(0, 0.9, 5), true), kid(mul2(cyl(5.4, 44), Ry(90), T(0, 0, -22)))]), color: k % 2 ? "sky" : "pink", size: [44, 6, 56], name: "Flip frame", print: Rx(90) };
    }
    case "pin": return { node: cyl(4 - 2 * o.offset, 14), color: "grey", size: [4, 4, 14], name: "Board pin" };
    case "chess": return null;
  }
  return null;
}
function mul2(node, ...ms) { return group([kid(node, mul(...ms))]); }
const compound = (kids) => ({ t: "group", op: "compound", children: kids, mods: [] });
// a spinner: a dial with coloured, numbered sectors, an arrow and the pin it turns on
function spinnerParts(o) {
  const R = 40, n = 8, out = [];
  const secs = PALETTE.filter(([k]) => ["red", "orange", "yellow", "green", "teal", "blue", "purple", "pink"].includes(k)).map(([k]) => k);
  out.push({ key: "spinner-dial", name: "Spinner dial", color: "white", node: group([kid(cyl(2 * R + 6, 4)), kid(cyl(5 + 2 * o.offset, 6), T(0, 0, -1), true)]), size: [2 * R + 6, 2 * R + 6, 4] });
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * 360, a1 = ((i + 1) / n) * 360, poly = [[0, 0]];
    for (let q = 0; q <= 6; q++) { const a = (a0 + ((a1 - a0) * q) / 6) * D2R; poly.push([R * Math.cos(a), R * Math.sin(a)]); }
    const nums = group([kid(slab(inset(poly, 0.6), 4, 0.8)), kid(cyl(12, 4), T(0, 0, 3.5), true)]);
    out.push({ key: "spinner-s" + i, name: `Spinner number ${i + 1}`, color: secs[i % secs.length], node: nums, size: [2 * R, 2 * R, 5], at: [0, 0], stack: "spinner" });
  }
  out.push({ key: "spinner-num", name: "Spinner numbers", color: "black", node: compound(Array.from({ length: n }, (_, i) => { const a = ((i + 0.5) / n) * 360; return kid(text(String(i + 1), 9, 0.8), mul(Rz(a), T(R * 0.68, 0, 4.8), Rz(90))); })), size: [2 * R, 2 * R, 6], stack: "spinner" });
  out.push({ key: "spinner-arrow", name: "Spinner arrow", color: "black", node: group([kid(slab([[-12, -4], [30, -1.5], [36, 0], [30, 1.5], [-12, 4], [-15, 0]], 0, 3)), kid(cyl(5 + 2 * o.offset, 5), T(0, 0, -1), true)]), size: [52, 10, 3] });
  out.push({ key: "spinner-pin", name: "Spinner pin", color: "grey", node: group([kid(cyl(5 - 2 * o.offset, 14)), kid(cyl(10, 2), T(0, 0, 14))]), size: [10, 10, 16] });
  return out;
}

// ------------------------------------------------------------------ the board
// o: settings. Returns { parts: [{ key, name, color (hex), node, m, pm }], tiles (for painting),
// info, warn }
export function boardParts(o0) {
  const o = { ...BOARD_DEFAULTS, ...(o0 || {}) };
  const warn = [];
  const parts = [];
  const add = (key, name, color, node, m = T(), pm = null, size = null) => parts.push({ key, name, color: HEX[color] || color, colorName: color, node, m: clean(m), pm, size });
  const off = Math.max(0, Math.min(0.5, +o.offset || 0));
  let tiles = [];
  if (o.template === "four") fourInARow(o, add);
  else if (o.template === "faces") faceFlip(o, add);
  else {
    const L = layout(o);
    tiles = L.tiles;
    // the user's paint, words, levels and peg holes
    tiles.forEach((t, i) => {
      if (o.colors[i]) t.color = o.colors[i];
      if (o.texts[i] != null) t.text = o.texts[i];
      if (o.levels[i] != null) t.level = o.levels[i];
      if (o.pegs[i] != null) t.peg = o.pegs[i];
      if (o.pegHoles && t.kind === "cell") t.peg = o.pegs[i] != null ? o.pegs[i] : true;
    });
    boardBody(o, L, tiles, add, warn);
  }
  // ---- pieces, set out beside the board
  const items = [];
  for (const [kind] of ASSETS) {
    const n = Math.max(0, Math.min(120, Math.round(+o.assets[kind] || 0)));
    if (!n) continue;
    if (kind === "spinner") { for (let s = 0; s < n; s++) for (const p of spinnerParts({ ...o, offset: off })) items.push({ ...p, key: p.key + (s ? "-" + s : ""), set: "spinner" + s }); continue; }
    if (kind === "chess") {
      const order = ["king", "queen", "bishop", "bishop", "knight", "knight", "rook", "rook", ...Array(8).fill("pawn")];
      for (let set = 0; set < n; set++) for (const side of [0, 1]) order.forEach((pk, i) => items.push({ key: `chess-${set}${side}${i}`, name: `${side ? "Dark" : "Light"} ${pk}`, color: side ? "black" : "white", node: chessPiece(pk), size: [24, 24, 52] }));
      continue;
    }
    for (let k = 0; k < n; k++) { const p = piece(kind, k, { ...o, offset: off }); if (p) items.push({ key: `${kind}-${k}`, name: n > 1 ? `${p.name} ${k + 1}` : p.name, color: p.color, node: p.node, size: p.size, print: p.print }); }
  }
  // pins for the fold (two pockets of each four along a fold take a pin; all four without magnets)
  const folds = o.template === "four" || o.template === "faces" ? 0 : o.fold === "four" ? 2 : o.fold === "two" ? 1 : 0;
  for (let k = 0; k < folds * (o.magnets ? 2 : 4); k++) { const p = piece("pin", k, { ...o, offset: off }); items.push({ key: `pin-${k}`, name: `Board pin ${k + 1}`, color: p.color, node: p.node, size: p.size }); }
  // pieces of the same kind and colour are one part (a set of 32 houses prints as one plate; Modify →
  // Separate makes them single parts again); a spinner's pieces stay apart (they have their own colours)
  const sets = new Map();
  for (const it of items) {
    if (it.set) { sets.set(it.key, { ...it, members: null }); continue; }
    const kind = it.key.split("-")[0], g = `${kind}|${it.color}`;
    if (!sets.has(g)) sets.set(g, { key: `${kind}-${it.color}`, kind, color: it.color, members: [] });
    sets.get(g).members.push(it);
  }
  const packed = [];
  for (const st of sets.values()) {
    if (!st.members) { packed.push(st); continue; }
    const ms = st.members, n = ms.length;
    if (n === 1) { packed.push({ ...ms[0], key: st.key }); continue; }
    const w = Math.max(...ms.map((m) => m.size[0])) + 4, d = Math.max(...ms.map((m) => m.size[1])) + 4, cols = Math.ceil(Math.sqrt(n * (d / w)));
    const rows = Math.ceil(n / cols);
    const kids = ms.map((m, i) => kid(m.node, mul(T((i % cols - (cols - 1) / 2) * w, (Math.floor(i / cols) - (rows - 1) / 2) * d, 0), m.print || T())));
    const PLURAL = { pawn: "Pawns", checker: "Checkers", disc: "Discs", peg: "Pegs", car: "Peg cars", die: "Dice", ship: "Ships", house: "Houses", hotel: "Big buildings", coin: "Coins", ball: "Marbles", flip: "Flip frames", cardtray: "Card trays", cardholder: "Card holders", pin: "Board pins", dicetray: "Dice trays", chess: st.color === "black" ? "Dark chess pieces" : "Light chess pieces" };
    const several = [...sets.values()].filter((x) => x.members && x.kind === st.kind).length > 1 && st.kind !== "chess";
    packed.push({ key: st.key, name: `${PLURAL[st.kind] || ms[0].name} ×${n}${several ? ` (${st.color})` : ""}`, color: st.color, node: compound(kids), size: [cols * w, rows * d, Math.max(...ms.map((m) => m.size[2]))] });
  }
  items.length = 0; items.push(...packed);
  // put the pieces in rows to the right of the board (same in both views); a spinner's pieces stay together
  const bx = parts.reduce((m, p) => Math.max(m, p.size ? p.size[0] / 2 : 0), 0) + (o.template === "four" ? 40 : o.size / 2) + 30;
  let x = bx, y = -(o.template === "four" ? 120 : o.size2 / 2), rowD = 0, lastSet = null, setAt = null;
  for (const it of items) {
    const [w, d] = it.size;
    if (it.stack && lastSet && setAt) { add(it.key, it.name, it.color, it.node, T(setAt[0], setAt[1], 0), null, it.size); continue; }
    if (x > bx && x + w > bx + 420) { x = bx; y += rowD + 10; rowD = 0; }
    const at = [x + w / 2, y + d / 2];
    add(it.key, it.name, it.color, it.node, mul(T(at[0], at[1], 0), it.print ? it.print : T()), null, it.size);
    if (it.set) { lastSet = it.set; setAt = at; } else { lastSet = null; setAt = null; }
    x += w + 8; rowD = Math.max(rowD, d);
  }
  for (const p of parts) if (!p.pm) p.pm = p.m;
  (parts).forEach((p) => (p.node.mods || []).forEach((m, i) => { m.id = `gb-${p.key}-${i}`; }));
  const nPanels = o.fold === "four" ? 4 : o.fold === "two" ? 2 : 1;
  const info = `${parts.length} parts · ${tiles.length ? tiles.length + " tiles · " : ""}${nPanels > 1 ? nPanels + " panels that fold · " : ""}${items.length} pieces`;
  return { parts, tiles: tiles.map((t, i) => ({ i, poly: t.poly, color: t.color, text: t.text, level: t.level, peg: !!t.peg, kind: t.kind })), info, warn, o };
}

function boardBody(o, L, tiles, add, warn) {
  const W = o.size, D = o.size2, Tk = Math.max(3, +o.thick || 6), tileH = Math.max(0.4, +o.tileH || 1), gap = Math.max(0, +o.gap || 0), LH = Math.max(1, +o.levelH || 6);
  const off = Math.max(0, +o.offset || 0);
  const panels = o.fold === "four" ? [[-1, -1], [1, -1], [-1, 1], [1, 1]] : o.fold === "two" ? [[0, -1], [0, 1]] : [[0, 0]];
  const kerf = 0.5;
  // the region of each panel (a box), and its place when laid out to print
  const region = (p) => {
    const [px, py] = p;
    const x0 = px < 0 ? -W : px > 0 ? kerf / 2 : -W, x1 = px < 0 ? -kerf / 2 : W;
    const y0 = py < 0 ? -D : py > 0 ? kerf / 2 : -D, y1 = py < 0 ? -kerf / 2 : D;
    return { x0, x1, y0, y1 };
  };
  const regionBox = (r, z0, h) => kid(box(r.x1 - r.x0, r.y1 - r.y0, h), T((r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2, z0));
  const printShift = (p) => {
    // panels spread apart so they don't touch on the plate
    const [px, py] = p;
    return T(px * 12, py * 12, 0);
  };
  // ---- the base: a slab, raised levels, walls and a frame; holes for pegs, magnets and pins
  const solids = [kid(box(W, D, Tk, Math.max(0, Math.min(+o.corner || 0, Math.min(W, D) / 4))))];
  if (o.frame) solids.push(kid(group([kid(box(W, D, o.frameH + 0.01, Math.max(0, Math.min(+o.corner || 0, Math.min(W, D) / 4)))), kid(box(W - 2 * o.frameW, D - 2 * o.frameW, o.frameH + 2), T(0, 0, -1), true)]), T(0, 0, Tk - 0.01)));
  const levelSlabs = tiles.filter((t) => t.level > 0).map((t) => kid(slab(t.poly, Tk - 0.01, t.level * LH + 0.01)));
  if (levelSlabs.length) solids.push(kid(compound(levelSlabs)));
  for (const w of L.walls) solids.push(kid(slab(w.poly, Tk - 0.01, LH * 1.2)));
  const holeKids = [];
  const pegD = (+o.pegD || 3.6) + 2 * off;
  for (const t of tiles) if (t.peg) { const [cx, cy] = centroid(t.poly); holeKids.push(kid(cyl(pegD, Tk + t.level * LH + tileH + 2), T(cx, cy, 1.2))); }
  // magnets and pins along the fold lines: pockets in the edges facing each other
  const edgeHoles = [];
  if (panels.length > 1) {
    const md = (+o.magnetD || 6) + 2 * off, mh = (+o.magnetH || 2) + 0.3, zc = Tk / 2;
    if (md > Tk - 1.2) warn.push(`The board is ${Tk} mm thick: use magnets under ${Math.floor(Tk - 1.2)} mm across, or make it thicker.`);
    const along = (len, k) => Array.from({ length: k }, (_, i) => -len / 2 + (len * (i + 1)) / (k + 1));
    const lines = [];
    if (o.fold === "two" || o.fold === "four") lines.push(["y", W]); // the fold across the middle (y = 0)
    if (o.fold === "four") lines.push(["x", D]);
    for (const [axis, len] of lines) {
      const spots = along(len - 40, 4);
      spots.forEach((s, i) => {
        const useMagnet = o.magnets && i % 2 === 0;
        const d = useMagnet ? md : 4 + 2 * off, depth = useMagnet ? mh : 7.5;
        // a pocket each side of the fold line
        for (const sgn of [-1, 1]) {
          const m = axis === "y" ? mul(T(s, 0, zc), Rx(sgn > 0 ? -90 : 90), T(0, 0, -0.01)) : mul(T(0, s, zc), Ry(sgn > 0 ? 90 : -90), T(0, 0, -0.01));
          edgeHoles.push(kid(cyl(d, depth + kerf / 2), m));
        }
      });
    }
  }
  // ---- words on tiles (and the board's own labels), raised or engraved
  const words = [];
  for (const t of tiles) if (t.text && String(t.text).trim()) {
    const [cx, cy] = centroid(t.poly);
    let w = Infinity; for (let i = 0; i < t.poly.length; i++) for (let j = i + 1; j < t.poly.length; j++) w = Math.min(w, Math.hypot(t.poly[i][0] - t.poly[j][0], t.poly[i][1] - t.poly[j][1]) || Infinity);
    const span = Math.sqrt(Math.abs(polyArea(t.poly)));
    const size = Math.max(3, Math.min(span * 0.3, (span * 1.5) / Math.max(3, String(t.text).length)));
    words.push({ s: t.text, x: cx, y: cy, z: Tk + t.level * LH + tileH, size, rot: t.rot || 0 });
  }
  for (const e of L.extra) words.push({ s: e.text, x: e.at[0], y: e.at[1], z: Tk, size: e.size, rot: 0 });
  // the title goes in the middle, if nothing is there
  if (L.title && o.template !== "ships") {
    const size = Math.min(W, D) * 0.055, hw = (String(L.title).length * size * 0.62) / 2 + 3, hh = size * 0.7;
    let free = true;
    for (let i = 0; i <= 10 && free; i++) for (let j = 0; j <= 4 && free; j++) { const x = -hw + (2 * hw * i) / 10, y = -hh + (2 * hh * j) / 4; if (tiles.some((t) => insidePoly(t.poly, x, y))) free = false; }
    if (free) words.push({ s: L.title, x: 0, y: 0, z: Tk, size, rot: 0 });
    else if (o.title) warn.push("There isn't room for the title in the middle of this board.");
  }
  const raise = o.textMode !== "engrave";
  const textKids = words.map((w) => kid(text(w.s, w.size, raise ? 0.8 : 0.8 + 1, o.font), mul(T(w.x, w.y, raise ? w.z - 0.01 : w.z - 0.8), Rz(w.rot))));
  // ---- each panel: a base part, a part per tile colour, and the words
  const colorsUsed = [...new Set(tiles.map((t) => t.color))];
  panels.forEach((p, pi) => {
    const r = region(p), tag = panels.length > 1 ? ` · panel ${pi + 1}` : "";
    const pm = printShift(p);
    const inPanel = (poly) => { const [cx, cy] = centroid(poly); return cx >= r.x0 - 1 && cx <= r.x1 + 1 && cy >= r.y0 - 1 && cy <= r.y1 + 1; };
    const big = 2 * Math.max(W, D) + 200;
    const clip = (node) => (panels.length > 1 ? group([kid(node), regionBox(r, -50, 200)], "intersect") : node);
    // the base
    const holes = [...holeKids, ...(raise ? [] : textKids.filter((k, i) => inPanel([[words[i].x, words[i].y]])))];
    const baseKids = [...solids];
    if (holes.length) baseKids.push(kid(compound(holes), T(), true));
    if (edgeHoles.length) baseKids.push(kid(compound(edgeHoles), T(), true));
    let base = group(baseKids);
    base = clip(base);
    void big;
    add(`base${pi}`, `Board${tag}`, "cream", base, T(), pm, [W, D, Tk]);
    // tiles, one part per colour
    for (const c of colorsUsed) {
      const mine = tiles.filter((t) => t.color === c && (panels.length === 1 || polyTouches(t.poly, r)));
      if (!mine.length) continue;
      const tk = mine.map((t) => kid(slab(inset(t.poly, gap / 2), Tk + t.level * LH - 0.01, tileH + 0.01)));
      let node = compound(tk);
      // walls stand on the base between tiles: tiles give way to them
      if (L.walls.length) node = group([kid(node), kid(compound(L.walls.map((w) => kid(slab(w.poly, Tk - 1, LH * 3)))), T(), true)]);
      const pegsHere = holeKids.length ? group([kid(node), kid(compound(holeKids), T(), true)]) : null;
      if (pegsHere) node = pegsHere;
      if (!raise) { const tx = textKids.filter((_, i) => mine.some((t) => insidePoly(t.poly, words[i].x, words[i].y))); if (tx.length) node = group([kid(node), kid(compound(tx), T(), true)]); }
      add(`tiles${pi}-${c}`, `Board${tag} · ${c} tiles`, c, clip(node), T(), pm);
    }
    if (raise) {
      const tx = textKids.filter((_, i) => words[i].x >= r.x0 - 1 && words[i].x <= r.x1 + 1 && words[i].y >= r.y0 - 1 && words[i].y <= r.y1 + 1);
      if (tx.length) add(`words${pi}`, `Board${tag} · words`, "black", compound(tx), T(), pm);
    }
  });
  if (panels.length > 1) warn.push(`The board is cut into ${panels.length} panels that fold for storage: ${o.magnets ? `magnets (${o.magnetD} × ${o.magnetH} mm) and ` : ""}4 mm pins along the fold hold them flat when you play.`);
}
const polyArea = (P) => { let a = 0; for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
const polyTouches = (P, r) => P.some(([x, y]) => x >= r.x0 - 0.01 && x <= r.x1 + 0.01 && y >= r.y0 - 0.01 && y <= r.y1 + 0.01);

// ---- four in a row: a frame that stands up, with slots for the discs and feet
function fourInARow(o, add) {
  const cols = 7, rows = 6, disc = 30, pitch = disc + 4, wall = 3, slot = 5.5 + 1.2, W = cols * pitch + 10, H = rows * pitch + 12, Dp = slot + 2 * wall;
  const kids = [kid(box(W, Dp, H))];
  const cuts = [];
  for (let i = 0; i < cols; i++) {
    const x = -W / 2 + 5 + pitch * (i + 0.5);
    cuts.push(kid(box(disc + 1.2, slot, H - 8 + 1), T(x, 0, 8)));        // the slot each column of discs drops down
    for (let j = 0; j < rows; j++) cuts.push(kid(cyl(disc - 6, Dp + 2), mul(T(x, 0, 8 + pitch * (j + 0.5)), Rx(90), T(0, 0, -(Dp + 2) / 2)))); // windows front and back
  }
  kids.push(kid(compound(cuts), T(), true));
  // a bar along the bottom slides out to drop the discs
  kids.push(kid(box(W + 2, slot + 0.4, 4.4), T(0, 0, 3.6), true));
  add("frame", "Four in a row frame", "blue", group(kids), T(0, 0, 0), T(), [W, Dp, H]);
  add("bar", "Release bar", "yellow", group([kid(box(W - 2, slot - 0.6, 3.6)), kid(box(10, slot + 6, 10), T(W / 2 + 4, 0, 0))]), T(0, 0, 4), T(0, 40, 0), [W, slot, 4]);
  for (const s of [-1, 1]) add(`foot${s > 0 ? 2 : 1}`, "Foot", "blue", group([kid(box(16, 90, 10, 4)), kid(box(Dp + 2 * o.offset, 20, 12), T(0, 0, 4), true)]), T((s * (W - 20)) / 2, 0, -6), T((s * (W - 20)) / 2, -80, 0), [16, 90, 10]);
}
// ---- face flip: a base with rows of grooves; each frame rocks in its groove
function faceFlip(o, add) {
  const cols = 6, rows = 4, pw = 50, pd = 62, W = cols * pw + 20, D = rows * pd + 20;
  const kids = [kid(box(W, D, 8, 8))], g = [];
  for (let j = 0; j < rows; j++) g.push(kid(mul2(cyl(6.2 + 2 * o.offset, W - 14), Ry(90), T(0, 0, -(W - 14) / 2)), T(0, -D / 2 + 10 + pd * (j + 0.5), 8)));
  // a slot behind each row for the name cards
  for (let j = 0; j < rows; j++) g.push(kid(box(W - 14, 2.4, 6), T(0, -D / 2 + 10 + pd * (j + 0.5) + 14, 3)));
  kids.push(kid(compound(g), T(), true));
  add("flipbase", "Face flip board", "navy", group(kids), T(), T(), [W, D, 8]);
}

// the tile under a point on the board (board coordinates), for painting
export function tileAt(tiles, x, y) {
  // the last drawn (topmost) wins: bands and lanes sit over their tiles
  for (let i = tiles.length - 1; i >= 0; i--) if (insidePoly(tiles[i].poly, x, y)) return tiles[i].i;
  return -1;
}
