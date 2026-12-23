// jumpstart-3d: review round 1 of the 3.0.8.90 port, the parts of src/advanced.js, beginner.js, ops.js and store.js it found: copies of maker sets,
// a text profile's revolve axis, Edit on maker parts, cuts that leave pieces, joins, holes, Storage from Shape, and the mark on new steps (g: 90).
// In Node with stand-ins for the page: pieces of the dialogs are cut out of their source and run on the real document store. No engine, no browser.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
await import("./bridgenode.mjs"); // module hooks and browser stand-ins
const THREE = await import("three");
const { store, findBody, findSketch, nextSeq, newDoc, freezeMirrorsOf, freezeNode, resolveNode, regionsFor, IDENTITY } = await import("../src/store.js");
const { clone, uid } = await import("../src/util.js");
const { significantPieces } = await import("../src/combinesplit.js");
const ops = await import("../src/ops.js");
const { revolveAxis, revolveSize } = await import("../src/revolveaxis.js");
const { translateMeshMatrix } = await import("../src/fullmeshview.js");
const { M4, arr } = ops;

const read = (f) => readFileSync(new URL("../src/" + f, import.meta.url), "utf8");
const src = read("advanced.js"), simple = read("beginner.js");
const cutFrom = (text) => (from, to) => { const a = text.indexOf(from), b = text.indexOf(to, a); assert.ok(a > 0 && b > a, "the source still has: " + from); return text.slice(a, b); };
const cut = cutFrom(src), cutSimple = cutFrom(simple);
// runs a piece of source with the names it needs
const run = (names, code) => new Function(...Object.keys(names), code)(...Object.values(names));

const at = (x, y = 0, z = 0) => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1];
const boxNode = (mods = []) => ({ t: "prim", kind: "box", p: { w: 10, d: 10, h: 10 }, mods });
const body = (id, o = {}) => ({ id, name: id, seq: 1, color: "#888888", hole: false, hidden: false, m: at(0), node: boxNode(), ...o });
const load = (o = {}) => store.load({ ...newDoc("t", "advanced"), ...o });
const get = (id) => findBody(store.doc, id);
const ground = { o: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1] };

// ------------------------------------------------------------------ copies of maker sets
const shared = { pasteAssets: () => {}, store, findBody, findSketch, nextSeq, uid, clone, THREE, freezeNode, freezeMirrorsOf, IDENTITY, ...ops };
const COPIES = {
  "Duplicate": (ids) => ops.duplicateBodies(ids),
  "Paste (Advanced)": (ids) => {
    const app = { clipboard: clone(ids.map(get)), clipKind: "bodies", gridStep: () => 1, select(x) { this.sel = x; }, toast() {} };
    run({ ...shared, app }, cut("  function pasteClip() {", "  // a copied sketch, placed on any flat face") + "\npasteClip();");
    return app.sel;
  },
  "Paste (Simple)": (ids) => {
    const app = { clipboard: clone(ids.map(get)), gridStep: () => 1, select(x) { this.sel = x; }, toast() {} };
    run({ ...shared, app }, cutSimple("  function paste() {", "  // selected shapes that aren't locked") + "\npaste();");
    return app.sel;
  },
  "Mirror a copy (Simple)": (ids) => {
    const app = { select(x) { this.sel = x; }, toast() {} };
    run({ ...shared, app, free: () => ids, selBox: () => new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(9, 9, 9)) }, cutSimple("  function mirror(axis, copy) {", "  // a plain box, cylinder, sphere…") + "\nmirror(0, true);");
    return app.sel;
  },
  "Move with Copy": (ids) => {
    const st = { ids, copy: true }, def = { mat: () => new THREE.Matrix4().makeTranslation(300, 0, 0) };
    store.update((doc) => run({ ...shared, st, def, doc, arr3: null, V3: null, nextSketchName: null }, cut("        const T = def.mat();\n        st.copyIds", "      },\n      ok() { commit(def, st.copy")));
    return ids.map((id) => st.copyIds[id]);
  },
  "Pattern": (ids) => {
    const st = { what: "bodies", type: "rect", ids, idmap: {} }, T = [1, 2].map((k) => ({ key: ":" + k, m: new THREE.Matrix4().makeTranslation(300 * k, 0, 0) }));
    store.update((doc) => run({ ...shared, st, doc, asFeature: () => false, transforms: () => T }, cut("        const T = transforms();\n        if (st.type === \"path\"", "      },\n      ok() { if (def.meshDetail())")));
    for (const id of ids) assert.ok(get(st.idmap[id + ":1"]));
    return ids.map((id) => st.idmap[id + ":2"]); // the second repeat: each repeat is a set of its own
  },
};
const SETS = {
  lamp: () => [body("a", { lamp: { ids: { shade: "b" } } }), body("b", { lampPart: "a" })],
  gameboard: () => [body("a", { gameboard: { ids: { p1: "b" } } }), body("b", { gameboardPart: "a" })],
  fitcase: () => [body("a", { fitcase: { ids: { lid: "b" }, items: ["c"], putIn: true } }), body("b", { fitPart: "a" }), body("c")],
  gear: () => [body("a", { gear: { o: {}, ids: { g1: "a", g2: "b" }, jids: { g1: "j1" } } }), body("b", { gearPart: "a" })],
  jig: () => [body("a", { jig: { o: {}, ids: { tenon: "b" } } }), body("b", { jigPart: "a" })],
  bin: () => [body("a", { bin: { ids: { lid: "b" }, lidId: "b" } }), body("b", { binPart: "a" })],
  hinge: () => [body("a", { hinge: { bId: "b", pinId: "c" } }), body("b", { hingePart: "a" }), body("c", { hingePart: "a" })],
};
const names = (b) => JSON.stringify({ ...b, id: 0, name: 0, node: 0 });
for (const [how, copy] of Object.entries(COPIES)) test(`${how}: a copied maker set is a set of its own, and the first one is untouched`, () => {
  for (const [set, make] of Object.entries(SETS)) {
    load({ bodies: make() });
    const before = JSON.stringify(store.doc.bodies), ids = store.doc.bodies.map((b) => b.id), made = copy(ids);
    assert.equal(JSON.stringify(ids.map(get)), before, `${set}: the first set`);
    const [a, b, c] = made.map(get), of = a[set];
    assert.ok(!made.some((id) => /"(?:a|b|c)"/.test(names(get(id)))), `${set}: nothing in the copies names the originals`);
    if (set === "hinge") assert.deepEqual([of.bId, of.pinId, b.hingePart, c.hingePart], [b.id, c.id, a.id, a.id]);
    else {
      assert.ok(Object.values(of.ids).includes(b.id), `${set}: the copy lists its own part`);
      assert.ok(Object.entries(b).some(([k, v]) => /Part$/.test(k) && v === a.id), `${set}: and the part points back`);
    }
    if (set === "gear") assert.deepEqual([of.ids.g1, of.jids], [a.id, {}], "the joints stay the first set's");
    if (set === "bin") assert.equal(of.lidId, b.id);
    if (set === "fitcase") assert.deepEqual([of.items, of.putIn], [[c.id], true]);
    // a part copied on its own becomes an ordinary body; the main body copied alone keeps its settings and names nobody
    load({ bodies: make() });
    const [lone] = copy(["b"]);
    assert.ok(!Object.keys(get(lone)).some((k) => /Part$/.test(k)), `${set}: a lone part`);
    load({ bodies: make() });
    const main = get(copy(["a"])[0]);
    assert.ok(main[set] && !/"(?:a|b)"/.test(names(main)), `${set}: a lone main body`);
  }
});

// ------------------------------------------------------------------ revolve
test("a text profile turns round the axis the dialog draws, for new steps; a saved one keeps its shape", () => {
  const sk = { id: "s", name: "Sketch 1", seq: 1, plane: ground, pts: [{ id: "p", x: 20, y: 30 }], ents: [{ id: "e", t: "text", p: "p", str: "Hi", size: 10, angle: 0, font: "sans" }], hidden: false };
  load({ sketches: [sk] });
  const r = regionsFor(sk)[0], ref = { key: r.key, pt: r.pt };
  const dialog = run({ findSk: findSketch, store, regionsFor, revolveAxis, revolveSize, THREE, REV_DIRS: { H: 1 } }, cut("  // the picked profiles' points, in sketch coordinates", "  // origin axes that lie in a sketch's plane direction") + "\nreturn revolveAxisWorld;");
  for (const g of [90, undefined]) for (const o of [{ axisAt: "side1" }, { axisAt: "side2" }, { axisAt: "side1", axisGap: 5 }]) {
    const built = resolveNode({ t: "revolve", sketch: "s", profiles: [ref], axis: "H", angle: 360, ...o, ...(g ? { g } : {}), mods: [] }, store.doc).axisWorld;
    const shown = dialog({ sketchId: "s", profiles: new Map([["s:0", { index: 0 }]]), axis: "H", ...o, g }).w;
    assert.deepEqual(built.o.map((v) => +v.toFixed(6)), shown.o.map((v) => +v.toFixed(6)), JSON.stringify(o));
    if (g) assert.ok(built.o[1] > 20, "against the words"); else assert.equal(built.o[1], 0, "as it was");
  }
});

// ------------------------------------------------------------------ Edit
function editor() {
  const calls = [], app = { toast: (t) => calls.push(["toast", t]) }, spy = (n) => (...a) => calls.push([n, ...a]);
  const cmds = Object.fromEntries(["textCmd", "primCmd", "gearCmd", "jigCmd", "extrudeCmd", "pipeCmd", "coilCmd", "loftCmd", "fastenerCmd", "gameboardCmd", "lampCmd", "fitCaseCmd", "binCmd", "hingeCmd", "combineInfo"].map((n) => [n, spy(n)]));
  const edit = run({ ...shared, app, ...cmds }, cut("  function editBody(b) {", "  function editPlane(id) {") + "\nreturn editBody;");
  return (id) => { calls.length = 0; edit(get(id)); return calls; };
}
test("Edit on any part of a maker's set opens that maker, whatever the part is made of", () => {
  const nodes = [{ t: "revolve", regions: [], mods: [] }, { t: "extrude", regions: [], mods: [] }, { t: "prim", kind: "cylinder", p: {}, mods: [] }, { t: "group", children: [], mods: [] }];
  const CMD = { lamp: "lampCmd", gameboard: "gameboardCmd", fitcase: "fitCaseCmd", gear: "gearCmd", jig: "jigCmd", bin: "binCmd", hinge: "hingeCmd" }, edit = editor();
  for (const [set, make] of Object.entries(SETS)) for (const node of nodes) {
    load({ bodies: make().map((b) => ({ ...b, node })) });
    for (const id of ["a", "b"]) assert.deepEqual(edit(id), [[CMD[set], "a"]], `${set} ${id} ${node.t}`);
  }
  // its set is gone: an ordinary body now
  load({ bodies: [body("b", { gameboardPart: "gone", node: nodes[2] })] });
  assert.deepEqual(edit("b"), [["primCmd", "cylinder", "b"]]);
  load({ bodies: [body("x"), body("e", { node: { t: "extrude", sketch: "s", profiles: [], mods: [] } })] });
  assert.deepEqual([edit("x")[0][0], edit("e")[0][0]], ["primCmd", "extrudeCmd"]);
});
test("the Extrude and Revolve dialogs don't open on a shape that has no sketch", () => {
  load({ bodies: [body("r", { node: { t: "revolve", regions: [], mods: [] } })] });
  const said = [], guard = cut("  function extrudeCmd(kind", "    // the sketch just finished, when nothing else is picked");
  run({ store, findBody, app: { toast: (t) => said.push(t) }, hideNext() { assert.fail("opened"); } }, guard + "}\nextrudeCmd('revolve', { body: 'r' });");
  assert.match(said[0], /no sketch/);
});

// ------------------------------------------------------------------ cuts that leave pieces
const P = (x, v, a = 100) => ({ c: [x, 0, 0], v, a });
// commit, afterBuild, Separate and Delete feature as advanced.js has them, on a stand-in engine: meshes[body] is what is built for it now
function cutter() {
  const meshes = {}, slotOf = new Map(), timers = [];
  const app = { toast() {}, kernel: { get: (k) => meshes[k] }, command: null };
  const scene = { holdBusy: false, get doc() { return { bodies: store.doc.bodies.map((b) => ({ ...b, _key: b.id })) }; } };
  const code = cut("  function commit(def, label) {", "  // jumpstart-3d: validate joined full-detail copies") + cut("  const cutBodies = new Map();", "  // Modify > Separate pieces: the same") + cut("  function deleteFeature(it) {", "  // ------------------------------------------------------------------ ribbon");
  const api = run({ ...shared, app, scene, significantPieces, psim: { st: { slotOf } }, sketcher: {}, usedSketches: () => new Set(), finishedSketch: null, closeCmd() {}, hasLaterKeepPiece: () => false, setTimeout: (f) => timers.push(f), JSON,
    baseOf: (id) => (meshes[id] ? { data: meshes[id].mesh } : null) }, code + "\nreturn { commit, afterBuild, separatePieces, deleteFeature, cutBodies };");
  return { ...api, built: (id, mesh) => { if (mesh) meshes[id] = { ok: true, mesh }; else delete meshes[id]; } };
}
const cutThrough = (ids) => ({ apply(doc) { for (const id of ids) findBody(doc, id).node.mods.push({ id: uid("f"), seq: nextSeq(doc), t: "bool", op: "cut", tool: boxNode() }); } });

test("one cut through bodies that are ready at different times is one Undo", () => {
  load({ bodies: [body("A"), body("B"), body("C")] });
  const c = cutter();
  for (const id of ["A", "B", "C"]) c.built(id, { solidCount: 1 });
  const before = store.doc;
  c.commit(cutThrough(["A", "B", "C"]), "Extrude");
  for (const id of ["A", "B", "C"]) c.built(id);
  for (const [k, id] of ["A", "B", "C"].entries()) { c.built(id, { pieces: [P(-9, 40), P(9, 60)] }); c.afterBuild(); assert.equal(store.doc.bodies.length, 4 + k); assert.equal(store.undoStack.length, 1, id); }
  store.undo();
  assert.equal(store.doc, before);
});
test("something else was changed while the second body was still building: its pieces get their own Undo", () => {
  load({ bodies: [body("A"), body("B")] });
  const c = cutter();
  for (const id of ["A", "B"]) c.built(id, { solidCount: 1 });
  c.commit(cutThrough(["A", "B"]), "Extrude");
  c.built("B");
  c.built("A", { pieces: [P(-9, 40), P(9, 60)] }); c.afterBuild();
  store.update((d) => { findBody(d, "A").color = "#ff0000"; }, "Colour");
  c.built("B", { pieces: [P(-9, 40), P(9, 60)] }); c.afterBuild();
  assert.equal(store.undoStack.length, 3);
});
test("a body of more parts than the engine lists stays one body when a cut takes some away", () => {
  load({ bodies: [body("A"), body("B")] });
  const c = cutter();
  c.built("A", { solidCount: 300 }); c.built("B", { solidCount: 1 });
  c.commit(cutThrough(["A", "B"]), "Extrude");
  c.built("A", { solidCount: 150, pieces: Array.from({ length: 150 }, (_, i) => P(i * 9, 40)) });
  c.built("B", { solidCount: 2, pieces: [P(-9, 40), P(9, 60)] });
  c.afterBuild();
  assert.deepEqual(store.doc.bodies.map((b) => b.name), ["A", "B", "B (piece 2)"]);
});

const EDITS = {
  colour: (d, x) => { x.color = "#ff0000"; }, name: (d, x) => { x.name = "Handle"; }, hole: (d, x) => { x.hole = true; }, look: (d, x) => { x.appearance = { key: "gold" }; },
  texture: (d, x) => { x.textures = [{ id: "t", tex: "wood", faces: "all" }]; }, filament: (d, x) => { d.printPaint = { slots: ["#ffffff", "#000000"], of: { [x.id]: 1 }, faces: {} }; },
  move: (d, x) => { x.m = at(50); }, step: (d, x) => { x.node.mods.push({ id: "z", t: "fillet", r: 1, edges: [] }); },
};
test("deleting a Separate step takes back the untouched pieces only", () => {
  const start = (extra = {}) => { load({ bodies: [body("A", { node: boxNode([{ id: "cut", seq: 2, t: "bool", op: "cut", tool: boxNode() }]), ...extra })] }); const c = cutter(); c.built("A", { pieces: [P(-9, 40), P(9, 60), P(30, 20)] }); assert.equal(c.separatePieces(["A"]), 2); return c; };
  const step = (id) => ({ body: id, mod: get(id).node.mods.find((m) => m.t === "piece").id });
  for (const extra of [{}, { color: "#123456", appearance: { key: "gold" }, textures: [{ id: "t", tex: "wood", faces: "all" }] }]) {
    const c = start(extra);
    c.deleteFeature(step("A"));
    assert.deepEqual(store.doc.bodies.map((b) => b.id), ["A"], "nothing was changed: one whole body again");
  }
  { // the body whose step is deleted may be the one that was recoloured
    const c = start(); store.update((d) => { findBody(d, "A").color = "#ff0000"; });
    c.deleteFeature(step("A"));
    assert.equal(store.doc.bodies.length, 1);
  }
  for (const [what, edit] of Object.entries(EDITS)) {
    const c = start(), [, b, other] = store.doc.bodies.map((x) => x.id);
    store.update((d) => edit(d, findBody(d, b)));
    c.deleteFeature(step("A"));
    assert.deepEqual(store.doc.bodies.map((x) => x.id), ["A", b], what);
    assert.ok(!get(other));
  }
  { // from the other side: the body the cut was made in was recoloured, then a piece's step is deleted
    const c = start(), [, b] = store.doc.bodies.map((x) => x.id);
    store.update((d) => { findBody(d, "A").color = "#ff0000"; });
    c.deleteFeature(step(b));
    assert.deepEqual(store.doc.bodies.map((x) => x.id), ["A", b]);
  }
  { // files of the original carry no note of how the piece looked: it is compared with the body
    const c = start(), [, b] = store.doc.bodies.map((x) => x.id);
    store.update((d) => { for (const x of d.bodies) for (const m of x.node.mods) delete m.look; findBody(d, b).color = "#ff0000"; });
    c.deleteFeature(step("A"));
    assert.deepEqual(store.doc.bodies.map((x) => x.id), ["A", b]);
  }
  { // a live mirror of a piece that goes keeps its shape
    const c = start(), [, b] = store.doc.bodies.map((x) => x.id);
    store.update((d) => { d.bodies.push(body("M", { node: { t: "mirror", srcBody: b, plane: { o: [0, 0, 0], n: [1, 0, 0] }, mods: [] } })); });
    c.deleteFeature(step("A"));
    assert.equal(get(b), undefined);
    assert.equal(get("M").node.src.mods.at(-1).t, "piece");
  }
});

// ------------------------------------------------------------------ Extrude
test("Join across a body and its live mirror: the mirror goes in as it was before the join", () => {
  const plane = { o: [0, 0, 0], n: [1, 0, 0] }, mirror = (id, of) => body(id, { node: { t: "mirror", srcBody: of, plane, mods: [] } });
  const join = (targets) => store.update((doc) => run({ ...shared, doc, st: { sketchId: "s", kind: "extrude" }, editing: null, featureNode: () => ({ t: "extrude", dist: 9 }), pendingSketch: null, findSk: () => null, resolvedOp: () => "join",
    participants: () => targets, joinTargets: () => targets, app: {}, showCut() {}, nextSketchName: null }, cut("        const node = featureNode(st);\n        if (pendingSketch", "      },\n      ok() { commit(def, editing ? \"Edit \" + kind")));
  const steps = (n) => n.mods.map((m) => m.src || m.op);
  load({ bodies: [body("A"), mirror("M", "A"), mirror("N", "M")] });
  join(["A", "M"]);
  assert.deepEqual(steps(get("A").node), ["join", "combine"]);
  const [child] = get("A").node.mods[1].tool.children;
  assert.deepEqual(child.node.src.mods, [], "the mirrored side has no copy of the extrusion");
  assert.deepEqual(get("N").node.src.src.mods, [], "nor has a mirror of the body that was used up");
  assert.equal(get("A").node.mods[1].tools[0].node.srcBody, "A", "deleting the step brings the live mirror back");
  // the other way round: the mirror is the body that stays
  load({ bodies: [mirror("M", "A"), body("A")] });
  join(["M", "A"]);
  assert.deepEqual(get("M").node.src.mods, []);
  assert.deepEqual(steps(get("M").node), ["join", "combine"]);
});

test("Automatic looks at the design as it is, not at the preview it is showing", () => {
  // a 10 mm cube at z 20 to 30; the preview's mesh has grown down to the sketch at z 0
  const cube = (lo) => { const g = new THREE.BoxGeometry(10, 10, 30 - lo).toNonIndexed(); g.translate(0, 0, (30 + lo) / 2); const vertices = g.attributes.position.array; return { vertices, triangles: Uint32Array.from({ length: vertices.length / 3 }, (_, i) => i) }; };
  const group = new THREE.Group(), views = new Map([["B", { data: cube(0), group, mesh: {} }]]), sk = { id: "s", plane: ground };
  const region = { pt: [0, 0], poly: [[-2, -2], [2, -2], [2, 2], [-2, 2]] };
  const make = (base) => run({ THREE, scene: { views, bodyTightBox: () => new THREE.Box3(new THREE.Vector3(-5, -5, 0), new THREE.Vector3(5, 5, 30)) }, baseOf: () => base, store: { doc: { bodies: [body("B")] } }, findSk: () => sk, regionsFor: () => [region], planeMatrix: () => new THREE.Matrix4(), V3: null },
    cut("  function toolBox(doc, st) {", "  // the bodies a Join fuses") + "\nreturn (dist) => { const st = { kind: 'extrude', mode: 'one', dist, sketchId: 's', profiles: new Map([['s:0', { index: 0 }]]) }; return overlapping({}, st, participants({}, st)); };");
  const hits = make({ data: cube(20), m: new THREE.Matrix4() });
  assert.deepEqual([hits(25), hits(19), hits(10)], [["B"], [], []]);
  assert.deepEqual(make(null)(10), ["B"], "no committed mesh at hand: what is shown");
  assert.ok(translateMeshMatrix);
});

// ------------------------------------------------------------------ Hole
test("a click takes a placed hole away only on the face it is on", () => {
  const hole = { p: [0, 0, 10], n: [0, 0, 1] }, on = (p, n) => ops.sameFaceSpot(hole, { p, n }, 1);
  assert.equal(on([0.5, 0.2, 10], [0, 0, 1]), true);
  assert.equal(on([0, 0, 0], [0, 0, -1]), false, "the underside, looking straight at it");
  assert.equal(on([0, 0, 4], [0, 0, 1]), false, "a lower step facing the same way");
  assert.equal(on([0, 0, 10], [1, 0, 0]), false, "the side next to it");
  const down = run({ ...shared, vp: { local: () => [0, 0], project: () => [3, 0], tol: (n) => n, pixelSize: () => 0.1 }, editing: null, st: globalThis.__st = { body: "B", at: [{ ...hole, world: new THREE.Vector3() }] }, locate: (e) => e, app: { toast() {} }, refresh() {}, hoverPt: null },
    "return ({ " + cut("        down(e) {\n          // clicking (tapping) a hole already placed", "      },\n    };\n    function locate(e) {") + "}).down;");
  const st = globalThis.__st; delete globalThis.__st;
  down({ body: "B", p: [0, 0, 0], n: [0, 0, -1], world: new THREE.Vector3() });
  assert.equal(st.at.length, 2, "both sides");
  down({ body: "B", p: [0, 0, 10], n: [0, 0, 1], world: new THREE.Vector3() });
  assert.deepEqual(st.at.map((a) => a.p[2]), [0]);
  down(null);
  assert.equal(st.at.length, 0, "a click that hits no face still takes it away");
});

// ------------------------------------------------------------------ Storage from Shape
function storage({ info, grid } = {}) {
  load({ bodies: [body("A")] });
  const waits = [], wait = () => new Promise((ok, no) => waits.push({ ok, no })), log = [];
  const app = { command: null, toast: (t) => log.push(t), select() {}, kernel: { storageInfo: wait } }, st = { o: { style: "bins", clear: 0.2 }, busy: false, msg: "" };
  const mesh = { vertices: new Float32Array(9), triangles: new Uint32Array(3) }, group = new THREE.Group();
  const def = run({ ...shared, app, st, id: "A", scene: { views: new Map([["A", { data: mesh, group }]]) }, resolveNode, localStorage, console: { error() {} }, panel: { querySelector: () => null }, closeCmd() { log.push("closed " + (app.command && app.command.title)); app.command = null; },
    storageFromMesh: async (V, I, o, say) => { say("Measuring…"); const r = await wait(); say("Making…"); return r; }, addMeshBodies: () => { log.push("added"); return []; } },
  "const def = { title: 'Storage', render() { if (app.command !== def) throw new Error('drawn over another tool'); }, refreshOk() {}, " + cut("      async ok() {\n        const b = id && findBody(store.doc, id), v = b", "    };\n    openCmd(def);") + "};\nreturn def;");
  app.command = def;
  return { app, st, def, log, waits };
}
const settle = () => new Promise((r) => setTimeout(r, 5));
const PARTS = { info: "2 pieces.", parts: [{ name: "Bin", color: "#111111" }] };
test("Storage from Shape: made when it is ready; cancelled, it leaves the next tool and the design alone", async () => {
  { const s = storage(); s.def.ok(); s.waits[0].ok(PARTS); await settle(); assert.equal(store.doc.bodies.length, 2); assert.equal(get("A").hidden, true); assert.equal(s.log[0], "closed Storage"); }
  for (const answer of [(w) => w.ok(PARTS), (w) => w.ok({ error: "GRID: not upright" }), (w) => w.no(new Error("engine")), (w) => w.ok({ error: "too small" })]) {
    const s = storage(), done = s.def.ok();
    const next = (s.app.command = { title: "Extrude" }), before = store.doc;
    answer(s.waits[0]); await settle(); await done;
    assert.equal(s.app.command, next); assert.equal(store.doc, before); assert.deepEqual(s.log, []); assert.equal(s.waits.length, 1);
  }
  for (const end of ["ok", "no"]) { // the grid route, cancelled while it works
    const s = storage(), done = s.def.ok();
    s.waits[0].ok({ error: "GRID: not upright" }); await settle(); assert.equal(s.waits.length, 2);
    s.app.command = null; const before = store.doc;
    s.waits[1][end](end === "ok" ? { info: "", parts: [] } : new Error("x")); await settle(); await done;
    assert.equal(store.doc, before); assert.deepEqual(s.log, []);
  }
});
test("Storage from Shape: another design opened meanwhile gets nothing", async () => {
  const s = storage(), done = s.def.ok();
  load({ bodies: [body("Z")] });
  s.waits[0].ok(PARTS); await settle(); await done;
  assert.deepEqual(store.doc.bodies.map((b) => b.id), ["Z"]);
  assert.equal(store.undoStack.length, 0);
  assert.equal(s.st.busy, false, "and the dialog can be used again");
});

// ------------------------------------------------------------------ the mark on new steps
test("new shells, revolves, threads and texture layers carry g: 90; editing an older one leaves it off", () => {
  const props = { ...shared, app: {}, exprsOf: () => ({}), REV_DIRS: { X: 1 } };
  const feature = run(props, cut("  function featureNode(st) {", "  // sweep path as sampled world points") + "\nreturn featureNode;");
  const made = (st) => feature({ sketchId: "s", profiles: new Map(), ...st });
  assert.equal(made({ kind: "revolve", axis: "X", g: 90 }).g, 90);
  assert.ok(!("g" in made({ kind: "revolve", axis: "X", g: undefined })));
  assert.ok(!("g" in made({ kind: "extrude", dist: 5, g: 90 })));
  assert.match(cut("    const st = { kind, g: 90, profiles", "\n"), /\bg: 90\b/);
  assert.match(cut("      Object.assign(st, { sketchId: node.sketch", "\n"), /\bg: node\.g\b/);
  const shell = (editing, st) => store.update((doc) => run({ ...props, doc, editing, st: { th: 2, dir: "in", closed: true, faces: [], ...st }, extra: () => ({}), targets: () => ["A"] }, cut("        if (editing) {\n          const b = findBody(doc, st.body);\n          if (!b) return;\n          const faces = st.closed", "      },\n      ok() { try { localStorage.setItem(\"jumpstart3d.shell.type\"")));
  const thread = (editing, st) => store.update((doc) => run({ ...props, doc, editing, st: { pitch: 1, keepFace: { c: [0, 0, 0] }, body: "A", ...st } }, cut("        const id = st.pick ? st.pick.body : st.body;\n        const b = findBody(doc, id);\n        if (!b) return;\n        const face", "      },\n      ok() { commit(def, \"Thread\")")));
  const texture = (editing, st) => store.update((doc) => run({ ...props, doc, editing, st: { tex: "wood", size: 4, depth: 1, all: true, body: "A", bodies: ["A"], ...st }, newImages: {} }, cut("    const layer = () => (", "    const newImages = {}") + cut("        if (st.target === \"objects\" && !editing) {\n          if (st.tex", "      },\n      ok() { commit(def, \"Texture\")")));
  load({ bodies: [body("A")] });
  shell(null); thread(null); texture(null); texture(null, { target: "objects" });
  assert.deepEqual([...get("A").node.mods, ...get("A").textures].map((x) => x.g), [90, 90, 90, 90]);
  const marks = (g) => { load({ bodies: [body("A", { node: boxNode([{ id: "s", t: "shell", th: 1, faces: [], ...g }, { id: "h", t: "thread", face: {}, pitch: 1, ...g }]), textures: [{ id: "t", tex: "wood", faces: "all", ...g }] })] }); shell({ mod: "s" }, { body: "A" }); thread({ mod: "h" }); texture({ tex: "t" }); return [...get("A").node.mods, ...get("A").textures].map((x) => x.g); };
  assert.deepEqual(marks({}), [undefined, undefined, undefined]);
  assert.deepEqual(marks({ g: 90 }), [90, 90, 90]);
});
test("every step the engine has a newer way for is marked where a dialog makes it", () => {
  // (kernel.js isNew: shell, thread, tapped hole, whole-body offset, raised text, the crumbs of a cut. A join or an intersect has none)
  const made = src.match(/\{\s*id: uid\("f"\)[^\n]*?\bt: "(?:shell|thread|hole|offset|emboss|bool)"[^\n]*/g).filter((x) => !/op: "(?:join|intersect)"/.test(x) && !/src: "combine", tool/.test(x));
  assert.equal(made.length, 15);
  assert.deepEqual(made.filter((x) => !/\bg: 90\b/.test(x)), []);
});
