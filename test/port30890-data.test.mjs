// Saved work and untrusted files with what the JumpStart original 3.0.8.90 brought (fonts of your own, makers, pieces, storage, live mirrors kept as
// copies, folders in folders): src/meshstore.js, store.js, scene.js, ops.js, replacebody.js, projects.js and sharelink.js, in Node without engine or page.
import assert from "node:assert/strict";
import { test } from "node:test";
import { bridge } from "./bridgenode.mjs"; // stand-ins for the page, and where "three" is

const { clipAssets, pasteAssets, pruneAssets, splitMeshDoc, tooManyCopies } = await import("../src/meshstore.js");
const { store, newDoc, resolveNode, bodyKey, freezeNode, regionsFor, findBody } = await import("../src/store.js");
const { SceneSync } = await import("../src/scene.js");
const { registerFont, FONT_DATA } = await import("../src/fonts.js");
const ops = await import("../src/ops.js");
const { replaceBodyNode } = await import("../src/replacebody.js");
const { initProjects } = await import("../src/projects.js");
const { LIMITS, ShareError, makeLink, readFragment, validateEnvelope } = await import("../src/sharelink.js");
const { lampParts, LAMP_DEFAULTS, LAMP_STYLES, SHADES, applyStyle } = await import("../src/lampmaker.js");
const { boardParts, applyTemplate, BOARD_DEFAULTS, BOARD_TEMPLATES } = await import("../src/gameboard.js");
const { fitCase, itemShadows, templateMesh, FIT_DEFAULTS, FIT_TEMPLATES } = await import("../src/fitbox.js");
const { buildTrophy, TROPHY_IDS } = await import("../src/trophy.js");
const { cleanTrophy } = await import("../src/makerguard.js");

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const boxNode = (mods = []) => ({ t: "prim", kind: "box", p: { w: 10, d: 10, h: 10 }, mods });
const body = (id, node = boxNode(), extra = {}) => ({ id, name: id, seq: 1, color: "#888888", hole: false, hidden: false, m: I.slice(), node, ...extra });
const design = (bodies, extra = {}) => ({ ...newDoc("t", "advanced"), bodies, ...extra });
const mirror = (srcBody) => ({ t: "mirror", srcBody, plane: { o: [0, 0, 0], n: [1, 0, 0] }, mods: [] });
const plane = { o: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1] };
// b1 is two mirrors of b0, b2 two mirrors of b1, ...
const doubling = (n) => [body("b0"), ...Array.from({ length: n }, (_, i) => body("b" + (i + 1), { t: "group", children: [{ node: mirror("b" + i), m: I, hole: false }, { node: mirror("b" + i), m: I, hole: false }], mods: [] }))];

test("a font of your own stays with the design while anything names it", () => {
  const key = "user-abc123", asset = { kind: "font", name: "Mine", data: "AAEAAA==" }, id = "font:" + key;
  const text = { t: "prim", kind: "text", p: { text: "A", size: 10, h: 2, font: key }, mods: [] };
  const uses = [
    { bodies: [body("a", text)] }, { bodies: [body("a", boxNode([{ id: "m", t: "emboss", font: key }]))] }, { bodies: [body("a", { t: "embossed", src: boxNode(), items: [{ str: "A", font: key }] })] },
    { bodies: [body("a", boxNode(), { fitcase: { artFont: key } })] }, { bodies: [body("a", boxNode(), { lamp: { textFont: key } })] }, { bodies: [body("a", boxNode(), { gameboard: { font: key } })] },
    { bodies: [], sketches: [{ id: "s", plane, pts: [], ents: [{ id: "e", t: "text", p: "p", str: "A", font: key }] }] },
  ];
  for (const use of uses) {
    const doc = design([], { ...use, assets: { [id]: asset } });
    assert.deepEqual(pruneAssets(doc).assets, { [id]: asset });
    assert.deepEqual(splitMeshDoc(doc).doc.assets, { [id]: asset }); // the browser's own save
  }
  const other = design([body("a", text)], { assets: { "font:user-other1": asset, m1: { kind: "mesh", data: "AAAA" } } });
  assert.deepEqual(pruneAssets(other).assets, {});
});

test("mirrors of mirrors that double: the body is marked with a plain error, at once", () => {
  const doc = design(doubling(40)), start = performance.now();
  const over = tooManyCopies(doc);
  assert.ok(over.has("b40") && !over.has("b0") && !over.has("b8"));
  for (const make of [() => resolveNode(doc.bodies[40].node, doc), () => freezeNode(doc.bodies[40].node, doc)]) assert.throws(make, (e) => e.tooMany && /too many times/.test(e.message));
  const kernel = { assets: new Map(), quality: 1, has: () => false, hasAsset: () => false, addAsset() {}, dropAsset() {}, prune() {}, request(list) { this.asked = list; }, clearAssetCaches() {} };
  const scene = { views: new Map(), errors: new Map(), refresh() {}, syncSketches() {}, syncPlanes() {}, kernel };
  SceneSync.prototype.sync.call(scene, doc);
  assert.match(scene.errors.get("b40"), /too many times/);
  assert.equal(scene.errors.has("b8"), false);
  assert.ok(kernel.asked.some((x) => x.id === "b8") && !kernel.asked.some((x) => x.id === "b40"));
  assert.ok(performance.now() - start < 3000, "took " + (performance.now() - start) + " ms");
  // Delete still works, and leaves the body it could not freeze as it was
  store.load(design(doubling(40)));
  ops.deleteBodies(["b39"]);
  assert.equal(store.doc.bodies.length, 40);
});

test("patterns inside patterns, big outlines, long recipes and loops are counted too; ordinary mirrors are not touched", () => {
  let node = boxNode();
  for (let i = 0; i < 20; i++) node = boxNode([{ id: "x", t: "bool", op: "join", tool: node }, { id: "p", t: "pattern", what: "feats", feats: ["x", "x", "x"] }]);
  const nested = design([body("a", node)]);
  assert.ok(tooManyCopies(nested).has("a"));
  assert.throws(() => resolveNode(node, nested), /too many times/);
  // few shapes, but each copy writes out a long recipe or a long outline
  const long = doubling(12); long[0].node = boxNode([{ id: "e", t: "facepat", poly: Array(50000).fill(1.5) }]);
  assert.ok(tooManyCopies(design(long)).has("b12"));
  const line = Array.from({ length: 5000 }, () => ({ t: "line", a: [0, 0], b: [1, 1] })), outlined = doubling(12);
  outlined[0].node = { t: "extrude", regions: [{ outer: line }], plane, dist: 1, mods: [] };
  assert.throws(() => resolveNode(outlined[12].node, design(outlined)), /too many times/);
  // a length that is no number cannot switch the limit off
  outlined[0].node.regions = [{ outer: { length: "x" }, holes: { length: "x" } }];
  assert.ok(tooManyCopies(design(doubling(40).map((b, i) => (i ? b : outlined[0])))).has("b40"));
  const loop = design([body("a", mirror("b")), body("b", mirror("a")), body("c", mirror("c"))]);
  assert.equal(tooManyCopies(loop).size, 0);
  assert.doesNotThrow(() => loop.bodies.forEach((b) => bodyKey(resolveNode(b.node, loop), loop)));
  const plain = design([body("a"), ...Array.from({ length: 500 }, (_, i) => body("m" + i, mirror("a")))]);
  assert.equal(tooManyCopies(plain).size, 0);
});

test("folders in a loop, or in one that is gone, come back to the top when a design opens", () => {
  const f = (id, parent) => ({ id, name: id, open: true, ...(parent && { parent }) });
  store.load(design([body("a", boxNode(), { folder: "x" })], { folders: [f("x", "y"), f("y", "x"), f("self", "self"), f("lost", "gone"), f("top"), f("in", "top"), null] }));
  const parent = Object.fromEntries(store.doc.folders.map((x) => [x.id, x.parent]));
  assert.deepEqual(parent, { x: undefined, y: "x", self: undefined, lost: undefined, top: undefined, in: "top" });
  assert.equal(ops.folderChain(store.doc, "y").length, 2);
  store.load(design([], { folders: Array.from({ length: 500 }, (_, i) => f("f" + i, i && "f" + (i - 1))) }));
  assert.ok(store.doc.folders.every((x) => ops.folderChain(store.doc, x.id).length <= 66));
});

test("a sketch's words are outlined again when their font arrives", () => {
  const sk = { id: "s", plane, pts: [{ id: "p", x: 0, y: 0 }], ents: [{ id: "e", t: "text", p: "p", str: "Wi", size: 10, font: "user-later1" }] };
  const before = regionsFor(sk);
  assert.equal(regionsFor(sk), before);
  registerFont("user-later1", FONT_DATA.mono, "Later", "Yours");
  const after = regionsFor(sk);
  assert.notEqual(after, before);
  assert.notEqual(after[0].area, before[0].area);
});

test("only a font of your own goes to the engine from a file", () => {
  const sent = [], font = () => ({ kind: "font", name: "x", data: "AAEAAA==" });
  const kernel = { assets: new Map(), quality: 1, has: () => true, hasAsset: (id) => kernel.assets.has(id), addAsset: (id, kind) => { sent.push(id); kernel.assets.set(id, { kind }); }, dropAsset() {}, prune() {}, request() {}, clearAssetCaches() {} };
  SceneSync.prototype.sync.call({ sync() {}, views: new Map(), errors: new Map(), refresh() {}, syncSketches() {}, syncPlanes() {}, kernel },
    design([], { assets: { "font:sans": font(), "font:bangers": font(), "font:constructor": font(), bangers: font(), "font:user-abc123": font() } }));
  assert.deepEqual(sent, ["font:user-abc123"]);
});

for (const [main, part] of [["fitcase", "fitPart"], ["lamp", "lampPart"], ["gameboard", "gameboardPart"]]) test(`${main}: copies name the copies, and Replace takes a body out of its set`, () => {
  const set = () => store.load(design([body("a", boxNode(), { [main]: { ids: { one: "b", two: "c" }, ...(main === "fitcase" && { items: ["i"], putIn: true }) } }), body("b", boxNode(), { [part]: "a" }), body("c", boxNode(), { [part]: "a" }), body("i")]));
  const get = (id) => findBody(store.doc, id);
  set();
  const [a, b, c] = ops.duplicateBodies(["a", "b", "c"]);
  assert.deepEqual([get(a)[main].ids, get(b)[part], get(c)[part]], [{ one: b, two: c }, a, a]);
  assert.deepEqual([get("a")[main].ids, get("b")[part]], [{ one: "b", two: "c" }, "a"]);
  if (main === "fitcase") assert.deepEqual([get(a)[main].items, get(a)[main].putIn, get("a")[main].putIn], [["i"], false, true]); // the item was not copied: it stays where it is
  set();
  const [some] = ops.duplicateBodies(["a", "b"]);
  assert.deepEqual(Object.keys(get(some)[main].ids), ["one"]);
  const [alone] = ops.duplicateBodies(["b"]);
  assert.equal(part in get(alone), false);
  if (main === "fitcase") { const [x, , , i] = ops.duplicateBodies(["a", "b", "c", "i"]); assert.deepEqual([get(x)[main].items, get(x)[main].putIn], [[i], true]); }
  set();
  store.update((d) => { replaceBodyNode(d, d.bodies[1], boxNode()); });
  assert.deepEqual([get("a")[main].ids, part in get("b"), get("c")[part]], [{ two: "c" }, false, "a"]);
  store.update((d) => { replaceBodyNode(d, d.bodies[0], boxNode()); });
  assert.deepEqual([main in get("a"), part in get("c")], [false, false]);
});

// ------------------------------------------------------------------ opening and exporting
function projects(t, step) {
  const make = () => ({ nodeType: 1, style: {}, dataset: {}, events: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, addEventListener(type, f) { this.events[type] = f; }, append() {}, prepend() {}, querySelector: (s) => (s === "small" ? { textContent: "" } : null), querySelectorAll: () => [], remove() {}, focus() {}, click() {} });
  const ids = new Map(), page = make();
  t.mock.property(globalThis, "window", make());
  t.mock.property(globalThis, "document", { ...make(), body: page, createElement: make, createTextNode: (text) => ({ nodeType: 3, text }), getElementById: (id) => { if (!ids.has(id)) ids.set(id, make()); return ids.get(id); } });
  t.mock.method(globalThis, "setInterval", () => 0);
  const timeout = setTimeout;
  t.mock.method(globalThis, "setTimeout", (fn, ms) => timeout(fn, ms).unref());
  const { app, toasts } = bridge();
  app.scene.busy = () => false;
  app.kernel = { queue: new Map(), step };
  app.projects = initProjects(app);
  return { app, toasts, said: () => toasts.map(([m]) => m).join("\n"), el: (id) => ids.get(id) };
}
const realTimeout = setTimeout; // the page stand-in below unrefs its timers, and Node 22 cancels a test that waits on nothing else
const settle = () => new Promise((r) => realTimeout(r, 30));

test("a project file whose bodies are not well formed is refused before anything loads", async (t) => {
  const { said, el } = projects(t);
  globalThis.FileReader = class { readAsText(f) { this.result = f.text; this.onload(); } };
  t.after(() => { delete globalThis.FileReader; });
  store.load(design([body("mine")]));
  const open = async (doc) => { el("file-import").onchange({ target: { files: [{ name: "x.json", text: JSON.stringify({ app: "jumpstart-3d", version: 1, doc }) }] } }); await settle(); };
  for (const bodies of [[null], [body("a"), body("a")], [body("a", null)], [{ ...body("a"), m: [1] }]]) {
    await open(design(bodies));
    assert.equal(store.doc.bodies[0].id, "mine");
  }
  assert.match(said(), /isn't well formed: body 1/);
  await open(design([body("a"), body("b")]));
  assert.deepEqual(store.doc.bodies.map((b) => b.id), ["a", "b"]);
});

test("STEP says how many bodies are not in the file, and one unreadable body does not stop the rest", async (t) => {
  let reply = () => new ArrayBuffer(8);
  const calls = [], { said, toasts, el } = projects(t, async (bodies) => { calls.push(bodies); return reply(); });
  const run = async () => { toasts.length = 0; calls.length = 0; await el("menu-export").events.click({ target: { closest: () => ({ dataset: { act: "step" } }) } }); await settle(); return said(); };
  store.load(design([body("a"), body("b")]));
  assert.doesNotMatch(await run(), /could not be built/); // a reply without failed: as before
  assert.deepEqual(calls[0].map((b) => b.id), ["a", "b"]);
  reply = () => Object.assign(new ArrayBuffer(8), { failed: ["b"] });
  assert.match(await run(), /1 body could not be built and is not in this file/);
  reply = () => ({ data: new ArrayBuffer(8), failed: ["a", "b"] });
  assert.match(await run(), /2 bodies could not be built and are not in this file/);
  reply = () => new ArrayBuffer(8);
  store.load(design(doubling(16)));
  const text = await run();
  assert.match(text, /\d+ bod(y|ies) could not be built/);
  assert.ok(calls[0].some((b) => b.id === "b0") && !calls[0].some((b) => b.id === "b16"));
});

// ------------------------------------------------------------------ share links
const env = (doc) => ({ app: "jumpstart-3d", version: 1, doc: JSON.parse(JSON.stringify(doc)) });
const check = (doc) => validateEnvelope(env(doc));
const refused = (doc, kind, re) => assert.throws(() => check(doc), (e) => e instanceof ShareError && (!kind || e.kind === kind) && (!re || re.test(e.message)), JSON.stringify(doc.bodies).slice(0, 300));
const shape = (node, extra) => design([body("a", node, extra)]);

test("every part the makers make passes a link's checks, with its settings", () => {
  const set = (parts, main, part, o) => {
    const bodies = parts.map((p, i) => body("p" + i, p.node, i ? { [part]: "p0" } : {}));
    bodies[0][main] = { ...o, ids: Object.fromEntries(parts.slice(1).map((p, i) => [p.key, "p" + (i + 1)])) };
    const d = design(bodies), out = check(d);
    assert.deepEqual(out, JSON.parse(JSON.stringify(d)));
  };
  for (const [style] of LAMP_STYLES) { const o = applyStyle(LAMP_DEFAULTS, style); set(lampParts(o).parts, "lamp", "lampPart", o); }
  for (const [shade] of SHADES) for (const fitting of ["cap", "spokes"]) { const o = { ...LAMP_DEFAULTS, shade, fitting, pattern: "stars" }; set(lampParts(o).parts, "lamp", "lampPart", o); }
  for (const [t] of BOARD_TEMPLATES) { const o = applyTemplate(BOARD_DEFAULTS, t); set(boardParts(o).parts, "gameboard", "gameboardPart", o); }
  for (const [, , t] of FIT_TEMPLATES) {
    const o = { ...FIT_DEFAULTS, ...t }, list = [];
    for (const x of o.tpl) for (let k = 0; k < Math.min(2, x.n); k++) list.push({ id: `tpl:${x.id}:${k}`, name: x.id, tpl: x.id, ...templateMesh(x.id) });
    set(fitCase(list.length ? itemShadows(list) : [], o).parts, "fitcase", "fitPart", { ...o, items: [], putIn: false });
  }
  for (const [i, topper] of TROPHY_IDS.toppers.entries()) {
    const o = cleanTrophy({ topper, base: TROPHY_IDS.bases[i % TROPHY_IDS.bases.length], riser: TROPHY_IDS.risers[i % TROPHY_IDS.risers.length], textStyle: i % 2 ? "raised" : "engraved", led: ["none", "tealight", "strip", "coin"][i % 4], motion: ["fixed", "spin", "swap", "bobble"][i % 4],
      pic: { W: 100, H: 100, loops: [[[0, 0], [100, 0], [50, 100]]] } }, TROPHY_IDS);
    check(design(buildTrophy(o).bodies.map((b, k) => body("t" + k, b.node || { t: "group", multi: !!b.multi, connect: !!b.connect, children: b.kids, mods: b.mods || [] }))));
  }
});

test("storage and raised words: a copy of a shape, its settings in range; nothing that follows a body or a sketch", () => {
  const storage = (extra) => shape({ t: "storage", src: boxNode(), p: { style: "drawers", n: 3, wall: 2.4, floor: 2, clear: 0.3, lip: 5, lid: true, finger: true, side: "left", pull: "knob", rot: [0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1] }, idx: 2, mods: [], ...extra }, { storageOf: "gone" });
  assert.equal("storageOf" in check(storage()).bodies[0], false); // the shape it came from was deleted
  // a sketched shape as the engine reads it: several outlines, words, a curve, a turn round a line
  const bez = [{ t: "bez", a: [0, 0], b: [10, 0], spans: [[[0, 0], [2, 8], [8, 8], [10, 0]]] }, { t: "line", a: [10, 0], b: [0, 0] }], square = (x) => [[x, 0], [x + 5, 0], [x + 5, 5], [x, 5]].map((a, i, p) => ({ t: "line", a, b: p[(i + 1) % 4] }));
  check(storage({ src: { t: "extrude", regions: [{ outer: bez, holes: [] }, { outer: square(20) }, { text: { str: "A", size: 5, x: 0, y: 0, angle: 0, font: "sans" } }], plane, dist: 5, mode: "one", mods: [] } }));
  check(storage({ src: { t: "revolve", regions: [{ outer: square(20) }], plane, axis: { a: [0, 0], b: [0, 1] }, angle: 360, mods: [] } }));
  const p = (o) => storage({ p: o });
  for (const o of [{ style: "boxes" }, { n: 11 }, { n: 1.5 }, { n: 0 }, { wall: 0 }, { floor: 101 }, { clear: 0 }, { lip: "5" }, { lid: 1 }, { side: "up" }, { pull: "rope" }, { rot: I.slice(0, 15) }, { rot: I.map((v) => v * 2) }, { rot: I.with(12, 5) }, { rot: I.with(0, -1) }, 5, null]) refused(p(o), "damaged");
  refused(p({ evil: 1 }), "unsupported");
  for (const idx of [-1, 11, 0.5, "1", undefined]) refused(storage({ idx }), "damaged");
  for (const src of [undefined, null, 5, "x", {}, mirror("a"), { t: "extrude", sketch: "s1", profiles: [], dist: 5 }]) refused(storage({ src }));
  refused(shape(boxNode(), { storageOf: 5 }), "damaged");
  refused(shape({ ...boxNode(), idx: 1 }), "damaged"); refused(shape({ ...boxNode(), items: [] }), "damaged");

  const item = { str: "HI", size: 8, font: "sans", depth: 1.2, p: [0, -10, 5], n: [0, -1, 0], x: [1, 0, 0] };
  const words = (o, n = 1) => shape({ t: "embossed", src: boxNode(), items: Array(n).fill({ ...item, ...o }), mods: [] });
  const pic = (o) => ({ pic: { W: 100, H: 50, loops: [[[0, 0], [100, 0], [50, 50]]], ...o } });
  check(words()); check(words({ str: "", ...pic() })); check(words({}, LIMITS.EMBOSSED));
  for (const o of [{ str: 5 }, { str: "x".repeat(201) }, { size: 0 }, { size: -1 }, { depth: 0 }, { depth: 101 }, { p: [0, 0] }, { n: [0, 0, 0] }, { x: [0, 1, 0] }, { x: [0, 0, 0] }, { font: "Bad Font" }, { font: 5 },
    pic({ W: 0 }), pic({ H: 361 }), pic({ loops: [[[0, 0], [1, 1]]] }), pic({ loops: [[[0, 0], [102, 0], [0, 1]]] }), pic({ loops: Array(61).fill([[0, 0], [1, 0], [0, 1]]) }), pic({ loops: [Array(6001).fill([1, 1])] }), { pic: null }]) refused(words(o), "damaged");
  refused(words({ kind: "cylinder" }), "unsupported");
  refused(words({}, 0), "damaged"); refused(words({}, LIMITS.EMBOSSED + 1), "damaged");
});

test("separated pieces: both forms, volumes over 100,000 mm³, and the list's rules", () => {
  const all = [{ c: [-26, 0, 0], v: 250000 }, { c: [26, 0, 0], v: 4750 }];
  const piece = (o) => shape(boxNode([{ id: "m", seq: 1, t: "piece", c: [26, 0, 0], v: 4750, ...o }]));
  check(piece()); check(piece({ all, i: 1 })); check(piece({ v: 250000, all, i: 0 })); check(piece({ n: 2 }));
  for (const o of [{ c: [0, 0] }, { c: undefined }, { c: [0, 0, "0"] }, { v: 0 }, { v: -1 }, { v: undefined }, { all }, { i: 0 }, { all, i: 2 }, { all, i: -1 }, { all, i: 0.5 }, { all: [], i: 0 }, { all: 5, i: 0 }, { all: [{ c: [0, 0, 0], v: 0 }], i: 0 },
    { all: Array(LIMITS.PIECES + 1).fill(all[0]), i: 0 }, { n: 0 }, { n: 1e4 }]) refused(piece(o), "damaged");
  refused(piece({ all: [{ ...all[0], x: 1 }], i: 0 }), "unsupported");
  refused(piece({ c: [2e5, 0, 0] }), "toolarge");
  refused(shape(boxNode([{ id: "m", seq: 1, t: "fillet", r: 1, edges: [], all, i: 0 }])), "unsupported");
});

test("paper honeycomb, bridged groups and a thread's radius stay in range", () => {
  const comb = (o) => shape(boxNode([{ id: "m", seq: 1, t: "honeycomb", style: "paper", axis: "z", cell: 10, wall: 0.8, stretch: 100, spin: 0, core: 0, centerH: 50, spine: 0, base: 0, sheets: 32, fold: 0, open: 100, smooth: 10, ...o }]));
  check(comb());
  for (const o of [{ style: "wax" }, { axis: "w" }, { cell: 0 }, { cell: "10" }, { wall: 0 }, { stretch: 10 }, { spin: 1000 }, { core: -1 }, { centerH: 101 }, { sheets: 1e4 }, { sheets: 7.5 }, { fold: -1 }, { open: 0 }, { smooth: 1000 }, { base: null }]) refused(comb(o), "damaged");
  const group = (n, o) => shape({ t: "group", children: Array.from({ length: n }, () => ({ node: boxNode(), m: I, hole: false })), mods: [], ...o });
  check(group(LIMITS.CONNECT, { connect: true, op: "compound" })); check(group(LIMITS.CONNECT + 1, { connect: false }));
  refused(group(LIMITS.CONNECT + 1, { connect: true }), "toolarge", /project file/); refused(group(2, { connect: 1 }), "damaged"); refused(shape({ ...boxNode(), connect: true }), "damaged"); refused(group(2, { op: "explode" }), "damaged");
  const thread = (r) => shape(boxNode([{ id: "m", seq: 1, t: "thread", face: { c: [0, 0, 5], t: "CYLINDRE", r }, pitch: 2, length: 0, flip: false, left: false, clear: 0.15 }]));
  check(thread(8)); for (const r of [0, -1, "8", null]) refused(thread(r), "damaged");
});

test("revolve axis options, and a revolve that carries its outline", () => {
  const sketch = { id: "s1", name: "s", seq: 1, plane, pts: [{ id: "p1", x: 5, y: 0 }], ents: [{ id: "c1", t: "circle", c: "p1", r: 2 }], cons: [] };
  const turn = (o) => design([body("a", { t: "revolve", sketch: "s1", profiles: [], axis: "Y", angle: 360, mods: [], ...o })], { sketches: [sketch] });
  for (const o of [{}, { axisAt: "side1", axisGap: 3 }, { axisAt: "world" }, { axis: "A", axisAngle: -45 }, { axis: "E", axisEdge: { a: [0, 0, 0], b: [0, 5, 0] } }, { axisEdge: null }]) check(turn(o));
  for (const o of [{ axisAt: "middle" }, { axisGap: -1 }, { axisGap: 10001 }, { axisAngle: 361 }, { axis: "E" }, { axis: 5 }, { axis: "E", axisEdge: {} }, { axis: "E", axisEdge: { a: [0, 0, 0], b: [0, 0, 0] } }, { axis: "E", axisEdge: { a: [0, 0], b: [0, 1, 0] } }]) refused(turn(o), "damaged");
  refused(shape({ ...boxNode(), axisAt: "side1" }), "damaged");
  const ring = (o) => shape({ t: "revolve", regions: [{ outer: [{ t: "circle", c: [10, 0], r: 2 }] }], plane, axisWorld: { o: [0, 0, 0], d: [0, 1, 0] }, angle: 360, mods: [], ...o });
  check(ring());
  for (const o of [{ axisWorld: { o: [0, 0, 0], d: [0, 0, 0] } }, { axisWorld: { o: [0, 0, 0] } }, { axisWorld: undefined }, { axisWorld: 5 }, { angle: 361 }, { angle: "360" }, { regions: [] }, { plane: undefined }]) refused(ring(o), "damaged");
});

test("maker settings in a link are rebuilt; references that don't agree both ways are dropped", () => {
  const d = design([body("a", boxNode(), { lamp: { stemPieces: 5e4, evil: 1, ids: { shade: "b", stem: "c", x: "gone", self: "a" } } }), body("b", boxNode(), { lampPart: "a", lampGen: 2 }), body("c"), body("e", boxNode(), { lampPart: "a" }), body("f", boxNode(), { fitPart: "gone" }),
    body("g", boxNode(), { fitcase: { items: ["c", "gone", "g"], ids: {} } })]);
  const [a, b, , e, f, g] = check(d).bodies;
  assert.deepEqual([a.lamp.stemPieces, "evil" in a.lamp, a.lamp.ids, b.lampPart, "lampPart" in e, "fitPart" in f, g.fitcase.items], [12, false, { shade: "b" }, "a", false, false, ["c"]]);
  for (const extra of [{ lamp: 5 }, { gameboard: [] }, { fitcase: null }, { lampPart: 5 }, { gbGen: -1 }, { lampGen: 1e5 }, { lampGen: 1.5 }]) refused(shape(boxNode(), extra));
});

test("your own fonts and the Chat Builder's messages never travel in a link", async () => {
  const text = (font) => ({ t: "prim", kind: "text", p: { text: "A", size: 10, h: 2, font }, mods: [] });
  const mine = shape(text("user-abc123")); mine.assets = { "font:user-abc123": { kind: "font", name: "Mine", data: "AAEAAA==" } };
  const link = await makeLink(mine, "http://x/");
  assert.deepEqual([link.ok, link.reason], [false, "unsupported"]);
  assert.match(link.message, /a font of your own.*Use a project file/);
  refused(shape(text("user-abc123")), "unsupported", /font of your own/); // without its data too: the letters would change
  refused(shape(text({ bad: 1 })), "damaged", /font name/); // a font that is no name at all
  refused(shape(boxNode(), { lamp: { textFont: "user-abc123" } }), "unsupported");
  for (const font of ["constructor()", "x".repeat(33), "", 5]) refused(shape(text(font)), "damaged");
  const chat = { ...shape(text("bangers")), chatBuilder: { v: 1, msgs: [{ r: "u", t: "secret" }] } };
  refused(chat, "unsupported", /chatBuilder/);
  const ok = await makeLink(chat, "http://x/");
  assert.equal(ok.ok, true, ok.message);
  assert.equal("chatBuilder" in (await readFragment(ok.url.split("#")[1])), false);
  assert.ok(chat.chatBuilder); // the open design keeps it
});

test("a link that doubles its bodies is refused at once", () => {
  const start = performance.now();
  refused(design(doubling(40)), "toolarge", /repeats its bodies/);
  assert.ok(performance.now() - start < 2000);
  check(design(doubling(8)));
});

test("copied text brings its own font into another design", () => {
  const font = { kind: "font", name: "Mine", data: "AAEAAA==" }, text = { id: "a", node: { t: "prim", kind: "text", p: { text: "Hi", font: "user-abc123" }, mods: [] } };
  const clip = clipAssets([text], { assets: { "font:user-abc123": font, "font:user-zzz999": font } });
  assert.deepEqual(clip.map(([id]) => id), ["font:user-abc123"]); // only what it uses
  const other = { bodies: [] };
  pasteAssets(other, clip);
  assert.equal(other.assets["font:user-abc123"], font);
  const kept = { assets: { "font:user-abc123": "already here" } };
  pasteAssets(kept, clip);
  assert.equal(kept.assets["font:user-abc123"], "already here");
  pasteAssets(other, undefined); // nothing copied with the bodies
});

test("deleting a maker's main body leaves ordinary bodies; Undo gives the set back", () => {
  const box = (id, x = {}) => ({ id, name: id, seq: 1, color: "#888888", m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], node: { t: "prim", kind: "box", p: { w: 5, d: 5, h: 5 }, mods: [] }, ...x });
  store.load({ ...newDoc("Lamp"), bodies: [box("main", { lamp: { ids: { shade: "shade" } } }), box("shade", { lampPart: "main" })] });
  ops.deleteBodies(["main"]);
  assert.equal(findBody(store.doc, "shade").lampPart, undefined);
  store.undo();
  assert.equal(findBody(store.doc, "shade").lampPart, "main");
});
