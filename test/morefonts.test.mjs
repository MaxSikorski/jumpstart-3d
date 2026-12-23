// The extra Text fonts load on first use (src/morefonts.js): the JumpStart original's fonts_more.js is read as data, never run; every picker lists
// all 140 names at once, a font's data comes the first time a text uses it, and only a body whose text uses it waits. The browser side (pickers, builds, the toast offline) is upstream2813.spec.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parseMoreFonts, usesMoreFonts, moreFontsIn, initMoreFonts } from "../src/morefonts.js";
import { FONT_GROUPS, fontSelect, fontHooks, fontEpoch, hasFont, registerFont, dropFont } from "../src/fonts.js";
import { KernelClient } from "../src/kernelClient.js";
import { splitFonts, helpersId, PRECACHED_FONTS } from "../tools/helper-files.mjs";
const FONTS_TEXT = readFileSync(new URL("../src/fonts_more.js", import.meta.url), "utf8");

test("all 140 fonts come out of his fonts_more.js with a name, a group and TrueType data", () => {
  const fonts = parseMoreFonts(FONTS_TEXT);
  assert.equal(fonts.length, 140);
  assert.equal(new Set(fonts.map((f) => f.key)).size, 140);
  for (const f of fonts) {
    assert.ok(f.name && f.group, f.key);
    assert.deepEqual([...Buffer.from(f.data, "base64").subarray(0, 4)], [0, 1, 0, 0], f.key + " is a TrueType font");
  }
  assert.ok(fonts.some((f) => f.key === "bangers" && /Bangers/.test(f.name)));
});

test("a damaged file is refused with a plain message", () => {
  assert.throws(() => parseMoreFonts("nothing here"), /no font list/);
  assert.throws(() => parseMoreFonts('export const MORE_FONTS = [{"key": "x", "name": "X", "group": "G"}];\nconst DATA = {\n};'), /no data for x/);
});

test("only text in a font other than sans, serif and mono needs the extra fonts", () => {
  const text = (font) => JSON.stringify({ t: "prim", kind: "text", p: { text: "Hi", font } });
  assert.equal(usesMoreFonts(text("sans")), false);
  assert.equal(usesMoreFonts(text("mono")), false);
  assert.equal(usesMoreFonts(JSON.stringify({ t: "prim", kind: "box", p: { w: 1 } })), false);
  assert.equal(usesMoreFonts(text("bangers")), true);
  assert.equal(usesMoreFonts(JSON.stringify({ mods: [{ t: "emboss", str: "A", font: "serif" }, { t: "emboss", str: "B", font: "lobster" }] })), true);
  assert.deepEqual(moreFontsIn(JSON.stringify([{ font: "lobster" }, { font: "sans" }, { font: "roboto" }, { font: "lobster" }])), ["lobster", "roboto"]);
});

test("the site's split: the 42 fonts of 3.0.8.62 in one file, each of the other 98 in its own, the same data as his file", () => {
  const all = new Map(parseMoreFonts(FONTS_TEXT).map((f) => [f.key, f])), { pack, files, list } = splitFonts(FONTS_TEXT);
  assert.equal(PRECACHED_FONTS.length, 42);
  const shared = parseMoreFonts(pack);
  assert.deepEqual(shared.map((f) => f.key), PRECACHED_FONTS);
  for (const f of shared) assert.deepEqual(f, all.get(f.key));
  assert.equal(files.size, 98);
  for (const [name, data] of files) assert.equal(data, all.get(/^fonts\/([a-z0-9]+)\.txt$/.exec(name)[1]).data);
  assert.deepEqual(list.map((f) => [f.key, f.name, f.group]), [...all.values()].map((f) => [f.key, f.name, f.group])); // his order
  for (const f of list) assert.equal(f.file, f.pack ? "fonts_more.js" : "fonts/" + f.key + ".txt");
  assert.throws(() => splitFonts(FONTS_TEXT, ["bangers", "nosuchfont"]), /no font "nosuchfont"/);
  assert.notEqual(helpersId(() => "a", { x: "on-use" }), helpersId(() => "b", { x: "on-use" }));
});

// the page side, with a stand-in worker: what goes to the worker and when
const SPLIT = splitFonts(FONTS_TEXT);
const siteFile = async (f) => (f === "fonts_more.js" ? SPLIT.pack : SPLIT.files.get(f));
const textNode = (font) => ({ t: "prim", kind: "text", p: { text: "Hi", size: 10, h: 2, font }, mods: [] });
const item = (id, node) => ({ id, key: JSON.stringify(node), node });
const tick = () => new Promise((ok) => setTimeout(ok, 0));
function rig(helperAsset) {
  for (const f of SPLIT.list) if (hasFont(f.key)) dropFont(f.key); // fonts.js is shared by the tests in this file
  const k = new KernelClient({}), posted = [], toasts = [], synced = [], asked = [];
  k.ready = true;
  k.watchdogMs = 1; k.stalled = () => {}; // no real worker to time out or restart
  k.canAddHelper = () => false; // one engine (several at once have their own tests)
  k.worker = { postMessage: (m) => posted.push(m) };
  const app = { kernel: k, toast: (m) => toasts.push(m), scene: { doc: { bodies: [] }, views: new Map(), sync: (d) => synced.push(d) } };
  const fonts = initMoreFonts(app, { helperAsset: (f) => { asked.push(f); return helperAsset(f); }, helperFailText: () => "reload", list: SPLIT.list });
  const builds = () => posted.filter((m) => m.type === "build").map((m) => m.bodies.map((b) => b.id));
  const sent = () => posted.filter((m) => m.type === "asset" && m.kind === "font").map((m) => m.id);
  const done = () => { clearTimeout(k.watchdog); clearTimeout(k.noteTimer); k.inflight = null; };
  return { app, k, posted, toasts, synced, asked, fonts, builds, sent, done };
}
const box = { t: "prim", kind: "box", p: { w: 1, d: 1, h: 1 }, mods: [] };

test("a damaged fonts file: the box builds at once, the text waits, then builds in Rounded sans after one toast", async () => {
  const r = rig(async () => "not the fonts file");
  r.k.request([item("t", textNode("bangers")), item("b", box)]);
  assert.deepEqual(r.builds(), [["b"]]); // only the body that needs no extra font went
  r.done();
  assert.equal(await r.fonts.load(["bangers"]), false);
  await tick();
  assert.deepEqual(r.builds(), [["b"], ["t"]]); // the wait ended and the text went (the worker falls back to Rounded sans)
  assert.equal(r.fonts.state("bangers"), "failed");
  assert.equal(r.k.fontless(item("t", textNode("bangers")).key), true); // the stand-in shape is not saved in the browser
  assert.equal(r.toasts.length, 1);
  r.done();
  await r.fonts.load(["bangers", "roboto"]); // a later failure (a picker trying again, another font) says nothing more
  assert.equal(r.toasts.length, 1);
  r.done();
});

test("a text loads and sends only its own font; two fonts of the shared file read it once", async () => {
  const r = rig(siteFile);
  r.k.request([item("t", textNode("roboto"))]);
  assert.deepEqual(r.asked, ["fonts/roboto.txt"]);
  await tick();
  assert.deepEqual(r.builds(), [["t"]]);
  assert.deepEqual(r.sent(), ["font:roboto"]);
  assert.ok(r.posted.findIndex((m) => m.type === "asset") < r.posted.findIndex((m) => m.type === "build")); // the font first
  assert.equal(hasFont("roboto"), true); assert.equal(hasFont("poppins"), false);
  r.done();
  assert.equal(await r.fonts.load(["bangers", "lobster", "sans", "user-abc", "nosuchfont"]), true); // names that are not on the list are ignored
  assert.deepEqual(r.asked, ["fonts/roboto.txt", "fonts_more.js"]);
  assert.deepEqual(r.sent(), ["font:roboto", "font:bangers", "font:lobster"]);
  assert.equal(r.posted.some((m) => m.type === "clear"), false);
  assert.equal(r.toasts.length, 0);
  r.done();
});

test("a body waits only for its own fonts: one whose font is slow holds up nobody else", async () => {
  let slow; const r = rig((f) => (f === "fonts/roboto.txt" ? new Promise((ok) => { slow = () => ok(SPLIT.files.get(f)); }) : siteFile(f)));
  r.k.request([item("slow", textNode("roboto")), item("quick", textNode("poppins"))]);
  assert.deepEqual(r.builds(), []);
  await tick(); await tick();
  assert.deepEqual(r.builds(), [["quick"]]);
  r.done();
  slow(); await tick(); await tick();
  assert.deepEqual(r.builds(), [["quick"], ["slow"]]);
  r.done();
});

test("an unknown font, or one of your own that did not come with the design, holds up nothing and is never saved in the browser", () => {
  const r = rig(siteFile);
  r.k.request([item("t", textNode("user-abc123"))]);
  assert.deepEqual(r.builds(), [["t"]]);
  assert.deepEqual(r.asked, []);
  assert.equal(r.k.fontless(item("t", textNode("user-abc123")).key), true);
  assert.equal(r.k.fontless(item("t", textNode("sans")).key), false);
  r.done();
});

test("a font that arrives after text was built in Rounded sans: that text is forgotten and built again, other bodies are kept", async () => {
  let online = false;
  const r = rig(async (f) => { if (!online) throw new Error("offline"); return siteFile(f); });
  const t = item("t", textNode("bangers")), s = item("s", textNode("sans")), o = item("o", textNode("roboto"));
  r.k.request([t, s]);
  r.done();
  await r.fonts.load(["bangers"]);
  for (const it of [t, s, o]) r.k.meshes.set(it.key, { ok: true });
  const tv = { key: t.key }, sv = { key: s.key };
  r.app.scene.views.set("t", tv); r.app.scene.views.set("s", sv);
  const helper = []; r.k.helpers = [{ ready: true, inflight: [t], worker: { postMessage: (m) => helper.push(m) } }];
  online = true;
  assert.equal(await r.fonts.load(["bangers"]), true); // a font picker opened, now online
  assert.equal(r.k.meshes.has(t.key), false);
  assert.equal(r.k.meshes.has(s.key), true);
  assert.equal(r.k.meshes.has(o.key), true); // text in another font is not touched
  assert.ok(r.posted.some((m) => m.type === "clear"));
  assert.ok(helper.some((m) => m.type === "clear")); // every engine forgets it
  assert.ok(r.k.stale.has(t.key));
  assert.equal(r.synced.length, 1);
  assert.equal(tv.key, null); // its view redraws with the new mesh
  assert.equal(sv.key, s.key);
  assert.deepEqual(r.sent(), ["font:bangers"]);
  r.k.helpers = []; r.done();
});

test("a font that arrives while a Rounded sans build of the text is with the worker: that reply is dropped and the text built again", async () => {
  let online = false;
  const r = rig(async (f) => { if (!online) throw new Error("offline"); return siteFile(f); });
  await r.fonts.load(["bangers"]); // offline: failed, so text in it now builds in Rounded sans
  r.done();
  const t = item("t", textNode("bangers"));
  r.k.request([t]);
  assert.deepEqual(r.builds(), [["t"]]); // the fallback build is in flight
  const req = r.k.inflightReq;
  online = true;
  assert.equal(await r.fonts.load(["bangers"]), true); // a picker gets the font before the reply
  r.k.handle({ type: "built", req, results: [{ id: "t", rev: t.key, ok: true, mesh: "rounded sans" }] });
  assert.equal(r.k.meshes.has(t.key), false); // the fallback shape is not kept
  assert.deepEqual(r.builds(), [["t"], ["t"]]); // and the text went to the worker again (now with the font)
  r.k.handle({ type: "built", req: r.k.inflightReq, results: [{ id: "t", rev: t.key, ok: true, mesh: "bangers" }] });
  assert.equal(r.k.meshes.get(t.key).mesh, "bangers");
  r.done();
});

test("sketch text the page draws before its font is in: the font is fetched once and the sketch drawn again", async () => {
  const r = rig(siteFile), before = fontEpoch();
  fontHooks.want("roboto"); fontHooks.want("roboto"); fontHooks.want("sans"); fontHooks.want("user-abc");
  assert.deepEqual(r.asked, ["fonts/roboto.txt"]);
  await r.fonts.load(["roboto"]);
  assert.equal(r.synced.length, 1);
  assert.ok(fontEpoch() > before); // outlines cached before that are out of date
  r.done();
});

// a stand-in for the page's select, enough for fontSelect
class El {
  constructor(tag) { this.tag = tag; this.children = []; this.handlers = []; }
  setAttribute() {}
  append(...n) { this.children.push(...n); }
  prepend(...n) { this.children.unshift(...n); }
  get options() { return this.children.flatMap((c) => (c.tag === "optgroup" ? c.children : [c])); }
  querySelectorAll(tag) { return this.children.filter((c) => c.tag === tag); }
  get value() { return this.tag === "select" ? (this.picked ?? (this.options.find((o) => o.selected) || this.options[0]).value) : this.val; }
  set value(v) { if (this.tag !== "select") this.val = v; else this.picked = this.options.some((o) => o.value === v) ? v : ""; }
  addEventListener(type, fn) { if (type === "change") this.handlers.push(fn); }
  dispatchEvent() { let stop = false; for (const fn of this.handlers) { fn({ stopImmediatePropagation: () => { stop = true; } }); if (stop) return; } this.onchange?.(); }
  pick(v) { this.value = v; this.dispatchEvent(); }
}
test("a font picker lists all 143 fonts at once and loads none; picking one loads that one only", async () => {
  globalThis.document = { createElement: (tag) => new El(tag) };
  const r = rig(siteFile), told = [];
  const s = fontSelect("f", "sans"); s.onchange = () => told.push(s.value);
  assert.equal(s.options.length, 143);
  assert.deepEqual(r.asked, []);
  s.pick("roboto");
  assert.deepEqual(told, ["roboto"]);
  assert.deepEqual(r.asked, ["fonts/roboto.txt"]);
  await r.fonts.load(["roboto"]);
  fontSelect("g", "roboto"); // a picker for text in a font that is in
  assert.deepEqual(r.asked, ["fonts/roboto.txt"]);
  r.done();
});

test("a picker opened after a failed load tries that font again, quietly", async () => {
  let online = false;
  const r = rig(async (f) => { if (!online) throw new Error("offline"); return siteFile(f); });
  await r.fonts.load(["roboto"]);
  assert.equal(r.fonts.state("roboto"), "failed");
  online = true;
  fontSelect("f", "sans");
  await tick();
  assert.equal(r.fonts.state("roboto"), "ready");
  assert.equal(r.toasts.length, 1);
  r.done();
});

test("Load your own font works in the same picker: the tool hears about the font once it is loaded, and nothing is fetched", async () => {
  const r = rig(siteFile), told = [];
  let give; fontHooks.load = () => new Promise((ok) => { give = ok; });
  try {
    const s = fontSelect("f", "roboto2"); s.value = "poppins"; s.onchange = () => told.push(s.value);
    s.pick("poppins"); r.asked.length = 0; told.length = 0;
    s.pick("__load");
    assert.equal(s.value, "poppins"); // back on the old font while the file is chosen
    assert.deepEqual(told, []);
    registerFont("user-abc123", new Uint8Array(8), "My own", "Your fonts");
    give("user-abc123"); await tick();
    assert.deepEqual(told, ["user-abc123"]);
    assert.equal(s.value, "user-abc123");
    assert.equal(s.children[0].label, "Your fonts");
    assert.deepEqual(r.asked, []);
    assert.equal(fontSelect("g", "user-abc123").children[0].label, "Your fonts"); // first in the next picker too
    dropFont("user-abc123"); // another design: no picker offers it any more
    assert.equal(hasFont("user-abc123"), false);
    assert.equal(FONT_GROUPS.some(([g]) => g === "Your fonts"), false);
    assert.equal(fontSelect("h", "sans").options.some((o) => o.value === "user-abc123"), false);
  } finally { fontHooks.load = null; }
  r.done();
});
