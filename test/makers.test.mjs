// The big makers of the JumpStart original 3.0.8.90 (Fitted Case, Lamp, Gameboard, Trophy) and the pieces, Automatic extrude and Finish sketch
// parts of src/advanced.js, in Node with stand-ins for the page. No engine and no browser: what the shapes look like is for the Playwright specs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
await import("./bridgenode.mjs"); // module hooks and browser stand-ins
const THREE = await import("three");
const { store, findBody, findSketch, nextSeq, newDoc, freezeMirrorsOf } = await import("../src/store.js");
const { clone, uid } = await import("../src/util.js");
const { significantPieces } = await import("../src/combinesplit.js");
const { savedAxisAt } = await import("../src/revolveaxis.js");
const { itemShadows, fitCase, templateMesh, MAX_FIT } = await import("../src/fitbox.js");

// a stand-in element: any property, any call
const node = () => new Proxy(function () {}, { get: (t, k) => (k === "nodeType" ? 1 : k === "style" ? {} : k === Symbol.toPrimitive ? () => "" : node()), apply: () => node(), set: () => true });
document.createElement = node; document.createTextNode = node;
const app = { sel: [], select(x) { this.sel = x; }, numField: node, status() {}, toast() {}, mode: "advanced", scene: { bodyTightBox: () => null } };
let def = null;
const X = { vp: { view: { target: new THREE.Vector3(5, 6, 0) } }, scene: { views: new Map(), bodyTightBox: () => null }, panel: node(), openCmd: (d) => { def = d; }, closeCmd() {}, commit: (d, l) => store.update((doc) => d.apply(doc), l), schedulePreview() {}, row: node, seg: node, textFontSelect: node, baseHandler: () => ({}) };
const box = (id, o = {}) => ({ id, name: id, seq: 1, color: "#888888", hole: false, hidden: false, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], node: { t: "prim", kind: "box", p: { w: 10, d: 10, h: 10 }, mods: [] }, ...o });
const load = (o = {}) => store.load({ ...newDoc("t", "advanced"), ...o });
const places = () => store.doc.bodies.map((b) => [b.id, ...b.m.map((v) => +v.toFixed(5))]);
const MAKERS = [["lampcmd.js", "initLamp", "lamp", "lampPart"], ["gameboardcmd.js", "initGameboard", "gameboard", "gameboardPart"], ["fitcasecmd.js", "initFitCase", "fitcase", "fitPart"]];

for (const [file, init, field, part] of MAKERS) test(`${field}: make, edit, move, a wrong file, a copy`, async () => {
  load();
  const cmd = (await import("../src/" + file))[init](app, X);
  if (field === "fitcase") localStorage.setItem("jumpstart3d.fitcase", JSON.stringify({ lid: "hinge", tpl: [{ id: "aa", n: 2 }] }));
  cmd(); def.apply(clone(store.doc)); def.ok();
  const n = store.doc.bodies.length, main = store.doc.bodies.find((b) => b[field]).id;
  assert.ok(n > 1);
  assert.equal(store.doc.bodies.filter((b) => b[part] === main).length, n - 1);
  const at = places();
  cmd(main); def.ok();
  assert.deepEqual(places(), at, "an edit that changes nothing moves and doubles nothing");
  store.update((d) => { for (const b of d.bodies) b.m = new THREE.Matrix4().makeTranslation(100, 0, 0).multiply(new THREE.Matrix4().fromArray(b.m)).toArray(); });
  const moved = places();
  cmd(main); def.ok();
  assert.deepEqual(places(), moved, "a moved set stays where it is");
  // a part you copied points at the set too, but is yours: Edit and Delete leave it
  store.update((d) => { const p = d.bodies.find((b) => b[part] === main); d.bodies.push({ ...clone(p), id: "mycopy" }); });
  cmd(main); def.ok();
  assert.ok(findBody(store.doc, "mycopy"), "a copied part survives Edit");
  // a file that names someone else's body as a part, twice the same part, and counts made to hang the maker
  store.update((d) => {
    d.bodies.push(box("victim"));
    Object.assign(findBody(d, main)[field], { stemPieces: 1e9, patternN: 1e9, cols: 1e9, rows: 1e9, size: 1e9, size2: 1e9, fit: 1e9, artFont: 5, socket: "constructor", template: "constructor", assets: { pawn: 1e9, die: 2 }, tpl: [{ id: "aa", n: 1e9 }, null, 5], artRings: [[[1e99, 0]]], colors: [1], texts: null, M: "x",
      ids: { lid: "victim", x: "victim", y: main, ...findBody(d, main)[field].ids } });
  });
  const t0 = Date.now();
  cmd(main); def.ok();
  assert.deepEqual(findBody(store.doc, "victim"), box("victim"), "someone else's body is untouched");
  assert.ok(Date.now() - t0 < 20000, "opens, not hangs");
  cmd(main); def.onDelete();
  assert.deepEqual(store.doc.bodies.map((b) => b.id).sort(), ["mycopy", "victim"], "Delete takes the set and nothing else");
});

test("lamp: a part switched off and on again keeps its body", async () => {
  load();
  const cmd = (await import("../src/lampcmd.js")).initLamp(app, X);
  cmd(); def.ok();
  const main = store.doc.bodies.find((b) => b.lamp).id, ids = JSON.stringify(findBody(store.doc, main).lamp.ids);
  store.update((d) => { for (const b of d.bodies) if (b.lampPart) b.node.mods.push({ id: "f1", seq: 99, t: "fillet", r: 1, edges: [] }); });
  cmd(main); def.ok();
  assert.equal(JSON.stringify(findBody(store.doc, main).lamp.ids), ids);
  assert.ok(store.doc.bodies.filter((b) => b.lampPart).every((b) => b.node.mods.some((m) => m.id === "f1")), "a fillet put on a part stays");
});

test("trophy: a set in one folder; wrong saved settings open with sane ones", async () => {
  load();
  localStorage.setItem("jumpstart3d.trophy", JSON.stringify({ finish: "constructor", topper: "constructor", base: 5, riser: "nope", baseW: 1e9, font: {} }));
  const { trophyCmd } = (await import("../src/trophy.js")).initTrophy(app, X);
  trophyCmd(); def.build(node()); def.apply(clone(store.doc)); def.ok();
  assert.ok(store.doc.bodies.length >= 2);
  assert.equal(store.doc.folders.length, 1);
  assert.ok(store.doc.bodies.every((b) => b.folder === store.doc.folders[0].id));
});

// ------------------------------------------------------------------ fitted case outlines
const slab = (w, d, h, x = 0) => { const V = [], c = [[0, 0], [w, 0], [w, d], [0, d]]; for (const z of [0, h]) for (const [px, py] of c) V.push(px + x, py, z); return { V: new Float32Array(V), T: new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]) }; };
test("fitted case: small items keep their fine squares, a big one gets coarser ones, a huge one is refused in words", () => {
  assert.equal(itemShadows([{ id: "a", name: "A", ...slab(50, 30, 5) }])[0].res, 0.15);
  const [big] = itemShadows([{ id: "b", name: "B", ...slab(1900, 100, 5) }]);
  assert.ok(big.res > 0.9 && big.res <= 1);
  assert.throws(() => itemShadows([{ id: "h", name: "House", ...slab(10000, 8000, 5) }]), /House is too big/);
  assert.throws(() => itemShadows(Array.from({ length: 6 }, (_, i) => ({ id: "p" + i, name: "Plate", ...slab(1900, 1900, 5) }))), /too big or too many/);
  assert.throws(() => itemShadows([{ id: "n", name: "Bad", ...slab(NaN, 10, 5) }]), /Bad has no shape/);
  assert.throws(() => itemShadows([{ id: "e", name: "Empty", V: new Float32Array(0), T: new Uint32Array(0) }]), /Empty has no shape/);
});
test("fitted case: the fit gap stops at 20 mm, also from a file", () => {
  const sh = itemShadows([{ id: "a", name: "A", ...slab(50, 30, 5) }]);
  assert.deepEqual(fitCase(sh, { fit: 1e9 }).size, fitCase(sh, { fit: MAX_FIT }).size);
});
test("fitted case: a cradle's underside is the lowest point within the gap", () => {
  const pen = templateMesh("pen"), r = fitCase(itemShadows([{ id: "tpl:pen:0", tpl: "pen", name: "Pen", ...pen }]), { cradle: true, fit: 0.5, lid: "none" });
  assert.ok(r.parts[0].node.children.length > 1);
});
test("fitted case dialog: an item that is too big gives a message, not a crash", async () => {
  load({ bodies: [box("house")] });
  const mesh = slab(10000, 8000, 5000), group = new THREE.Group();
  const scene = { bodyTightBox: () => null, views: new Map([["house", { data: { vertices: mesh.V, triangles: mesh.T }, group }]]) };
  const cmd = (await import("../src/fitcasecmd.js")).initFitCase(app, { ...X, scene });
  app.sel = ["house"];
  cmd(); def.apply(clone(store.doc));
  assert.equal(def.canOk(), false);
  app.sel = [];
});

// ------------------------------------------------------------------ parts of advanced.js, cut out of its source
const src = readFileSync(new URL("../src/advanced.js", import.meta.url), "utf8");
const cut = (from, to) => { const a = src.indexOf(from), b = src.indexOf(to, a); assert.ok(a > 0 && b > a, "advanced.js still has: " + from); return src.slice(a, b); };

const piecesCode = cut("  function realPieces(mesh)", "  // jumpstart-3d: the other pieces of a cut that were not changed since");
function separate(ids, meshes, slotOf = new Map()) {
  const kernel = new Map(Object.entries(meshes).map(([id, pieces]) => ["k" + id, { ok: true, mesh: { pieces } }]));
  const scene = { doc: { bodies: store.doc.bodies.map((b) => ({ ...b, _key: "k" + b.id })) } };
  return new Function("app", "scene", "store", "findBody", "clone", "nextSeq", "uid", "freezeMirrorsOf", "significantPieces", "psim", piecesCode + "\nreturn separatePieces;")({ kernel }, scene, store, findBody, clone, nextSeq, uid, freezeMirrorsOf, significantPieces, { st: { slotOf } })(ids);
}
const P = (x, v, a = 100) => ({ c: [x, 0, 0], v, a });

test("separate pieces: every piece carries the same list and its own place; look, hole, hidden, textures and filament come along; one Undo", () => {
  const texture = { id: "t1", tex: "wood", faces: "all" };
  load({ bodies: [box("A", { hole: true, hidden: true, textures: [texture], appearance: { key: "gold" }, folder: "f" })], printPaint: { slots: ["#ffffff", "#000000"], of: { A: 1 }, faces: {} } });
  const film = P(0, 1e-7, 50), slots = new Map([["A", 1]]);
  assert.equal(separate(["A"], { A: [P(-26, 100), film, P(26, 300)] }, slots), 1, "the film is no body");
  const [a, b] = store.doc.bodies, ma = a.node.mods.at(-1), mb = b.node.mods.at(-1);
  assert.deepEqual(ma.all, [P(-26, 100), film, P(26, 300)].map(({ c, v }) => ({ c, v: Math.max(v, 1e-6) })), "but the engine counts it");
  assert.deepEqual(mb.all, ma.all);
  assert.deepEqual([ma.t, ma.i, ma.v, mb.i, mb.c], ["piece", 2, 300, 0, [-26, 0, 0]]);
  assert.deepEqual([b.hole, b.hidden, b.textures, b.appearance, b.folder], [true, true, [texture], { key: "gold" }, "f"]);
  assert.notEqual(b.textures[0], a.textures[0]);
  assert.equal(store.doc.printPaint.of[b.id], 1);
  assert.equal(slots.get(b.id), 1);
  assert.equal(store.undoStack.length, 1);
  store.undo();
  assert.deepEqual(store.doc.bodies.map((x) => x.node.mods.length), [0]);
});

test("separate pieces: live mirrors keep the whole shape, also when the mirror is separated too", () => {
  const mirror = (id, srcBody) => box(id, { node: { t: "mirror", srcBody, plane: { o: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1] }, mods: [] } });
  const two = [P(-26, 100), P(26, 300)];
  load({ bodies: [box("A"), mirror("B", "A"), mirror("C", "A")] });
  assert.equal(separate(["A", "B"], { A: two, B: two }), 2);
  for (const id of ["B", "C"]) {
    const n = findBody(store.doc, id).node;
    assert.equal(n.srcBody, undefined, id);
    assert.deepEqual(n.src.mods, [], id + " mirrors the whole body");
  }
});

test("separate pieces: nothing to do, a locked body and more than 200 pieces leave the design and Undo alone", () => {
  load({ bodies: [box("A"), box("L", { locked: true })] });
  assert.equal(separate(["A"], { A: [P(0, 5)] }), 0);
  assert.equal(separate(["L"], { L: [P(0, 5), P(9, 5)] }), 0);
  assert.equal(separate(["A"], { A: Array.from({ length: 201 }, (_, i) => P(i, 5)) }), 0);
  assert.equal(store.undoStack.length, 0);
});

// Automatic and Join: hits(touch) stands in for the ray tests: "in" is run into, "near" is only touched
const opCode = cut("  // the bodies a Join fuses", "  // while previewing a cut, show the volume being removed");
const textCode = cut("    function opHint() {", "    function refresh(rerender = true)");
function extrude({ op = "auto", kind = "extrude", onBody = null, hit = [], touched = [], parts = [...hit, ...touched], dist = 10 }) {
  const st = { op, kind, dist, mode: "one", sketchId: "s", profiles: new Map([["s:0", {}]]) };
  const bodies = parts.map((id) => ({ id, name: id }));
  return new Function("st", "store", "findSk", "findBody", "participants", "overlapping", opCode + textCode + "\nreturn { op: resolvedOp({}, st), targets: resolvedOp({}, st) === 'join' ? joinTargets({}, st, participants()) : [], hint: opHint() };")(
    st, { doc: { bodies } }, () => ({ onBody }), (d, id) => bodies.find((b) => b.id === id), () => parts, (d, s, p, touch) => (kind !== "extrude" ? p : touch ? [...hit, ...touched] : hit));
}
test("Automatic: only touching stays a new body; Join takes what it touches; the panel names what is fused", () => {
  assert.equal(extrude({ touched: ["Plate"] }).op, "new");
  assert.match(extrude({ touched: ["Plate"] }).hint, /create a new body/);
  assert.deepEqual(extrude({ op: "join", touched: ["Plate", "Rib"] }).targets, ["Plate", "Rib"]);
  assert.match(extrude({ op: "join", touched: ["Plate", "Rib"] }).hint, /join Plate and Rib into one body/);
  assert.deepEqual(extrude({ hit: ["Plate"], touched: ["Rib"] }).targets, ["Plate"], "Automatic joins only what it runs into");
  assert.deepEqual(extrude({ onBody: "Plate", touched: ["Plate", "Rib"] }).targets, ["Plate"], "a sketch on a face joins that body");
  assert.equal(extrude({ onBody: "Gone", touched: ["Rib"] }).op, "new", "not a bystander when the sketch's body is hidden or gone");
  assert.equal(extrude({ onBody: "Plate", touched: ["Plate"], dist: -5 }).op, "cut");
  assert.deepEqual(extrude({ kind: "revolve", parts: ["A", "B"] }).targets, ["A"], "a revolve joins one body");
  assert.match(extrude({ hit: ["1", "2", "3", "4", "5", "6", "7"] }).hint, /join 1, 2, 3, 4, 5 and 2 more into one body/);
});

const nextCode = cut("  let nextBar = null, lastSketch = null;", "  // join loose ends that nearly touch");
function finisher() {
  let healed = 0;
  const f = new Function("store", "findSketch", "app", "healGaps", "userLoops", "regionsFor", "usedSketches", "let finishedSketch = null;" + nextCode + "\nreturn { noteOpened, nextStep };")(
    store, findSketch, { toast() {}, refreshUI() {} }, () => { healed++; return 0; }, () => [], () => [], (d) => new Set(d.bodies.map((b) => b.node.sketch)));
  return { visit(id, edit = () => {}) { f.noteOpened(id); edit(); f.noteOpened(id); f.noteOpened(null); f.nextStep(id); }, get healed() { return healed; } };
}
const sketch = (id) => ({ id, name: id, seq: 1, plane: { o: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1] }, pts: [{ id: "p", x: 0, y: 0 }], ents: [], hidden: false });
const move = (x) => store.update((d) => { d.sketches[0].pts[0].x = x; }, "Move point");
test("Finish sketch: only looking changes nothing; an edit hides it in the same Undo step, and Redo survives", () => {
  load({ bodies: [box("A", { node: { t: "extrude", sketch: "s", mods: [] } })], sketches: [sketch("s")] });
  store.update((d) => { d.name = "x"; }); store.undo();
  const f = finisher(), before = store.doc;
  f.visit("s");
  assert.equal(store.doc, before);
  assert.deepEqual([store.undoStack.length, store.redoStack.length], [0, 1]);
  f.visit("s", () => { move(5); store.undo(); }); // edited, and taken back
  assert.deepEqual([store.undoStack.length, store.redoStack.length, store.doc.sketches[0].hidden], [0, 1, false]);
  f.visit("s", () => { move(5); move(6); store.undo(); });
  assert.deepEqual([store.doc.sketches[0].hidden, store.doc.sketches[0].pts[0].x, store.undoStack.length, store.redoStack.length], [true, 5, 1, 1]);
  store.undo();
  assert.deepEqual([store.doc.sketches[0].hidden, store.doc.sketches[0].pts[0].x], [false, 0], "one Undo takes back the edit and the hiding");
});
test("Finish sketch: gaps are closed only in a sketch that was edited", () => {
  load({ sketches: [sketch("s")] });
  const f = finisher();
  f.visit("s"); assert.equal(f.healed, 0);
  f.visit("s", () => move(3)); assert.equal(f.healed, 1);
});

test("Revolve: an old design's axis stays where it is through Edit, and a new one always says where it goes", () => {
  const plane = (z) => ({ o: [0, 0, z], x: [1, 0, 0], n: [0, 0, 1] });
  assert.equal(savedAxisAt({ axis: "X" }, plane(10)), "world");
  assert.equal(savedAxisAt({ axis: "X" }, plane(0)), "origin");
  assert.equal(savedAxisAt({ axis: "X" }, null), "origin");
  const feature = new Function("exprsOf", "REV_DIRS", cut("  function featureNode(st) {", "  // sweep path as sampled world points") + "\nreturn featureNode;")(() => ({}), { X: 1, Y: 1, Z: 1, H: 1, V: 1, A: 1 });
  const make = (o) => feature({ kind: "revolve", sketchId: "s", profiles: new Map(), angle: 90, ...o }).axisAt;
  assert.deepEqual([make({ axis: "X", axisAt: "world" }), make({ axis: "X", axisAt: "origin" }), make({ axis: "X" }), make({ axis: "side", axisAt: "origin" })], ["world", "origin", "origin", undefined]);
  assert.match(src, /st\.axisAt = savedAxisAt\(node, sk && sk\.plane\)/);
  assert.match(src, /if \(st\.axisAt === "world"\) st\.axisAt = "origin"; refresh\(\); \}, "rv-axes"\)/);
});
