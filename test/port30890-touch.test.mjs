// The JumpStart original 3.0.8.90 port, fingers and words (Node, no browser): pinching a sketch, a double tap that ends a chain, the phone's
// status bar, and which part the Chat Builder makes. The real sketcher and the real pointer code run on a stand-in canvas: 1 px = 0.25 mm.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
await import("./bridgenode.mjs"); // module hooks and browser stand-ins
registerHooks({ load: (url, ctx, next) => (/\.(html|txt)$|\/fonts_more\.js$/.test(url) ? { format: "module", source: 'export default "";', shortCircuit: true } : next(url, ctx)) });
const THREE = await import("three");
const { store, newDoc, findSketch } = await import("../src/store.js");
const { Viewport } = await import("../src/viewport.js");
const { Sketcher } = await import("../src/sketcher.js");
const { partAsked = () => ({ kind: "missing", t: "insert" }) } = await import("../src/chatbuilder.js");

// a stand-in element: any property, any call
const el = () => new Proxy(function () {}, { get: (t, k) => (k === "nodeType" ? 1 : k === "style" ? {} : k === Symbol.toPrimitive ? () => "" : k === "length" ? 0 : el()), apply: () => el(), set: () => true });
document.createElement = el; document.createTextNode = el;

const PX = 0.25;
const at = (x, y) => [400 + x / PX, 300 - y / PX]; // sketch mm -> screen px
function board(pts, ents) {
  store.load({ ...newDoc("t", "advanced"), sketches: [{ id: "s", name: "s", seq: 1, plane: { o: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1] }, pts, ents, cons: [], hidden: false }] });
  const on = {}, toasts = [], stats = { zoom: 0 };
  const vp = Object.assign(Object.create(Viewport.prototype), {
    canvas: { style: {}, addEventListener: (type, f) => { (on[type] ||= []).push(f); }, focus() {}, setPointerCapture() {} },
    view: { az: 1, el: 0.5, dist: 100, roll: 0, target: new THREE.Vector3() },
    moving() {}, request() {}, updateCamera() {}, panBy() {}, zoomAt() { stats.zoom++; },
    rayPlane: (e) => new THREE.Vector3((e.clientX - 400) * PX, (300 - e.clientY) * PX, 0), pixelSize: () => PX,
    local: (e) => [e.clientX, e.clientY], project: (v) => at(v.x, v.y),
  });
  Object.assign(vp, { world: new THREE.Group(), container: el(), addLabel: el, afterRender: new Set() });
  const sk = Object.assign(new Sketcher({ vp, snapOn: false, toast: (t) => toasts.push(t), onSketchSelection() {}, promptValue() {} }), {
    active: "s", tool: "select", mat: new THREE.Matrix4(), inv: new THREE.Matrix4(), plane: new THREE.Plane(), cpicks: [], dimPicks: [], fingerTold: true,
    redraw() {}, preview() {}, showCoord() {}, hideInput() {}, quickSize() {}, // the drawing and the typing boxes
  });
  vp.handler = sk.handler;
  vp.bindInput();
  const send = (type, id, x, y) => { for (const f of on[type]) f({ type, pointerType: "touch", pointerId: id, button: 0, clientX: x, clientY: y, preventDefault() {} }); };
  return {
    sk, stats, toasts, doc: () => findSketch(store.doc, "s"),
    tap(x, y, dx = 0) { const [a, b] = at(x, y); send("pointerdown", 1, a + dx, b); send("pointerup", 1, a + dx, b); },
    // two fingers: the first at (x, y), the second 40 px to its right, moved k times as far apart
    pinch(x, y, k) { const [a, b] = at(x, y); send("pointerdown", 1, a, b); send("pointerdown", 2, a + 40, b); send("pointermove", 2, a + 40 * k, b); send("pointerup", 2, a + 40 * k, b); send("pointerup", 1, a, b); },
  };
}
const P = (id, x, y) => ({ id, x, y });
const rect = () => board([P("a", 3, 3), P("b", 43, 3), P("c", 43, 23), P("d", 3, 23)], [["a", "b"], ["b", "c"], ["c", "d"], ["d", "a"]].map(([a, b], i) => ({ id: "e" + i, t: "line", a, b })));

test("pinching a picked text sizes it by its letters; a lone point zooms the view", () => {
  const b = board([P("p", 5, 5)], [{ id: "t", t: "text", p: "p", str: "Hello", size: 10 }]);
  b.sk.sel.add("t");
  b.pinch(12, 8, 1.5);
  const t = b.doc().ents[0], p = b.doc().pts[0];
  assert.ok(Math.abs(t.size - 15) < 0.01, "size " + t.size);
  assert.ok([p.x, p.y].every(Number.isFinite));
  assert.equal(b.toasts.at(-1), "Sized to 150%");
  const q = board([P("p", 5, 5)], [{ id: "t", t: "point", p: "p" }]), was = store.doc;
  q.sk.sel.add("t");
  q.pinch(5, 5, 1.5);
  assert.equal(store.doc, was);
  assert.ok(q.stats.zoom > 0);
});

test("a shape smaller than half a millimetre does not jump when the pinch starts", () => {
  const b = board([P("a", 0, 0), P("b", 0.1, 0)], [{ id: "e", t: "line", a: "a", b: "b" }]);
  b.sk.sel.add("e");
  b.pinch(5, 0, 1.5);
  const [p, q] = b.doc().pts;
  assert.ok(Math.abs(q.x - p.x - 0.15) < 1e-6, "length " + (q.x - p.x));
});

test("a pinch whose first finger lands on a line zooms; it sizes only what was picked before", () => {
  const b = rect(), was = store.doc;
  b.pinch(20, 3, 1.5);
  assert.equal(store.doc, was, "nothing in the design changed");
  assert.deepEqual([...b.sk.sel], [], "and nothing got picked");
  assert.ok(b.stats.zoom > 0);
  b.sk.sel.add("e2");
  b.pinch(20, 3, 1.5);
  assert.deepEqual([...b.sk.sel], ["e2"], "what was picked stays picked");
  const c = rect();
  c.sk.sel.add("e0");
  c.pinch(20, 3, 1.5);
  const [p, q] = c.doc().pts;
  assert.ok(Math.abs(q.x - p.x - 60) < 0.01, "a line picked before is sized");
});

for (const dx of [0, 8, 18, 25]) test(`a double tap ${dx} px off ends a spline without another point`, () => {
  const b = board([], []);
  b.sk.tool = "spline";
  b.tap(0, 0); b.tap(10, 20); b.tap(25, 25); b.tap(25, 25, dx);
  assert.equal(b.sk.state, null, "finished");
  assert.deepEqual(b.doc().pts.map((p) => [p.x, p.y]), [[0, 0], [10, 20], [25, 25]]);
});
test("two quick taps close together still draw a small rectangle or line", () => {
  for (const [tool, n] of [["rect", 4], ["line", 1]]) {
    const b = board([], []);
    b.sk.tool = tool;
    b.sk.releaseTool = function () { this.tool = "select"; };
    b.tap(0, 0); b.tap(5, 4);
    assert.equal(b.doc().ents.length, n, tool);
  }
});

// ------------------------------------------------------------------ the status bar on a phone (measured in a browser by the lead's check)
const html = readFileSync(new URL("../src/index.html", import.meta.url), "utf8");
test("phone status bar: Grid and Pen are in the Snap to menu, not in the bar, and the rest can be reached", () => {
  const phone = [...html.matchAll(/@media \(max-width: 600px\) \{\n([\s\S]*?)\n\}/g)].map((m) => m[1]).join("\n");
  assert.match(phone, /#grid-toggle, #pen-toggle, \.unit-long \{ display: none; \}/);
  assert.match(phone, /\.status \.snapctl \{[^}]*min-width: 0;[^}]*overflow-x: auto;/);
  assert.match(phone, /\.snap-menu \.sm-phone \{ display: flex; \}/);
  for (const id of ["grid-show-chk", "pen-chk"]) assert.match(html, new RegExp(`class="sm-row sm-phone"><input type="checkbox" id="${id}"`));
});

// ------------------------------------------------------------------ Chat Builder
const things = /\b(box|cylinder|mug|plate|ring|spring|hex|rod|dowel|can|robot|square)\b/; // stands in for the chat's own word lists
const asked = (s) => { const r = partAsked(" " + s + " ", (t) => things.test(t)); return r && r.kind; };
test("Chat Builder: 'insert' at the start is a verb, and the first thing named is the thing to make", () => {
  for (const s of ["insert a box 40 x 30 x 20", "insert a cylinder", "please insert a mug", "make a box with screws", "make a box 40 x 30 x 20 with m3 screws", "make a box with a hinge", "make a jar with a screw lid", "a jar with a screw cap", "a jar with a screw-on lid", "make a mug"]) assert.equal(asked(s), null, s);
  for (const s of ["m3 insert", "insert m3", "insert m3 5 mm", "put 4 screws on the box", "a cap screw m4", "a heat-set insert m4", "make 4 inserts", "an insert", "threaded insert m3", "make a hex bolt", "hex head bolt m5", "make a square nut", "dowel pin", "a threaded rod m8", "can you make a bolt", "spring washer", "put 4 screws in the box", "on the box add 4 bolts", "m3 screw 10 mm long", "make a nut for the box", "insert an m3 bolt", "a bolt for a plate"]) assert.equal(asked(s), "fastener", s);
  assert.equal(asked("a hinge 40 mm for a box"), "hinge");
  assert.equal(asked("make a ring gear"), "gear");
  assert.doesNotMatch(partAsked(" insert an m3 bolt ", () => false).t, /\binsert\b/, "the verb is no insert");
});
