// jumpstart-3d: the saved settings of the big makers (Fitted Case, Lamp, Gameboard and Trophy Maker, from the JumpStart original 3.0.8.90) are outside
// data: they come from a project file, a share link or this browser's storage. Each clean...() rebuilds them from a table: every setting the
// maker knows is there, of its own kind and inside its range (the dialog's own, or a sane one where the dialog has none); anything else is left out. They never
// throw. Used by the maker dialogs (on Edit) and by sharelink.js. No import of the makers: they load on first use, this file is there at
// startup. test/makerguard.test.mjs compares the tables with the makers' own defaults, templates and lists.

const MM = 1e5; // the longest length anywhere (LIMITS.MEASURE in sharelink.js)
const isObj = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const ID = /^[A-Za-z0-9_.-]{1,64}$/;

// one check per setting: the value from the file -> a value the maker can use (the default when it isn't one)
const num = (d, lo, hi) => (v) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const len = (d, lo = 0) => num(d, lo, MM);
const angle = (d) => num(d, -360, 360);
const whole = (d, lo, hi) => (v) => Math.round(num(d, lo, hi)(v));
const flag = (d) => (v) => (typeof v === "boolean" ? v : d);
const pick = (d, ...others) => (v) => (v === d || others.includes(v) ? v : d);
const words = (d, max) => (v) => (typeof v === "string" ? v.slice(0, max) : d);
const color = (d) => (v) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : d);
export const FONT_NAME = /^[a-z0-9-]{1,32}$/; // a font's key: ours, or "user-..." for one of your own
const font = (v) => (typeof v === "string" && FONT_NAME.test(v) ? v : "sans");
// a table { key: value } of the entries that pass ok
const table = (ok, max = 2000) => (v) => (isObj(v) ? Object.fromEntries(Object.entries(v).filter(([k, x]) => k !== "__proto__" && ok(k, x)).slice(0, max)) : {});

const rebuild = (spec, raw) => {
  const from = isObj(raw) ? raw : {};
  return Object.fromEntries(Object.entries(spec).map(([k, clean]) => [k, clean(Object.hasOwn(from, k) ? from[k] : undefined)]));
};

// the bodies of a set: { part: body id }, each body once
function partIds(v) {
  const seen = new Set();
  return table((k, id) => /^[\w:.-]{1,64}$/.test(k) && typeof id === "string" && ID.test(id) && !seen.has(id) && !!seen.add(id))(v);
}
// where the set stands: a placement (16 numbers, last row 0 0 0 1, not flattened), or undefined
function placement(m) {
  if (!Array.isArray(m) || m.length !== 16 || !m.every((x) => Number.isFinite(x) && Math.abs(x) <= MM) || m[3] !== 0 || m[7] !== 0 || m[11] !== 0 || m[15] !== 1) return undefined;
  const det = m[0] * (m[5] * m[10] - m[9] * m[6]) - m[4] * (m[1] * m[10] - m[9] * m[2]) + m[8] * (m[1] * m[6] - m[5] * m[2]);
  return Math.abs(det) > 1e-12 ? m.slice() : undefined;
}
// outlines: lists of [x, y] inside the box, at least 3 points each. The first ones that fit are kept
function outlines(v, box, maxLoops, maxPoints) {
  const out = [];
  let points = 0;
  for (const r of Array.isArray(v) ? v.slice(0, maxLoops) : []) {
    if (!Array.isArray(r) || r.length < 3 || points + r.length > maxPoints) continue;
    if (!r.every((p) => Array.isArray(p) && p.length === 2 && p.every((x, i) => Number.isFinite(x) && x >= box[i][0] && x <= box[i][1]))) continue;
    points += r.length;
    out.push(r.map(([x, y]) => [x, y]));
  }
  return out;
}

// ---------------------------------------------------------------- Fitted Case Maker
export const CASE_ITEMS = ["aa", "aaa", "9v", "coincell", "pencil", "pen", "marker", "crayon", "glue", "eraser", "ruler", "cards", "sleeved", "dice16", "dice12", "coin", "token", "sd", "microsd", "usb", "phone", "calc", "earbuds", "watch", "screwdriver", "hexkey", "tape", "glasses"];
const EACH = 60, ALL_ITEMS = 600; // of one ready-made item (the dialog's limit), and of all of them together
function readyMade(v) {
  const n = new Map();
  let left = ALL_ITEMS;
  for (const t of Array.isArray(v) ? v.slice(0, 200) : []) {
    if (!isObj(t) || !CASE_ITEMS.includes(t.id) || n.has(t.id) || !(t.n > 0)) continue;
    const k = Math.min(whole(0, 0, EACH)(t.n), left);
    if (k > 0) { n.set(t.id, k); left -= k; }
  }
  return [...n].map(([id, k]) => ({ id, n: k }));
}
const CASE = {
  shape: pick("rounded", "rect", "circle"), style: pick("block", "light"),
  fit: num(0.5, 0, 20), depthMode: pick("share", "set"), depthPct: num(60, 5, 100), depth: len(15),
  cradle: flag(false), cradleStep: num(1, 0.2, 3), floor: len(2), wall: len(6), cupWall: len(1.6), radius: len(6),
  layout: pick("keep", "row"), spacing: len(6), fingers: pick("ends", "none", "sides"), fingerD: len(20),
  auto: flag(true), w: len(120), d: len(80), h: len(30), cols: whole(1, 1, 20), rows: whole(1, 1, 20), divider: len(1.6),
  lid: pick("none", "lip", "magnets", "hinge"), lidT: len(2), lipH: len(4), clear: num(0.25, 0, 5), magnetD: len(6), magnetH: len(3), pinD: len(3), lidShow: pick("beside", "closed"),
  art: pick("none", "text", "shape", "picture"), artText: words("", 40), artFont: font, artShape: pick("star", "heart", "circle", "hexagon"),
  artRings: (v) => { const r = outlines(v, [[-1, 1], [-1, 1]], 200, 20000); return r.length ? r : null; },
  artSize: num(60, 10, 95), artMode: pick("engrave", "raise"), artDepth: num(0.8, 0, 100),
  tpl: readyMade,
};
// items: the design's bodies the case is made for; ids: its other parts; putIn: the items are moved into their pockets
export function cleanFitcase(raw) {
  const from = isObj(raw) ? raw : {};
  const items = Array.isArray(from.items) ? [...new Set(from.items.filter((x) => typeof x === "string" && ID.test(x)))].slice(0, 256) : [];
  return { ...rebuild(CASE, from), items, ids: partIds(from.ids), putIn: from.putIn === true };
}

// ---------------------------------------------------------------- Lamp Maker
const LAMP = {
  style: pick("desk", "table", "small", "floor", "pendant", "ceiling", "clamp"), mount: pick("stand", "clamp", "hang", "ceiling"),
  baseShape: pick("round", "square", "hex", "dome"), baseD: len(140), baseH: len(24), baseWall: len(8), hollow: flag(true), plate: flag(true), plateScrew: pick("tap", "insert", "wood"), feet: flag(true),
  exit: pick("groove", "hole"), exitAngle: angle(180), switchKind: pick("none", "rocker", "round"), switchD: len(12), switchAngle: angle(180),
  baseText: words("", 60), textMode: pick("engrave", "raise"), textFont: font, textSize: len(9), textDepth: len(0.8),
  stemH: len(220), stemPieces: whole(2, 1, 12), stemD: len(26), stemShape: pick("round", "hex", "square"),
  arm: flag(true), armAngle: angle(35), armL: len(180), armPieces: whole(1, 1, 12), headAngle: angle(115), setScrews: flag(true),
  joint: pick("thread", "push"), jointD: len(16), jointP: len(2), jointL: len(12), bore: len(8), offset: num(0.15, 0, 0.6),
  clampGap: len(50), clampReach: len(60), clampW: len(34), tableT: len(25),
  drop: len(400), canopyD: len(120), canopyH: len(26), mountSpacing: len(60), cableD: len(6),
  socket: pick("e26", "e27", "e12", "e14", "gu10", "puck", "strip"), nipple: pick("thread", "plain"), puckD: len(56), puckH: len(10), stripN: whole(4, 2, 12), stripH: len(120), stripCore: len(30),
  shade: pick("dome", "drum", "cone", "bell", "globe", "lantern", "none"), fitting: pick("cap", "spokes"), shadeTop: len(70), shadeBot: len(200), shadeH: len(120), shadeWall: len(1.6), shadeP: len(3), vents: flag(true),
  pattern: pick("none", "dots", "stars", "hearts", "slots"), patternRows: whole(3, 1, 12), patternN: whole(14, 3, 48), holeD: len(10), lanternSides: whole(6, 4, 12),
  show: pick("built", "print"),
};
// a set made by the Lamp or Gameboard Maker also keeps its other parts (ids) and where it stands (M, only when it is a real placement)
function cleanSet(spec, raw) {
  const from = isObj(raw) ? raw : {}, M = placement(from.M);
  return { ...rebuild(spec, from), ids: partIds(from.ids), ...(M && { M }) };
}
export const cleanLamp = (raw) => cleanSet(LAMP, raw);

// ---------------------------------------------------------------- Gameboard Maker
export const BOARD_KINDS = ["grid", "chess", "property", "life", "race", "ships", "four", "faces", "haunted", "trap", "hex"];
export const BOARD_PIECES = ["pawn", "chess", "checker", "disc", "peg", "car", "die", "dicetray", "spinner", "cardholder", "cardtray", "house", "hotel", "coin", "ship", "ramp", "stairs", "cage", "ball", "flip"];
export const BOARD_COLORS = ["cream", "white", "black", "red", "orange", "yellow", "green", "teal", "blue", "navy", "purple", "pink", "brown", "grey", "sky", "lime"];
const tiles = (ok) => table((k, v) => /^(?:0|[1-9]\d{0,3})$/.test(k) && ok(v)); // by tile number
const pieces = (v) => Object.fromEntries(Object.entries(table((k, x) => BOARD_PIECES.includes(k) && Number.isFinite(x) && x >= 0)(v)).map(([k, x]) => [k, whole(0, 0, 120)(x)]));
const BOARD = {
  template: (v) => (v === undefined ? "property" : pick("grid", ...BOARD_KINDS)(v)),
  size: num(400, 80, 2000), size2: num(400, 80, 2000), thick: num(6, 3, 200), corner: num(6, 0, 1000), frame: flag(true), frameH: num(3, 0, 200), frameW: num(6, 0, 200), tileH: num(1, 0.4, 200), gap: num(1, 0, 50), levelH: num(6, 1, 200),
  labels: flag(true), textMode: pick("raise", "engrave"), font, title: words("", 24), fold: pick("none", "two", "four"), magnets: flag(true), magnetD: num(6, 0, 100), magnetH: num(2, 0, 100), offset: num(0.15, 0, 0.5),
  cols: whole(8, 1, 30), rows: whole(8, 1, 30), pegHoles: flag(false), pegD: num(3.6, 0, 100), players: whole(4, 1, 6),
  colors: tiles((v) => BOARD_COLORS.includes(v)), texts: tiles((v) => typeof v === "string" && v.length <= 40), levels: tiles((v) => Number.isFinite(v) && v >= 0 && v <= 10), pegs: tiles((v) => typeof v === "boolean"),
  assets: pieces, show: pick("built", "print"),
};
export const cleanGameboard = (raw) => cleanSet(BOARD, raw);

// ---------------------------------------------------------------- Trophy Maker
const TROPHY = {
  finish: pick("gold", "silver", "bronze", "color"), metalColor: color("#2b7bb9"), baseColor: color("#2a2a2e"), textColor: color("#f4f4f0"),
  baseW: num(80, 30, 400), baseH: num(22, 6, 200), riserH: num(45, 5, 400), topperS: num(55, 15, 400),
  line1: words("CHAMPION", 40), line2: words("Your Name", 40), line3: (v) => words(String(new Date().getFullYear()), 40)(v),
  font, textStyle: pick("raised", "engraved"), led: pick("none", "tealight", "strip", "coin"), motion: pick("fixed", "spin", "swap", "bobble"),
};
// known: TROPHY_IDS of trophy.js ({ toppers, bases, risers }). The lists stay there (over 100 designs), so without them any plain name passes
export function cleanTrophy(raw, known = {}) {
  const from = isObj(raw) ? raw : {};
  const design = (v, d, list) => (typeof v === "string" && (Array.isArray(list) ? list.includes(v) : /^[\w-]{1,32}$/.test(v)) ? v : d);
  return {
    topper: design(from.topper, "star", known.toppers), base: design(from.base, "block", known.bases), riser: design(from.riser, "column", known.risers),
    ...rebuild(TROPHY, from), pic: cleanPicture(from.pic),
  };
}
// a traced picture { loops, W, H } in pixels (up to 360 each way; a trace may lie up to 1 outside), with where it goes, its height in mm and its colour; null when it isn't one
export const PICTURE = { SIDE: 360, LOOPS: 60, POINTS: 6000 };
export function cleanPicture(raw) {
  if (!isObj(raw) || ![raw.W, raw.H].every((v) => Number.isFinite(v) && v >= 1 && v <= PICTURE.SIDE)) return null;
  const { W, H } = raw;
  return {
    loops: outlines(raw.loops, [[-1, W + 1], [-1, H + 1]], PICTURE.LOOPS, PICTURE.POINTS), W, H,
    where: pick("base", "riser", "topper")(raw.where), size: num(20, 4, 300)(raw.size), part: pick("dark", "light")(raw.part), ...(color("")(raw.color) && { color: raw.color }),
  };
}
