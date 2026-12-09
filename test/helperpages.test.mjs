// Needs a fresh `node build.mjs` (npm test's pretest runs it). The helper files (tools/helper-files.mjs) must be files on the site, in the right
// service-worker list, and inline in the single file only; the on-use mode must stay out of the install list.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { HELPER_FILES, STAMP, helperLists, fillHelperSlots } from "../tools/helper-files.mjs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const site = readdirSync(new URL("../docs/", import.meta.url)).filter((f) => f.endsWith(".js")).map((f) => read("docs/" + f)).join("\n");
const single = read("dist/jumpstart-3d.html"), sw = read("docs/sw.js");
const slot = (name, source) => JSON.parse(source.match(new RegExp(`const ${name} = (\\[.*?\\]);`))[1]);
const onDisk = readdirSync(new URL("../docs/helpers/", import.meta.url)).sort();

test("docs/helpers holds exactly the files listed in HELPER_FILES", () => {
  assert.deepEqual(onDisk, Object.keys(HELPER_FILES).sort());
});

test("docs/sw.js lists each helper file in the slot of its mode, and nowhere else", () => {
  const precache = slot("HELPERS", sw), onUse = slot("ON_USE", sw);
  for (const f of onDisk) {
    const inPre = precache.includes("helpers/" + f), inUse = onUse.includes("helpers/" + f);
    assert.equal(inPre, HELPER_FILES[f] === "precache", f);
    assert.equal(inUse, HELPER_FILES[f] === "on-use", f);
  }
  assert.equal([...precache, ...onUse].filter((f) => f.startsWith("helpers/")).length, onDisk.length);
});

test("Marble Run Maker is a first-open module on the site and is built into the single file", () => {
  const files = readdirSync(new URL("../docs/", import.meta.url));
  const marble = files.find((f) => /^marble-.*\.js$/.test(f));
  assert.ok(marble);
  assert.ok(slot("ON_USE", sw).includes(marble));
  assert.ok(!slot("HELPERS", sw).includes(marble));
  assert.ok(!read("docs/index.html").includes(marble));
  assert.ok(!read("docs/app.js").includes("mr-send-go"));
  assert.ok(read("docs/" + marble).includes("mr-send-go"));
  assert.ok(single.includes("mr-send-go"));
});

// jumpstart-3d: the JumpStart original 3.0.8.4-3.0.8.62's extras load on first use too (build.mjs lazyModule). The big ones (Scan Studio, the
// shape library's picture sheet kitthumbs.js) are kept by the service worker on first use; the small Academy window (academy.js) and Send to
// Class Quest's code stream (beamcode.js) are saved at install (lazy-precache), so they work offline after a first visit. Each probe is text only that module carries.
const kitSheet = read("src/kitthumbs.js").match(/sheet: "data:image\/webp;base64,([A-Za-z0-9+/]+)/)?.[1] || ""; // jumpstart-3d
const ON_USE_MODULES = { // jumpstart-3d: chunk name → a string only that module carries
  scanstudio: "JS3DSCAN1", // the .jsscan file header
  kitthumbs: kitSheet.length > 100120 ? kitSheet.slice(100000, 100120) : "", // a piece from the middle of the picture sheet
};
const PRECACHE_LAZY_MODULES = { // jumpstart-3d: lazy-precache: not at startup, saved at install
  beamcode: "Scan a recording", // a label of the code stream's own reader
  academy: "Profiles on this computer", // the Academy window's profile chooser
};
for (const [name, probe, atInstall] of [...Object.entries(ON_USE_MODULES), ...Object.entries(PRECACHE_LAZY_MODULES).map(([n, p]) => [n, p, true])]) {
  test(`${name}: a first-open module on the site (${atInstall ? "saved by the service worker at install" : "kept by the service worker on first use"}) and built into the single file`, () => { // jumpstart-3d
    const files = readdirSync(new URL("../docs/", import.meta.url));
    const chunk = files.find((f) => new RegExp(`^${name}-[A-Za-z0-9_]+\\.js$`).test(f));
    assert.ok(chunk, `docs/ has no ${name}-<hash>.js chunk`);
    assert.ok(probe, `no probe text for ${name}`);
    assert.equal(slot("ON_USE", sw).includes(chunk), !atInstall, `${chunk} is ${atInstall ? "not " : ""}in the service worker's ON_USE list`);
    assert.equal(slot("HELPERS", sw).includes(chunk), !!atInstall, `${chunk} is ${atInstall ? "" : "not "}saved at install`);
    assert.ok(!read("docs/index.html").includes(chunk), `${chunk} is not preloaded by the page`);
    for (const f of files.filter((x) => x.endsWith(".js") && x !== chunk)) assert.ok(!read("docs/" + f).includes(probe), `${f} must not carry ${name}`);
    assert.ok(read("docs/" + chunk).includes(probe), `${chunk} carries ${name}`);
    assert.ok(single.includes(probe), `the single file carries ${name}`);
  });
}

test("every split chunk on the site is in exactly one service-worker list; only the big extras wait for first use", () => { // jumpstart-3d
  const chunks = readdirSync(new URL("../docs/", import.meta.url)).filter((f) => /^[A-Za-z0-9_]+-[A-Za-z0-9_]+\.js$/.test(f));
  const precache = slot("HELPERS", sw), onUse = slot("ON_USE", sw);
  for (const f of chunks) assert.equal(Number(precache.includes(f)) + Number(onUse.includes(f)), 1, f);
  for (const f of onUse) assert.ok(f.startsWith("helpers/") || chunks.includes(f), `ON_USE names ${f}, which is not on the site`);
  // any other first-use chunk needs its own test above // jumpstart-3d: the Academy window and the code stream are saved at install now
  const extras = onUse.filter((f) => !f.startsWith("helpers/")).map((f) => f.replace(/-[A-Za-z0-9_]+\.js$/, "")).sort();
  assert.deepEqual(extras, ["kitthumbs", "marble", "scanstudio"]);
});

test("every helper file carries the build stamp the app checks, the same id in each", () => {
  const ids = new Set(onDisk.map((f) => read("docs/helpers/" + f).match(new RegExp("^" + STAMP + "([0-9a-f]{10})\\n"))?.[1]));
  assert.equal(ids.size, 1);
  assert.ok(!ids.has(undefined));
  assert.ok(site.includes(`"${[...ids][0]}"`), "the site bundles are built with the same id");
});

for (const f of onDisk) {
  test(`${f}: a copy on the site, inline only in the single file`, () => {
    const text = read("docs/helpers/" + f).replace(new RegExp("^" + STAMP + "[0-9a-f]+\\n"), "");
    assert.equal(text, read("src/" + f));
    // runs of plain characters, so string escaping in the bundle cannot change them. The site check uses the start and the end of the
    // file (each helper's own wrapper): helper-three.html is three.js itself, so its middle can match the site's own three.js chunk.
    const run = (s) => s.match(/[A-Za-z0-9 _.,;:()=+-]{60}/)?.[0];
    const head = run(text.slice(150)), tail = [...text.slice(-20000).matchAll(/[A-Za-z0-9 _.,;:()=+-]{60}/g)].pop()?.[0];
    const probes = [head, tail, ...Array.from({ length: 8 }, (_, i) => run(text.slice(Math.floor(text.length * (i + 0.5) / 8))))].filter(Boolean);
    assert.ok(head && tail, "enough plain text to sample in " + f);
    assert.ok(!site.includes(head) && !site.includes(tail), "docs/app.js must not carry " + f);
    assert.ok(probes.every((x) => single.includes(x)), "the single file must carry " + f);
  });
}

test("a file in on-use mode is left out of the install list and is the only one in ON_USE", () => {
  const pages = Object.fromEntries(Object.entries(HELPER_FILES).filter(([, mode]) => mode === "precache"));
  const lists = helperLists({ ...pages, "big-data.json": "on-use" });
  assert.ok(!lists.precache.includes("helpers/big-data.json"));
  assert.deepEqual(lists.onUse, ["helpers/big-data.json"]);
  assert.deepEqual(lists.precache, Object.keys(pages).map((f) => "helpers/" + f));
  const filled = fillHelperSlots(read("src/sw.js"), lists);
  assert.ok(!slot("HELPERS", filled).includes("helpers/big-data.json"));
  assert.deepEqual(slot("ON_USE", filled), ["helpers/big-data.json"]);
});

test("the extra fonts are saved quietly after the engine is ready; the Floor Planner and Neon Sign Builder pages only when opened (Max, 2026-10-30 and 2026-11-05)", () => {
  assert.deepEqual(helperLists().onUse, ["helpers/floorplan.html", "helpers/layerscape.html", "helpers/pose_model.txt", "helpers/tfjs_esm.txt", "helpers/gameplayer.bundle.txt", "helpers/neon.html"]);
  assert.deepEqual(helperLists().precache.sort(), ["helpers/chisel.html", "helpers/flexigen.html", "helpers/fonts_more.js", "helpers/helper-three.html", "helpers/meshstep.html"]);
});

test("an unknown mode is refused", () => {
  assert.throws(() => helperLists({ "x.js": "later" }), /mode "later"/);
});
