import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { build } from "esbuild";
import { bottomCentre, bottomCentreOffset } from "../src/bodyplacement.js";
import { contentId, fromB64, importsAtOnce, meshBounds, packMesh, readMeshFile, toB64 } from "../src/meshimport.js";
import { makeZip, uid } from "../src/util.js";
import { loadKernel, root } from "./stepspeed-kernel.mjs";

const { outputFiles: [appBundle] } = await build({
  stdin: { contents: 'export * from "./store.js"; export { holdImport, importBusy } from "./dropimport.js"; export * as replacement from "./replacebody.js";', resolveDir: root + "src" },
  alias: { "opentype.js": root + "third_party/opentype.js/dist/opentype.module.js", three: root + "third_party/three/build/three.module.js" },
  bundle: true, format: "esm", write: false,
});
const { findBody, IDENTITY, newDoc, store, timeline, holdImport, importBusy, replacement } = await import("data:text/javascript;base64," + Buffer.from(appBundle.text).toString("base64"));

const fixture = name => readFileSync(new URL("./fixtures/" + name, import.meta.url));
const { readReplacement } = replacement;
const file = (name, bytes = fixture(name)) => ({ name, arrayBuffer: async () => bytes });
const box = { t: "prim", kind: "box", p: { w: 20, d: 20, h: 20 }, mods: [] };

// Run the real Replace callback with the document store and small picker and worker stand-ins,
// using the same approach as the Make editable callback tests.
const advanced = readFileSync(new URL("../src/advanced.js", import.meta.url), "utf8");
const stylingStart = advanced.indexOf("  // jumpstart-3d: Replace and Make editable share");
const styling = advanced.slice(stylingStart, advanced.indexOf("  store.on((kind)", stylingStart));
const replace = advanced.slice(advanced.indexOf("  async function replaceBody("), advanced.indexOf("  // ------------------------------------------------------------------ edit / delete features"));
function appFixture({ body = {}, fields = {}, probe, unit = 1 } = {}) {
  const id = "selected";
  const doc = newDoc("Replace", "advanced");
  doc.bodies.push({ id, name: "Body", seq: 1, m: IDENTITY, node: structuredClone(box), ...body });
  Object.assign(doc, fields);
  store.load(doc);
  const assets = new Map(Object.entries(store.doc.assets || {}).map(([id, { kind, data }]) => [id, { kind, bytes: fromB64(data) }]));
  const toasts = [], calls = [];
  const app = { mode: "advanced", toast: (message, type) => toasts.push({ message, type }), kernel: {
    assets,
    hasAsset: id => assets.has(id),
    addAsset: (id, kind, bytes) => assets.set(id, { kind, bytes }),
    dropAsset: id => assets.delete(id),
    async probe({ node }) {
      calls.push(["probe", node.asset]);
      return probe?.(node) ?? { ok: true, mesh: { solidCount: 1 } };
    },
  } };
  const deps = {
    ...replacement, app, store, findBody, timeline, bottomCentre, uid, holdImport, importBusy, importsAtOnce, packMesh, contentId, toB64,
    sketcher: {}, sketchOnBody: (sk, id) => sk.onBody === id,
    baseOf: () => ({ data: { bbox: { min: [2, 3, 4], max: [22, 23, 24] } } }),
    pickFile: () => { calls.push(["picker"]); return null; },
    importStlCmd: (_mesh, _name, _fileName, _ntOrig, info, resolve) => { calls.push(["dialog", info.report]); resolve(unit); },
    showImportToast: ({ fileName }) => calls.push(["import toast", fileName]),
  };
  const run = new Function(...Object.keys(deps), `${styling}\n${replace}\nreturn replaceBody;`)(...Object.values(deps));
  return { id, run: file => run(id, file), calls, toasts, assets };
}

for (const [name, body, fields, message] of [
  ["a group", { node: { t: "group", children: [], mods: [] } }, {}, /Ungroup it first/],
  ["features", { node: { ...box, mods: [{ id: "scale", t: "scale", seq: 2 }, { id: "shell", t: "shell", seq: 3 }] } }, {}, /Remove its features first.*Scale/],
  ["size expressions", { node: { ...box, exprs: { w: "12 + 8" } } }, {}, /size expressions/],
  ["linked Code CAD parameters", { codeCad: { bindings: { width: "p_width" } } }, {}, /parameter bindings/],
  ["a filament override", {}, { printPaint: { slots: ["#000000", "#ff0000"], of: { selected: 1 } } }, /print paint/],
]) {
  test(`Replace refuses ${name} before opening the picker`, async () => {
    const { run, calls, toasts } = appFixture({ body, fields });
    const before = store.doc;
    await run();
    assert.match(toasts[0]?.message ?? "", message);
    assert.equal(toasts[0].type, "err");
    assert.deepEqual(calls, []);
    assert.equal(store.doc, before);
    assert.equal(store.undoStack.length, 0);
  });
}

test("Replace clears Edit and workspace metadata in the same undo step", async () => {
  const origins = ["gear", "gearPart", "jig", "jigPart", "fastener", "bin", "binPart", "binLid", "hinge", "hingePart", "sculpt", "codeCad", "turned"];
  const { id, run, toasts } = appFixture({ body: Object.fromEntries(origins.map(key => [key, {}])) });
  const before = store.doc;
  await run(file("box-40x30x20mm.stl"));
  const after = findBody(store.doc, id);
  assert.equal(after.node.t, "mesh");
  assert.deepEqual(toasts, []);
  for (const key of origins) assert.equal(Object.hasOwn(after, key), false, key);
  assert.equal(store.undoStack.length, 1);
  store.undo();
  assert.equal(store.doc, before);
});

test("Replace detaches gear ownership in either direction", async () => {
  const gear = { ids: { g1: "selected", g2: "mate" }, jids: {} };
  const mate = { id: "mate", name: "Other gear", seq: 2, m: IDENTITY, node: structuredClone(box) };
  const main = appFixture({ body: { gear } });
  store.doc.bodies.push({ ...mate, gearPart: main.id });
  await main.run(file("box-40x30x20mm.stl"));
  assert.equal(findBody(store.doc, mate.id).gearPart, undefined);
  assert.deepEqual(findBody(store.doc, mate.id).node, box);

  const companion = appFixture({ body: { gearPart: mate.id } });
  store.doc.bodies.push({ ...mate, gear: { ...gear, ids: { g1: mate.id, g2: companion.id } } });
  await companion.run(file("box-40x30x20mm.stl"));
  assert.deepEqual(findBody(store.doc, mate.id).gear.ids, { g1: mate.id });
  assert.deepEqual(findBody(store.doc, mate.id).node, box);
});

test("a sampled asset collision stores the new bytes at the SHA-256 suffix and reuses it", async () => {
  const oldBytes = new Uint8Array(400_000), newBytes = oldBytes.slice();
  newBytes[123_457] = 1;
  const base = contentId(oldBytes);
  assert.equal(contentId(newBytes), base);
  const oldAsset = { kind: "step", name: "old.step", data: toB64(oldBytes) };
  const { id, run, assets } = appFixture({ fields: { assets: { [base]: oldAsset } } });
  const name = "replacement.step";
  await run(file(name, oldBytes));
  assert.equal(findBody(store.doc, id).node.asset, base);
  await run(file(name, newBytes));
  const expected = `${base}-${createHash("sha256").update(newBytes).digest("hex").slice(0, 12)}`;
  assert.equal(findBody(store.doc, id).node.asset, expected);
  assert.deepEqual(store.doc.assets[base], oldAsset);
  assert.equal(store.doc.assets[expected].data, toB64(newBytes));
  assert.deepEqual(assets.get(expected).bytes, newBytes);
  await run(file(name, newBytes));
  assert.equal(findBody(store.doc, id).node.asset, expected);
  assert.deepEqual(Object.keys(store.doc.assets), [base, expected]);
});

test("an open mesh is refused for a hole and uses the normal import dialog for a solid", async () => {
  const sides = 128, obj = [];
  for (const z of [0, 10]) for (let i = 0; i < sides; i++) {
    const a = i * 2 * Math.PI / sides;
    obj.push(`v ${10 * Math.cos(a)} ${10 * Math.sin(a)} ${z}`);
  }
  for (let i = 1; i <= sides; i++) {
    const next = i % sides + 1;
    obj.push(`f ${i} ${next} ${next + sides} ${i + sides}`);
  }
  const open = file("uncapped-cylinder.obj", Buffer.from(obj.join("\n")));
  const { info } = await readReplacement(open);
  assert.ok(info.report.open > 0);
  const hole = appFixture({ body: { hole: true } });
  const before = store.doc;
  await hole.run(open);
  assert.match(hole.toasts[0]?.message ?? "", /closed mesh/);
  assert.deepEqual(hole.calls, []);
  assert.equal(store.doc, before);

  const solid = appFixture();
  await solid.run(open);
  assert.equal(findBody(store.doc, solid.id).node.t, "mesh");
  assert.deepEqual(solid.calls[0], ["dialog", info.report]);
});

test("a print-paint change during the probe cancels Replace even without a revision change", async () => {
  const { id, run, toasts, assets } = appFixture({ probe: () => {
    store.doc.printPaint = { slots: ["#000000", "#ff0000"], of: { selected: 1 } };
  } });
  const revision = store.revision;
  await run(file("box-40x30x20mm.stl"));
  assert.equal(store.revision, revision);
  assert.equal(findBody(store.doc, id).node.t, "prim");
  assert.equal(store.doc.printPaint.of[id], 1);
  assert.equal(store.undoStack.length, 0);
  assert.equal(assets.size, 0);
  assert.match(toasts[0]?.message ?? "", /The design changed/);
});

test("a group child is not a standalone replacement target", async () => {
  const { id, run, calls, toasts } = appFixture();
  store.doc.bodies = [{ id: "group", node: { t: "group", children: [{ id, node: box }] } }];
  const before = store.doc;
  await run(file("box-40x30x20mm.stl"));
  assert.equal(toasts[0]?.type, "err");
  assert.deepEqual(calls, []);
  assert.equal(store.doc, before);
});

test("multipart OBJ uses the normal dialog for a small part and the units toast otherwise", async () => {
  const name = "parts.obj", normal = fixture("tinkercad/two-objects.obj");
  const small = Buffer.from(normal.toString().replace(/^v (.+)$/gm, (_, coords) => "v " + coords.split(" ").map(v => Number(v) / 10).join(" ")));
  const dialog = appFixture({ unit: 25.4 });
  await dialog.run(file(name, small));
  assert.equal(dialog.calls[0][0], "dialog");
  assert.equal(findBody(store.doc, dialog.id).node.k, 25.4);
  assert.match(dialog.toasts[0]?.message ?? "", /skipped 1 other part/);
  const toast = appFixture();
  await toast.run(file(name, normal));
  assert.deepEqual(toast.calls.at(-1), ["import toast", name]);
});

test("an off-origin part aligns to the old local bottom-centre", () => {
  const bounds = { min: [20, -50, 15], max: [30, -30, 25] };
  assert.deepEqual(bottomCentre(bounds), [25, -40, 15]);
  assert.deepEqual(bottomCentreOffset(bounds), [-25, 40, -15]);
  assert.deepEqual(bottomCentreOffset(bounds, [8, -6, 11]), [-17, 34, -4]);
});

test("only Replace takes the first named solid of an ASCII STL", async () => {
  const first = fixture("box-40x30x20mm.stl").toString("utf8");
  const second = first.replace(/vertex ([\d.-]+)/g, (_, x) => "vertex " + (Number(x) + 70));
  const bytes = Buffer.from(first + "\n" + second);
  const replacement = await readReplacement({ name: "parts.stl", arrayBuffer: async () => bytes });
  assert.equal(replacement.parts, 2);
  assert.deepEqual(meshBounds(replacement.mesh).size, [40, 30, 20]);
  const full = await readMeshFile(bytes, "parts.stl");
  assert.deepEqual(meshBounds(full.mesh).size, [110, 30, 20]);
});

test("Replace uses the first OBJ part and preserves file units for 3MF", async () => {
  const obj = await readReplacement({ name: "parts.obj", arrayBuffer: async () => fixture("tinkercad/two-objects.obj") });
  assert.equal(obj.parts, 2);
  assert.deepEqual(meshBounds(obj.mesh).size, [20, 20, 20]);
  assert.equal(obj.info.unitFromFile, null);
  const name = "cube.3mf", bytes = fixture("judge/" + name);
  const saved = await readReplacement({ name, arrayBuffer: async () => bytes });
  const imported = await readMeshFile(bytes, name);
  assert.equal(saved.info.unitFromFile, imported.unitFromFile);
  assert.deepEqual(meshBounds(saved.mesh), meshBounds(imported.mesh));
});

test("a Layerscape 3MF starts with the same part as Insert even when its build order differs", async () => {
  const part = (id, size) => {
    const vertices = [[0, 0, 0], [size, 0, 0], [0, size, 0], [0, 0, size]]
      .map(([x, y, z]) => `<vertex x="${x}" y="${y}" z="${z}"/>`).join("");
    const triangles = [[0, 2, 1], [0, 1, 3], [0, 3, 2], [1, 2, 3]]
      .map(([a, b, c]) => `<triangle v1="${a}" v2="${b}" v3="${c}"/>`).join("");
    return `<object id="${id}"><mesh><vertices>${vertices}</vertices><triangles>${triangles}</triangles></mesh></object>`;
  };
  const model = `<model unit="millimeter"><metadata name="Application">Layerscape</metadata><resources>${part(1, 10)}${part(2, 20)}</resources><build><item objectid="2"/><item objectid="1"/></build></model>`;
  const zip = makeZip([{ name: "3D/3dmodel.model", data: new TextEncoder().encode(model) }]);
  const result = await readReplacement(file("kit.3mf", await zip.arrayBuffer()));
  assert.equal(result.parts, 2);
  assert.equal(result.info.unitFromFile, "millimeter");
  assert.deepEqual(meshBounds(result.mesh).size, [10, 10, 10]);
});

test("the kernel places the first STEP solid and a scaled mesh at the old local anchor", async () => {
  const kernel = await loadKernel(), bottom = [4, -7, 9];
  kernel.setAsset("assembly", "step", fixture("step-2-touching-cubes.step"));
  const mesh = await readMeshFile(fixture("box-40x30x20mm.stl"), "box.stl");
  kernel.setAsset("box", "mesh", packMesh(mesh.mesh));
  const results = kernel.buildBodies([
    { id: "step", rev: "step", node: { t: "step", asset: "assembly", bottom, firstPart: true, mods: [] } },
    { id: "mesh", rev: "mesh", node: { t: "mesh", asset: "box", bottom, k: 10, mods: [] } },
  ]);
  for (const result of results) {
    assert.equal(result.ok, true, result.error);
    const at = bottomCentre(result.mesh.bbox);
    assert.ok(Math.hypot(...at.map((v, i) => v - bottom[i])) <= 0.05);
  }
  assert.equal(results[0].mesh.stepParts, 2);
  assert.equal(results[0].mesh.solidCount, 1);
  assert.ok(Math.abs(results[0].mesh.volume - 1000) < 0.01);
  assert.ok(Math.abs(results[1].mesh.volume - 24_000_000) < 0.01);
});

test("Replace and Insert choose the same first STEP part after centering", async () => {
  const kernel = await loadKernel(), asset = "near-tie";
  const block = (w, x, z) => ({ node: { ...box, p: { w, d: 10, h: 10 } }, m: [...IDENTITY.slice(0, 12), x, 0, z, 1] });
  kernel.setAsset(asset, "step", kernel.exportStep([block(10, 20, 0.004), block(16, 0, 0.006)]));
  const node = { t: "step", asset };
  const nodes = [
    { ...node, parts: true, mods: [{ t: "keeppiece", src: "import", piece: 0, count: 2 }] },
    { ...node, bottom: [4, -7, 9], firstPart: true, mods: [] },
  ];
  const [inserted, replaced] = kernel.buildBodies(nodes.map((node, i) => ({ id: String(i), node })));
  assert.equal(inserted.ok, true, inserted.error);
  assert.equal(replaced.ok, true, replaced.error);
  assert.ok(Math.abs(inserted.mesh.volume - 1600) < 0.01);
  assert.ok(Math.abs(replaced.mesh.volume - inserted.mesh.volume) < 0.01);
});
