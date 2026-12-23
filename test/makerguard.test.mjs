// The saved settings of the big makers (src/makerguard.js) against the makers' own defaults, lists, templates and output, and against damage.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./bridgenode.mjs"; // stand-ins for the page, and where "three" is
import { BOARD_COLORS, BOARD_KINDS, BOARD_PIECES, CASE_ITEMS, cleanFitcase, cleanGameboard, cleanLamp, cleanPicture, cleanTrophy } from "../src/makerguard.js";

const { FIT_DEFAULTS, FIT_ITEMS, FIT_TEMPLATES, FIT_PRESETS, ART_SHAPES } = await import("../src/fitbox.js");
const { LAMP_DEFAULTS, LAMP_STYLES, SOCKETS, SHADES, PATTERNS, PLATE_SCREWS, applyStyle, lampParts } = await import("../src/lampmaker.js");
const { BOARD_DEFAULTS, BOARD_TEMPLATES, ASSETS, PALETTE, applyTemplate, boardParts } = await import("../src/gameboard.js");
const { TROPHY_IDS } = await import("../src/trophy.js");

const EXTRA = { fitcase: { items: [], ids: {}, putIn: false }, set: { ids: {} } };

test("nothing saved gives the maker's own defaults, for anything that isn't settings", () => {
  for (const raw of [undefined, null, 5, "x", [], {}]) {
    assert.deepEqual(cleanFitcase(raw), { ...FIT_DEFAULTS, ...EXTRA.fitcase });
    assert.deepEqual(cleanLamp(raw), { ...LAMP_DEFAULTS, ...EXTRA.set });
    assert.deepEqual(cleanGameboard(raw), { ...BOARD_DEFAULTS, ...EXTRA.set });
    assert.equal(cleanTrophy(raw).topper, "star");
  }
});

test("every choice the makers offer passes unchanged", () => {
  assert.deepEqual(CASE_ITEMS, FIT_ITEMS.map((x) => x[0]));
  assert.deepEqual(BOARD_KINDS, BOARD_TEMPLATES.map((x) => x[0]));
  assert.deepEqual(BOARD_PIECES, ASSETS.map((x) => x[0]));
  assert.deepEqual(BOARD_COLORS, PALETTE.map((x) => x[0]));
  const same = (clean, o, extra) => assert.deepEqual(clean(JSON.parse(JSON.stringify(o))), { ...o, ...extra });
  for (const [, , o] of [...FIT_TEMPLATES, ...FIT_PRESETS]) same(cleanFitcase, { ...FIT_DEFAULTS, ...o }, EXTRA.fitcase);
  for (const [artShape] of ART_SHAPES) same(cleanFitcase, { ...FIT_DEFAULTS, art: "shape", artShape }, EXTRA.fitcase);
  for (const [style] of LAMP_STYLES) same(cleanLamp, applyStyle(LAMP_DEFAULTS, style), EXTRA.set);
  for (const socket of Object.keys(SOCKETS)) same(cleanLamp, { ...LAMP_DEFAULTS, socket }, EXTRA.set);
  for (const plateScrew of Object.keys(PLATE_SCREWS)) same(cleanLamp, { ...LAMP_DEFAULTS, plateScrew }, EXTRA.set);
  for (const [shade] of SHADES) same(cleanLamp, { ...LAMP_DEFAULTS, shade }, EXTRA.set);
  for (const [pattern] of PATTERNS) same(cleanLamp, { ...LAMP_DEFAULTS, pattern }, EXTRA.set);
  for (const [t] of BOARD_TEMPLATES) same(cleanGameboard, { ...applyTemplate(BOARD_DEFAULTS, t), colors: { 0: "red" }, texts: { 3: "GO" }, levels: { 4: 2 }, pegs: { 5: true } }, EXTRA.set);
  for (const topper of TROPHY_IDS.toppers) assert.equal(cleanTrophy({ topper }, TROPHY_IDS).topper, topper);
});

test("damaged settings: numbers clamped, counts whole, lists capped, wrong kinds back to the default, nothing thrown", () => {
  const c = cleanFitcase({ cols: 1e9, rows: 2.6, fit: 200, depthPct: -5, w: 1e300, h: NaN, shape: "constructor", artFont: "Bad Font", artText: "x".repeat(500), cradle: 1, evil: 1,
    tpl: [{ id: "aa", n: 1e9 }, { id: "aa", n: 3 }, { id: "nope", n: 3 }, null, 7, { id: "pen", n: 2.4 }, { id: "cards", n: "9" }], artRings: [[[0, 0], [1, 0], [0, 1]], [[0, 0]], 5, [[0, 0], [9, 0], [0, 1]]],
    items: ["b1", "b1", 5, "a b", "b2"], ids: { lid: "b3", pin: "b3", "tpl:aa:0": "b4", "bad key": "b5", x: 7 }, putIn: "yes" });
  assert.deepEqual([c.cols, c.rows, c.fit, c.depthPct, c.w, c.h, c.shape, c.artFont, c.artText.length, c.cradle, "evil" in c], [20, 3, 20, 5, 1e5, 30, "rounded", "sans", 40, false, false]);
  assert.deepEqual(c.tpl, [{ id: "aa", n: 60 }, { id: "pen", n: 2 }]);
  assert.deepEqual([c.artRings.length, c.items, c.ids, c.putIn], [1, ["b1", "b2"], { lid: "b3", "tpl:aa:0": "b4" }, false]);
  assert.equal(cleanFitcase({ tpl: CASE_ITEMS.map((id) => ({ id, n: 60 })) }).tpl.reduce((n, t) => n + t.n, 0), 600);
  const l = cleanLamp({ stemPieces: 1e12, armPieces: 0, patternN: 1e9, exitAngle: 1e9, socket: "__proto__", ids: JSON.parse('{"__proto__":"b1","shade":"b2"}'), M: Array(16).fill(0) });
  assert.deepEqual([l.stemPieces, l.armPieces, l.patternN, l.exitAngle, l.socket, l.ids, "M" in l], [12, 1, 48, 360, "e26", { shade: "b2" }, false]);
  const turn = [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 10, 20, 0, 1];
  assert.deepEqual(cleanLamp({ M: turn }).M, turn);
  const g = cleanGameboard({ size: 1e9, cols: 1e6, template: "nope", colors: null, texts: { 1: "ok", 2: "x".repeat(41), "-1": "a", 99999: "a" }, levels: { 0: 99, 1: 3 }, pegs: [true], assets: { pawn: 1e9, die: 2.2, evil: 3, coin: "4" } });
  assert.deepEqual([g.size, g.cols, g.template, g.colors, g.texts, g.levels, g.pegs, g.assets], [2000, 30, "grid", {}, { 1: "ok" }, { 1: 3 }, {}, { pawn: 120, die: 2 }]);
  const t = cleanTrophy({ topper: "nope", base: "constructor", riser: 5, finish: "toString", metalColor: "red", topperS: 1e9, line1: 5, pic: { W: 1e9, H: 5, loops: [] } }, TROPHY_IDS);
  assert.deepEqual([t.topper, t.base, t.riser, t.finish, t.metalColor, t.topperS, t.line1, t.pic], ["star", "block", "column", "gold", "#2b7bb9", 400, "CHAMPION", null]);
  assert.equal(cleanPicture({ W: 100, H: 50, loops: Array(500).fill([[0, 0], [100, 0], [0, 50]]) }).loops.length, 60);
});

test("the smallest and largest settings the tables allow still make a lamp and a board", () => {
  for (const size of [-1e9, 1e9]) {
    const all = (d) => Object.fromEntries(Object.entries(d).map(([k, v]) => [k, typeof v === "number" ? size : v]));
    assert.ok(lampParts(cleanLamp(all(LAMP_DEFAULTS))).parts.length < 60);
    for (const [template] of BOARD_TEMPLATES) assert.ok(boardParts(cleanGameboard({ ...all(BOARD_DEFAULTS), template, assets: { pawn: size } })).parts.length < 200);
  }
});
