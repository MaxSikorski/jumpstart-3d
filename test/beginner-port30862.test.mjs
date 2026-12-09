// Review fixes on the port of the JumpStart original 3.0.8.62 (Beginner, Simple, tool search). The strip's categories
// (Basic shapes, More shapes, the ready-made objects) draw only one category's tiles at a time, so anything that clicks a
// basic tile by id must show the Basic shapes first; the Ruler's Esc must not take Esc from a dialog; its scale follows the unit.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { build } from "esbuild";

const root = new URL("../", import.meta.url).pathname, tp = root + "third_party/";
const alias = {
  replicad: tp + "replicad/src/index.ts", "replicad/shape-functions": tp + "replicad/src/shapeFunctions/index.ts",
  "opentype.js": tp + "opentype.js/dist/opentype.module.js", flatbush: tp + "flatbush/index.js", flatqueue: tp + "flatqueue/index.js",
  "manifold-3d": tp + "manifold-3d/index.js", three: tp + "three/build/three.module.js",
};
async function load(file) {
  const { outputFiles: [o] } = await build({ entryPoints: [root + "src/" + file], bundle: true, write: false, format: "esm", platform: "node", logLevel: "silent", alias });
  return import("data:text/javascript;base64," + Buffer.from(o.text).toString("base64"));
}
const src = (f) => readFileSync(root + "src/" + f, "utf8");
const between = (s, a, b) => { const i = s.indexOf(a); assert.ok(i >= 0, "missing: " + a); const j = s.indexOf(b, i + a.length); assert.ok(j >= 0, "missing: " + b); return s.slice(i, j); };

// a tiny element: enough for Simple's More panel code
function node(tag) {
  const n = { tag, dataset: {}, children: [], hidden: false, textContent: "", title: "", type: "",
    append(...k) { n.children.push(...k); }, get lastChild() { return n.children[n.children.length - 1]; },
    querySelector() { return null; } };
  return n;
}
const BASIC = ["box", "cylinder", "sphere", "cone", "pyramid", "wedge", "torus", "tube", "hemisphere", "prism", "text", "star", "heart", "roof", "roundroof", "paraboloid", "gem", "spring", "capsule", "arrow"];

test("B1: Simple's More > Shapes lists the basic shapes even when the strip shows another category", async () => {
  const simple = src("simplemode.js");
  const block = between(simple, "  more.innerHTML = '<input id=\"simple-find\"", '  const ai = group(more, "AI"');
  assert.match(src("beginner.js"), /basicShapes: SHAPES\.map\(\(\[kind\]\) => kind\)/, "Beginner hands out its basic shapes");
  // the strip shows Animals (a saved category): only those tiles are in the DOM at startup
  const animals = ["dog", "cat"].map((k) => ({ id: "dock-shape-" + k, title: "Drag to add: " + k, querySelector: () => ({ textContent: k }) }));
  const document = { querySelectorAll: (s) => (/dock-track/.test(s) ? animals : []), createElement: node };
  const more = node("div"), grid = node("div");
  const group = () => ({ lastChild: grid, querySelector: () => grid });
  const app = { beginner: { basicShapes: BASIC.slice() } };
  const primName = (k) => k.charAt(0).toUpperCase() + k.slice(1);
  Function("document", "more", "group", "app", "primName", block + "\nreturn shapeMatches;")(document, more, group, app, primName);
  const kinds = grid.children.map((b) => b.dataset.shape);
  assert.deepEqual(kinds, BASIC, "the Shapes list comes from Beginner's fixed basic shapes, not the strip's current tiles");
  const box = grid.children[0];
  assert.equal(box.textContent, "Box");
  assert.equal(box.dataset.for, "dock-shape-box");
});

test("B1: a Simple shape button shows the Basic shapes strip first, then adds the shape", () => {
  const simple = src("simplemode.js");
  const fn = between(simple, "  function activate(e) {", "  function toolKeys(e)");
  const calls = [];
  const tiles = new Map(); // the strip shows Animals: no basic tile until showTile draws them
  const tile = (id) => ({ id, click: () => calls.push("click " + id) });
  const app = { sel: [], beginner: { showTile(kind, hole) { calls.push(`showTile ${kind} ${!!hole}`); tiles.set("dock-shape-" + kind, tile("dock-shape-" + kind)); return tiles.get("dock-shape-" + kind); } } };
  const $ = (id) => (id === "dock-objects" ? { click: () => calls.push("click dock-objects") } : tiles.get(id) || null);
  const b = { id: "", dataset: { for: "dock-shape-box", via: "dock-objects", shape: "box" }, closest: () => b };
  const activate = Function("app", "$", "close", "sync", fn + "\nreturn activate;")(app, $, () => {}, () => {});
  activate({ target: { closest: () => b } });
  assert.ok(calls.includes("showTile box false"), "asks Beginner to draw the basic shapes: " + calls.join(", "));
  assert.equal(calls.at(-1), "click dock-shape-box", "then clicks the box tile: " + calls.join(", "));
});

test("B2: tool search's Beginner > Shapes entries show the Basic shapes strip before waiting for the tile", async () => {
  const { initToolSearch } = await load("toolsearch.js");
  const calls = [], tiles = new Map();
  const tileEl = (kind) => ({ kind, style: {}, scrollIntoView() {}, dispatchEvent: (ev) => calls.push(`${ev.key} on ${kind}`) });
  const saved = { document: globalThis.document, window: globalThis.window, setInterval: globalThis.setInterval, KeyboardEvent: globalThis.KeyboardEvent };
  globalThis.document = {
    getElementById: () => null, addEventListener() {}, removeEventListener() {}, dispatchEvent() {}, querySelectorAll: () => [],
    querySelector: (sel) => { const m = /data-kind="([\w-]+)"/.exec(sel); return m && tiles.get(m[1]) || null; },
  };
  globalThis.window = { addEventListener() {} };
  globalThis.setInterval = () => 0;
  globalThis.KeyboardEvent = class { constructor(type, o) { Object.assign(this, { type }, o); } };
  try {
    const app = { mode: "beginner", toast: (t) => calls.push("toast " + t), beginner: { showTile(kind) { calls.push("showTile " + kind); tiles.set(kind, tileEl(kind)); return tiles.get(kind); } } };
    const ts = initToolSearch(app);
    const box = ts.tools().find((t) => t.label === "Box" && t.group === "Beginner › Shapes");
    assert.ok(box, "the index has Box under Beginner › Shapes");
    const t0 = Date.now();
    await box.run();
    assert.ok(calls.includes("showTile box"), calls.join(", "));
    assert.ok(calls.includes("Enter on box"), "the tile got its Enter: " + calls.join(", "));
    assert.ok(!calls.some((c) => c.startsWith("toast")), "no Couldn't find toast");
    assert.ok(Date.now() - t0 < 3000, "found at once");
  } finally { Object.assign(globalThis, saved); }
});

test("B3: the Ruler waiting for its spot leaves Esc to a dialog, a menu or a field", async () => {
  const { escapeIsElsewhere = () => false } = await load("beginner.js"); // (the old code has none: run its rulerTool as it is)
  const beginner = src("beginner.js");
  const fns = between(beginner, "  function rulerTool() {", "  function placeRuler(e) {") + between(beginner, "  function stopPlacing() {", "  function removeRuler() {");
  const { onEscape } = await load("pivot.js");
  const listeners = new Set();
  const window = { addEventListener: (t, h) => listeners.add(h), removeEventListener: (t, h) => listeners.delete(h) };
  const savedWin = globalThis.window, savedDoc = globalThis.document;
  globalThis.window = window; // pivot.js's onEscape uses the global window
  try {
    let dialog = false;
    const doc = { querySelectorAll: () => (dialog ? [{ hidden: false, getClientRects: () => [1] }] : []) };
    globalThis.document = doc;
    const ruler = { placing: false, on: false };
    const vp = { canvas: { style: {} } };
    const run = Function("ruler", "vp", "app", "$", "onEscape", "window", "escapeIsElsewhere", "document", fns + "\nreturn { rulerTool, stopPlacing };")(
      ruler, vp, { toast() {} }, () => null, onEscape, window, escapeIsElsewhere, doc);
    const esc = (target = { closest: () => null }) => { const e = { key: "Escape", target, defaultPrevented: false, stopPropagation() {}, preventDefault() { e.defaultPrevented = true; } }; for (const h of [...listeners]) h(e); return e; };
    run.rulerTool();
    assert.equal(ruler.placing, true);
    dialog = true; // Tutorials opens while the Ruler waits
    let e = esc();
    assert.equal(e.defaultPrevented, false, "the dialog's own Escape runs");
    assert.equal(ruler.placing, true);
    dialog = false;
    e = esc({ closest: (s) => (/input/.test(s) ? {} : null) }); // Escape in Tab's size box
    assert.equal(e.defaultPrevented, false, "the size box's Escape runs");
    e = esc();
    assert.equal(e.defaultPrevented, true);
    assert.equal(ruler.placing, false, "a plain Esc puts the Ruler down");
    assert.equal(listeners.size, 0, "and lets go of Esc");
  } finally { globalThis.window = savedWin; globalThis.document = savedDoc; }
});

test("B4: the Ruler's scale follows the unit", async () => {
  const { rulerMarks } = await load("beginner.js");
  assert.equal(typeof rulerMarks, "function");
  const mm = rulerMarks(100, false);
  assert.deepEqual(mm.labels, [[50, "50 mm"], [100, "100"]]);
  assert.equal(mm.ticks.length, 21);
  assert.deepEqual(mm.ticks.slice(0, 3), [[0, 6], [5, 2], [10, 4]]);
  assert.deepEqual(mm.ticks[10], [50, 6]);
  const inch = rulerMarks(100, true); // 100 mm = 3.94 in
  assert.deepEqual(inch.labels.map((l) => l[1]), ["1 in", "2", "3"]);
  assert.ok(Math.abs(inch.labels[1][0] - 50.8) < 1e-9);
  assert.equal(inch.ticks.length, 16); // 0 to 3.75 in by quarters
  assert.deepEqual(inch.ticks.slice(0, 5).map((t) => t[1]), [6, 2, 4, 2, 6]);
  const beginner = src("beginner.js"), upd = between(beginner, "  function updateRuler() {", "    // the corner: edges or middles");
  assert.match(upd, /const inch = isInch\(\), marks = \{ x: rulerMarks\(Lx, inch\), y: rulerMarks\(Ly, inch\) \}/, "updateRuler draws from rulerMarks in the display unit");
  assert.match(upd, /for \(const \[x, txt\] of marks\.x\.labels\)/, "and labels from it");
  assert.match(upd, /const sig = \[[^\]]*getUnit\(\)/, "a unit change redraws the ruler");
});

test("B5: Multicolor is offered only where each part can keep its colour", async () => {
  const { multiColorable } = await load("beginner.js");
  assert.equal(typeof multiColorable, "function");
  const prim = (kind) => ({ node: { t: "prim", kind, p: {} } });
  const kit = { t: "group", op: "union", multi: true, children: [prim("box"), prim("cylinder")] };
  assert.equal(multiColorable(kit, {}), true);
  assert.equal(multiColorable({ ...kit, children: [prim("box"), { node: { t: "mesh", asset: "a1" } }] }, {}), false, "an imported mesh: Manifold route");
  assert.equal(multiColorable({ ...kit, children: [prim("box"), { node: { t: "group", children: [{ node: { t: "placed", src: { t: "mesh" } } }] } }] }, {}), false, "a mesh deeper in");
  assert.equal(multiColorable({ ...kit, children: [{ node: { t: "prim", kind: "box", mods: [{ t: "bool", tool: { t: "mesh" } }] } }, prim("box")] }, {}), false, "a mesh as a cut tool");
  assert.equal(multiColorable(kit, { indexed: true }), false, "a full-detail (indexed) body draws in one material");
  assert.equal(multiColorable(kit, { noMulticolor: true }), false, "the kernel says this build has no per-part faces");
  assert.equal(multiColorable(kit, null), true, "not built yet: the group itself decides");
  assert.equal(multiColorable({ t: "prim", kind: "box" }, {}), false, "not a group");
  const beginner = src("beginner.js");
  assert.match(beginner, /const canMulti = one && one\.node\.t === "group" && multiColorable\(one\.node, app\.scene\.views\.get\(one\.id\)\?\.data\)/, "the inspector asks multiColorable");
  assert.match(beginner, /if \(one && one\.node\.t === "group" && \(canMulti \|\| one\.node\.multi\)\)/, "and shows the box only then (or while it is ticked)");
});

// Sol review 2: with a toolbar menu open, Escape does exactly one thing. The window's key listeners run in the app's order (the
// toolbar's from initBeginner, escapekey.js's, then the Ruler's once it is armed); app.js's onKey is modelled by its Escape lines
// only (escapeLayer first, nothing from a field or while a dialog is open, else deselect).
test("B6: Escape closes the open toolbar menu first, then puts the waiting Ruler down, and deselects last", async () => {
  const { escapeIsElsewhere } = await load("beginner.js");
  const { initEscapeKey } = await load("escapekey.js");
  const beginner = src("beginner.js");
  const toolbar = between(beginner, "  // ---------------------------------------------------------------- toolbar\n", "  function renderRibbon() {");
  const ruler = between(beginner, "  function rulerTool() {", "  function placeRuler(e) {") + between(beginner, "  function stopPlacing() {", "  function removeRuler() {");
  const listeners = []; // [handler, capture], in the order they were added
  const window = {
    addEventListener: (t, h, cap) => { if (t === "keydown") listeners.push([h, !!cap]); },
    removeEventListener: (t, h, cap) => { const i = listeners.findIndex(([x, c]) => x === h && c === !!cap); if (i >= 0) listeners.splice(i, 1); },
  };
  const els = [];
  let dispatch; // set below, once the app is wired
  const doc = {
    activeElement: null, body: null,
    querySelectorAll: (sel) => sel.split(",").map((s) => s.trim()).flatMap((s) => els.filter((n) => n.isConnected && (s === "." + n.cls || s === "#" + n.id))),
    querySelector: (sel) => (sel === '.bb-dd[aria-expanded="true"]' ? els.find((n) => n.cls === "bb-dd" && n.attrs["aria-expanded"] === "true") || null : doc.querySelectorAll(sel)[0] || null),
    getElementById: (id) => els.find((n) => n.id === id) || null,
  };
  function make(cls, id) {
    const n = { cls, id, hidden: false, isConnected: true, attrs: {}, kids: [], getClientRects: () => (n.hidden ? [] : [1]),
      setAttribute(k, v) { n.attrs[k] = String(v); }, hasAttribute: (k) => k in n.attrs, focus() { doc.activeElement = n; },
      classList: { contains: (c) => c === n.cls }, contains: (x) => x === n || n.kids.includes(x), closest: () => null,
      querySelector: (s) => (s === 'header [aria-label="Close"]' ? n.kids[0] || null : null), querySelectorAll: () => n.kids,
      dispatchEvent: (ev) => dispatch(ev, n) };
    els.push(n);
    return n;
  }
  class Ev {
    constructor(type, o) { Object.assign(this, { type, defaultPrevented: false, stopped: false, stoppedNow: false }, o); }
    preventDefault() { this.defaultPrevented = true; } stopPropagation() { this.stopped = true; } stopImmediatePropagation() { this.stopped = this.stoppedNow = true; }
  }
  const saved = { window: globalThis.window, document: globalThis.document, KeyboardEvent: globalThis.KeyboardEvent };
  Object.assign(globalThis, { window, document: doc, KeyboardEvent: Ev });
  try {
    let selected = ["b1"];
    const app = {};
    const shownModal = () => doc.querySelectorAll(".modal-back").some((n) => !n.hidden);
    const onKey = (e) => { if (app.escapeLayer(e)) return; if (e.target.tagName === "INPUT") return; if (shownModal()) return; if (e.key === "Escape") selected = []; };
    dispatch = (e, target) => {
      e.target = target;
      const run = (cap) => { for (const [h, c] of [...listeners]) { if (c !== cap) continue; h(e); if (e.stoppedNow) return; } };
      run(true); // window, capture
      if (e.stopped) return;
      onKey(e); // document, bubbling
      if (e.stopped) return;
      run(false); // window, bubbling
    };
    const body = make("body", "body"); doc.body = body; doc.activeElement = body;
    const esc = () => { const e = new Ev("keydown", { key: "Escape" }); dispatch(e, doc.activeElement || body); return e; };

    // the app's order: initBeginner (the toolbar), then initEscapeKey
    const closeMenus = Function("addEventListener", "document", toolbar + "\nreturn closeMenus;")(window.addEventListener, doc);
    app.escapeLayer = initEscapeKey(app);
    const opener = make("bb-dd", "bb-dd-more"), menu = make("bb-menu", "bb-dd-more-menu");
    const r = { placing: false, on: false }, vp = { canvas: { style: {} } };
    const tools = Function("ruler", "vp", "app", "$", "window", "escapeIsElsewhere", "document", ruler + "\nreturn { rulerTool, stopPlacing };")(
      r, vp, { toast() {} }, () => null, window, escapeIsElsewhere, doc);
    tools.rulerTool(); // the Ruler waits for its spot
    const openMenu = () => { menu.hidden = false; opener.setAttribute("aria-expanded", "true"); opener.focus(); };
    openMenu();

    esc();
    assert.equal(menu.hidden, true, "1st Esc closes the menu");
    assert.equal(opener.attrs["aria-expanded"], "false");
    assert.deepEqual(selected, ["b1"], "1st Esc does not deselect the body");
    assert.equal(r.placing, true, "1st Esc leaves the Ruler waiting");
    esc();
    assert.equal(r.placing, false, "2nd Esc puts the Ruler down");
    assert.deepEqual(selected, ["b1"], "2nd Esc keeps the selection");
    esc();
    assert.deepEqual(selected, [], "3rd Esc deselects");

    // a dialog over the open menu takes the Esc first; the menu waits for the next one
    selected = ["b1"]; openMenu();
    const dialog = make("modal-back", "dlg"), close = make("x", "dlg-x");
    close.click = () => { dialog.hidden = true; };
    dialog.kids.push(close);
    esc();
    assert.equal(dialog.hidden, true, "the dialog in front closes");
    assert.equal(menu.hidden, false, "the menu behind it stays open");
    assert.deepEqual(selected, ["b1"]);
    esc();
    assert.equal(menu.hidden, true, "the next Esc closes the menu");
    assert.deepEqual(selected, ["b1"]);

    // a field being typed in (tool search, Tab's size box) keeps its own Escape; the menu waits
    openMenu();
    const field = make("field", "ts-input"); field.tagName = "INPUT"; field.closest = () => field; field.focus();
    esc();
    assert.equal(menu.hidden, false, "Esc in a field is the field's");
    field.hidden = true; opener.focus();
    esc();
    assert.equal(menu.hidden, true);
    assert.deepEqual(selected, ["b1"]);
    assert.equal(typeof closeMenus, "function");
  } finally { Object.assign(globalThis, saved); }
});
