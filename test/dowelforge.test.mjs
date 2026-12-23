// Dowel Connector Forge (src/dowelforge.js, src/dowelforge.html; the JumpStart original 3.0.8.90). The page reads project files made
// elsewhere and runs in a sandboxed frame, so what it sends into the design is outside data. No browser: the frame's own look and its
// buttons are checked in test/upstream30890.spec.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
registerHooks({ load: (url, ctx, next) => (/\.(html|txt)$|\/fonts_more\.js$/.test(url) ? { format: "module", source: "export default \"\"", shortCircuit: true } : next(url, ctx)) }); // the helper pages are text that esbuild builds in
await import("./bridgenode.mjs"); // module hooks and browser stand-ins
const { cleanForge, forgeBodies } = await import("../src/dowelforge.js");

const src = readFileSync(new URL("../src/dowelforge.js", import.meta.url), "utf8");
const html = readFileSync(new URL("../src/dowelforge.html", import.meta.url), "utf8");
const arm = (o = {}) => ({ a: [0, 0, 1], u: [1, 0, 0], v: [0, 1, 0], n: 0, ai: 5, ao: 7.4, aiC: 5, aoC: 7.4, s: 6, L: 22, ch: 0.6, depth: 16, ribs: true, ribN: 3, ribH: 0.35, ribW: 0.9, pin: true, pr: 1.5, zp: 15, ...o });
const spec = (arms = [arm()]) => ({ hub: "sphere", Rc: 9, arms });
const connector = (o = {}) => ({ kind: "connector", name: "Elbow", spec: spec(), ...o });
const structure = (o = {}) => ({ kind: "structure", name: "Frame", V: [[0, 0, 0], [100, 0, 0]], E: [[0, 1]], F: [], allow: 1, dowel: { d: 9.5, n: 0 }, joints: [{ i: 0, label: "A", spec: spec() }, null], cuts: [{ a: 0, b: 1, L: 100, cut: 87, sa: 6, sb: 6 }], ...o });
const numbers = (x) => (typeof x === "number" ? [x] : x && typeof x === "object" ? Object.values(x).flatMap(numbers) : []);

test("a good connector and a good frame come in as bodies with finite numbers", () => {
  const c = forgeBodies(cleanForge(connector()));
  assert.equal(c.connectors.length, 1);
  const s = forgeBodies(cleanForge(structure()));
  assert.deepEqual([s.connectors.length, s.dowels.length, s.short], [1, 1, 0]);
  assert.equal(s.dowels[0].node.p.h, 87);
  for (const v of numbers([c, s])) assert.ok(Number.isFinite(v));
});

test("hostile designs are refused with a plain message, never brought in", () => {
  const many = (n, x) => Array.from({ length: n }, () => x);
  const bad = {
    "nothing": null, "a text": "x", "an unknown kind": { kind: "other" }, "empty": {}, "no spec": connector({ spec: null }),
    "NaN size": connector({ spec: spec([arm({ ai: NaN })]) }), "a size as text": connector({ spec: spec([arm({ L: "22" })]) }), "an endless size": connector({ spec: spec([arm({ L: Infinity })]) }),
    "a null arm": connector({ spec: spec([null]) }), "65 arms": connector({ spec: spec(many(65, arm())) }), "arms not a list": connector({ spec: { ...spec(), arms: { length: 1e9 } } }),
    "zero-length direction": connector({ spec: spec([arm({ a: [0, 0, 0] })]) }), "flat frame": connector({ spec: spec([arm({ u: [0, 0, 1] })]) }), "mirrored frame": connector({ spec: spec([arm({ u: [0, 1, 0], v: [1, 0, 0] })]) }),
    "socket wider than its arm": connector({ spec: spec([arm({ ai: 9 })]) }), "stop past the mouth": connector({ spec: spec([arm({ s: 40 })]) }), "a million ribs": connector({ spec: spec([arm({ ribN: 1e6 })]) }),
    "no joints at all": structure({ V: [] }), "a bad joint index": structure({ joints: [{ i: 7, label: "A", spec: spec() }] }), "a bad rod index": structure({ cuts: [{ a: 0, b: -1, cut: 5, sa: 1, sb: 1 }] }),
    "a null rod": structure({ cuts: [null] }), "NaN joint": structure({ V: [[0, NaN, 0], [1, 0, 0]] }), "no dowel": structure({ dowel: null }), "too many joints": structure({ V: many(5001, [0, 0, 0]) }),
    "too many shapes": structure({ joints: many(300, { i: 0, label: "A", spec: spec(many(64, arm({ ribN: 60 }))) }) }),
  };
  for (const [name, data] of Object.entries(bad)) assert.throws(() => cleanForge(data), (e) => e.constructor === Error && e.message.length > 5, name);
});

test("a rod between two joints in one place is left out and counted, not built flat", () => {
  const s = forgeBodies(cleanForge(structure({ V: [[5, 5, 5], [5, 5, 5]] })));
  assert.deepEqual([s.dowels.length, s.short], [0, 1]);
});

test("only known fields get through, and names are short plain text", () => {
  const d = cleanForge(connector({ name: "x\u0000\n".repeat(100), extra: 1, spec: { ...spec(), node: { t: "mesh" } } }));
  assert.ok(d.name.length <= 60 && !/[\u0000-\u001f]/.test(d.name));
  assert.deepEqual(Object.keys(d).sort(), ["kind", "name", "spec"]);
  assert.deepEqual(Object.keys(d.spec).sort(), ["Rc", "arms", "hub"]);
});

test("the frame is sandboxed without the app's rights, and only its own messages count", () => {
  assert.deepEqual(src.match(/setAttribute\("sandbox", "([^"]*)"\)/)?.[1].split(" ").sort(), ["allow-downloads", "allow-modals", "allow-scripts"]);
  assert.ok(src.indexOf('setAttribute("sandbox"') < src.indexOf("ifr.srcdoc ="), "sandboxed before the page is put in");
  assert.match(src, /e\.source !== ifr\.contentWindow/);
  assert.match(src, /const data = cleanForge\(raw\)/);
});

test("the page escapes ids and names, and rebuilds an opened project from checked fields", () => {
  assert.doesNotMatch(html, /\$\{d\.id\}/);
  assert.doesNotMatch(html, /<b>\$\{m\.name/);
  const line = (start) => html.split("\n").find((l) => l.startsWith(start));
  const { okDowels, sameKind } = new Function("nid", line("const okDowels=") + "\n" + line("const sameKind=") + "\nreturn {okDowels,sameKind};")(() => "new");
  assert.deepEqual(okDowels([{ id: '"><img src=x onerror=alert(1)>', name: "a", d: 10, n: 0 }, null, { id: "d1", name: "b", d: "9" }, { id: "d2", name: "sq", d: 6, n: 4 }]), [{ id: "new", name: "a", d: 10, n: 0 }, { id: "d2", name: "sq", d: 6, n: 4 }]);
  for (const x of [null, 5, {}, [], [{ d: NaN }]]) assert.equal(okDowels(x), null);
  assert.deepEqual(sameKind({ clear: 0.25, hub: "sphere", ribs: false, arms: [] }, { clear: "<b>", hub: "none", ribs: true, arms: [1], evil: 1 }), { hub: "none", ribs: true });
});
