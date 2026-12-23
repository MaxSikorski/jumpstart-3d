// Fonts of your own (src/fontguard.js): "Load your own font" and the fonts inside a design someone else made. The good fonts are the app's own
// (src/fontsub), a WOFF packed here and an OpenType font written by opentype.js; the bad ones are those files with the numbers changed that the
// parser would trust. Every refusal must be quick: the parser itself would loop or fill the memory on several of them.
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { readFileSync, readdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

const OPENTYPE = new URL("../third_party/opentype.js/dist/opentype.module.js", import.meta.url).href;
registerHooks({ resolve: (spec, ctx, next) => (spec === "opentype.js" ? { url: OPENTYPE, format: "module", shortCircuit: true } : next(spec, ctx)) });
const { readFontFile } = await import("../src/textgeo.js");
const opentype = (await import(OPENTYPE)).default;
const { checkUserFont, cleanFontAssets, userFontKey, fontAssetKey, toBase64, FONT_LIMITS } = await import("../src/fontguard.js");

const file = (name) => new Uint8Array(readFileSync(new URL("../src/fontsub/more/" + name + ".ttf", import.meta.url)));
const lobster = file("lobster");
const check = (u8, name) => checkUserFont(u8, name, readFontFile);
const dv = (u8) => new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
const table = (u8, tag) => { const v = dv(u8); for (let i = 0, p = 12; i < v.getUint16(4); i++, p += 16) if (String.fromCharCode(...u8.subarray(p, p + 4)) === tag) return { p, at: v.getUint32(p + 8), size: v.getUint32(p + 12) }; };
const edit = (u8, fn) => { const c = u8.slice(); fn(dv(c), c); return c; };
// the same font with one table replaced (the new one goes at the end)
function withTable(u8, tag, data) {
  const at = (u8.length + 3) & ~3, c = new Uint8Array(at + data.length), { p } = table(u8, tag);
  c.set(u8); c.set(data, at); dv(c).setUint32(p + 8, at); dv(c).setUint32(p + 12, data.length);
  return c;
}
const refused = (u8, why = /couldn't be read as a font/) => {
  const t0 = performance.now(), r = check(u8, "x.ttf"), ms = performance.now() - t0;
  assert.equal(r.ok, false); assert.match(r.error, why); assert.ok(ms < 3000, "refused in " + Math.round(ms) + " ms");
};

function woff(u8, change = () => {}) {
  const v = dv(u8), n = v.getUint16(4), parts = [];
  for (let i = 0, p = 12; i < n; i++, p += 16) {
    const raw = u8.subarray(v.getUint32(p + 8), v.getUint32(p + 8) + v.getUint32(p + 12)), z = new Uint8Array(deflateSync(raw));
    parts.push({ tag: u8.subarray(p, p + 4), sum: v.getUint32(p + 4), size: raw.length, data: z.length < raw.length ? z : raw });
  }
  const out = new Uint8Array(44 + n * 20 + parts.reduce((s, t) => s + ((t.data.length + 3) & ~3), 0)), o = dv(out);
  out.set([0x77, 0x4f, 0x46, 0x46]); out.set(u8.subarray(0, 4), 4); o.setUint32(8, out.length); o.setUint16(12, n);
  let at = 44 + n * 20;
  parts.forEach((t, i) => { const p = 44 + i * 20; out.set(t.tag, p); o.setUint32(p + 4, at); o.setUint32(p + 8, t.data.length); o.setUint32(p + 12, t.size); o.setUint32(p + 16, t.sum); out.set(t.data, at); at += (t.data.length + 3) & ~3; });
  change(o, out);
  return out;
}

// a small OpenType (CFF) font: a square for a few letters
function otf() {
  const square = () => { const p = new opentype.Path(); p.moveTo(0, 0); p.lineTo(500, 0); p.lineTo(500, 700); p.lineTo(0, 700); p.closePath(); return p; };
  const glyphs = [new opentype.Glyph({ name: ".notdef", unicode: 0, advanceWidth: 600, path: new opentype.Path() }),
    ...["A", "B", "a", "b", "0"].map((c) => new opentype.Glyph({ name: c, unicode: c.charCodeAt(0), advanceWidth: 600, path: square() }))];
  return new Uint8Array(new opentype.Font({ familyName: "Square", styleName: "Bold", unitsPerEm: 1000, ascender: 800, descender: -200, glyphs }).toArrayBuffer());
}

test("all of the app's own 140 extra fonts pass, as they are", () => {
  const files = readdirSync(new URL("../src/fontsub/more/", import.meta.url)).filter((f) => f.endsWith(".ttf"));
  assert.equal(files.length, 140);
  for (const f of files) { const u8 = file(f.slice(0, -4)), r = check(u8, f); assert.equal(r.ok, true, f + ": " + r.error); assert.equal(r.bytes, u8); }
});

test("a font gets the JumpStart original's key (the same file twice is one font) and its own name", () => {
  const r = check(lobster, "whatever.ttf");
  assert.match(r.key, /^user-[0-9a-z]{2,24}$/);
  assert.equal(r.key, userFontKey(file("lobster")));
  assert.notEqual(r.key, check(file("anton"), "x").key);
  assert.match(r.name, /JumpStart/);
});

test("a WOFF comes back as the font inside it, letter for letter", () => {
  const packed = woff(lobster), r = check(packed, "x.woff");
  assert.equal(r.ok, true, r.error);
  assert.equal(r.key, userFontKey(packed));
  const d = (u8) => readFontFile(u8).font.getPath("Ag8", 0, 0, 100).toPathData(3);
  assert.equal(d(r.bytes), d(lobster));
  assert.equal(check(r.bytes, "x").ok, true); // opened again from the design
});

test("an OpenType (CFF) font passes", () => { const r = check(otf(), "square.otf"); assert.equal(r.ok, true, r.error); assert.match(r.name, /Square/); });

test("what is not a usable font gets a plain sentence, never an exception", () => {
  for (const junk of [null, "text", new Uint8Array(0), new Uint8Array(500), new TextEncoder().encode("this is not a font at all")]) refused(junk);
  refused(new Uint8Array([0x77, 0x4f, 0x46, 0x32, ...new Uint8Array(60)]), /WOFF2/);
  refused(new Uint8Array(FONT_LIMITS.BYTES + 1), /very big/);
  for (let cut = 0; cut < lobster.length; cut += 997) assert.equal(check(lobster.slice(0, cut), "cut").ok, false, "cut at " + cut);
});

test("random damage never throws", () => {
  let seed = 7; const rnd = (n) => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) % n;
  for (const good of [file("anton"), otf(), woff(file("bebas"))]) for (let i = 0; i < 60; i++) {
    const r = check(edit(good, (v, u8) => { for (let j = 0; j < 4; j++) u8[rnd(j < 2 ? 400 : u8.length)] = rnd(256); }), "x");
    assert.equal(typeof r.ok, "boolean");
  }
});

test("a WOFF that claims or unpacks to too much is refused", () => {
  refused(woff(lobster, (v) => v.setUint32(44 + 12, 0xfffffff0)), /very big/);
  refused(woff(lobster, (v) => v.setUint32(44 + 4, 0xfffffff0)));
  // a table whose data unpacks far past the size it claims
  refused(woff(lobster, (v, u8) => { const n = v.getUint16(12); for (let i = 0; i < n; i++) { const p = 44 + i * 20; if (v.getUint32(p + 8) + 40 < v.getUint32(p + 12)) { v.setUint32(p + 12, v.getUint32(p + 8) + 1); return; } } }));
});

test("table numbers the parser would loop over are refused", () => {
  refused(edit(lobster, (v) => v.setUint16(4, 60000)));
  refused(edit(lobster, (v) => v.setUint32(table(lobster, "glyf").p + 8, 0xffffff00)));
  refused(edit(lobster, (v) => v.setUint16(table(lobster, "head").at + 18, 0))); // units per em
  refused(edit(lobster, (v) => v.setUint16(table(lobster, "name").at + 2, 65535)));
  // a character map with one group of four thousand million characters
  const cmap = new Uint8Array(12 + 16 + 12), v = dv(cmap);
  v.setUint16(2, 1); v.setUint16(4, 3); v.setUint16(6, 10); v.setUint32(8, 12);
  v.setUint16(12, 12); v.setUint32(16, 28); v.setUint32(24, 1); v.setUint32(28, 0); v.setUint32(32, 0xffffffff);
  refused(withTable(lobster, "cmap", cmap));
  // and one of overlapping ranges: 8000 times all of 0-65535
  const segs = 8000, c4 = new Uint8Array(12 + 16 + segs * 8), w = dv(c4);
  w.setUint16(2, 1); w.setUint16(4, 3); w.setUint16(6, 1); w.setUint32(8, 12); w.setUint16(12, 4); w.setUint16(12 + 6, segs * 2);
  for (let i = 0; i < segs; i++) w.setUint16(12 + 14 + i * 2, 65535);
  refused(withTable(lobster, "cmap", c4));
});

// letters made of letters: glyph i is glyph i + 1 twice
function nested(next) {
  const count = dv(lobster).getUint16(table(lobster, "maxp").at + 4), size = 10 + 8 + 6, glyf = new Uint8Array(count * size), g = dv(glyf), loca = new Uint8Array((count + 1) * 4), l = dv(loca);
  for (let i = 0; i < count; i++) {
    l.setUint32(i * 4, i * size);
    g.setInt16(i * size, -1);
    g.setUint16(i * size + 10, 0x22); g.setUint16(i * size + 12, next(i, count)); g.setUint16(i * size + 16, 0x02); g.setUint16(i * size + 18, next(i, count));
  }
  l.setUint32(count * 4, count * size);
  return edit(withTable(withTable(lobster, "glyf", glyf), "loca", loca), (v) => v.setInt16(table(lobster, "head").at + 50, 1));
}
test("letters that contain themselves, or unfold without end, are refused", () => {
  refused(nested((i) => i), /too complicated/);
  refused(nested((i, n) => (i + 1) % n), /too complicated/);
  refused(nested((i, n) => Math.min(i + 1, n - 1)), /too complicated/);
});

test("OpenType outlines that call each other without end are refused", () => {
  // the font opentype.js writes has no subroutines, so the parser's result is given some: number i calls number i + 1 twice, thirty deep
  const u8 = otf(), call = (n) => [n - 107 + 139, 10]; // "callsubr" with the usual bias of 107
  const bomb = (subrs) => checkUserFont(u8, "x", (b) => { const r = readFontFile(b), top = r.font.tables.cff.topDict;
    top._subrs = subrs; top._subrsBias = 107;
    r.font.glyphs.get(1).path = undefined; Object.defineProperty(r.font.glyphs.get(1), "path", { get() { const run = (code) => { for (let i = 0; i < code.length; i += 2) { const s = top._subrs[code[i] - 139 + 107]; if (s) run(s); } }; run(call(0)); return {}; } });
    return r; });
  const t0 = performance.now(), deep = bomb(Array.from({ length: 31 }, (_, i) => (i < 30 ? [...call(i + 1), ...call(i + 1)] : [11, 11])));
  assert.equal(deep.ok, false); assert.match(deep.error, /too complicated/);
  assert.match(bomb([call(0)]).error || "", /too complicated/); // calls itself
  assert.ok(performance.now() - t0 < 3000);
  assert.equal(bomb([[11, 11]]).ok, true);
});

test("layout tables that describe billions of entries in a few bytes are refused, and the parser's tools are put back", () => {
  // 3000 lookups that are all the same one, with 3000 parts that are all the same one
  const n = 3000, gsub = new Uint8Array(10 + 2 + 2 + 2 + n * 2 + 6 + n * 2 + 20), v = dv(gsub), list = 14, lookup = list + 2 + n * 2, part = lookup + 6 + n * 2;
  v.setUint32(0, 0x00010000); v.setUint16(4, 10); v.setUint16(6, 12); v.setUint16(8, list); v.setUint16(list, n);
  for (let i = 0; i < n; i++) { v.setUint16(list + 2 + i * 2, lookup - list); v.setUint16(lookup + 6 + i * 2, part - lookup); }
  v.setUint16(lookup, 1); v.setUint16(lookup + 4, n);
  v.setUint16(part, 1); v.setUint16(part + 2, 6); v.setUint16(part + 6, 1); v.setUint16(part + 8, 1); v.setUint16(part + 10, 3);
  const before = DataView.prototype.getUint16;
  refused(withTable(lobster, "GSUB", gsub), /too complicated/);
  assert.equal(DataView.prototype.getUint16, before);
});

test("a silly height for the capitals is not believed", () => {
  const at = table(lobster, "OS/2").at + 88;
  for (const cap of [1, -500, 32000]) {
    const r = check(edit(lobster, (v) => v.setInt16(at, cap)), "x");
    assert.equal(r.ok, true, r.error); assert.equal(dv(r.bytes).getInt16(at), 0);
  }
});

const asset = (u8, name = "My font") => ({ kind: "font", name, data: toBase64(u8) });
test("a design's fonts: good ones stay as they are, bad ones and bad ids are left out, other files are not touched", () => {
  const good = asset(lobster), id = "font:" + userFontKey(lobster), step = { kind: "step", name: "part", data: "AAAA" };
  const clean = { [id]: good, s1: step };
  assert.deepEqual(cleanFontAssets(clean, readFontFile), { assets: clean, dropped: [], changed: false });
  assert.equal(cleanFontAssets(clean, readFontFile).assets, clean);
  const r = cleanFontAssets({ [id]: good, s1: step, "font:bangers": good, sans: good, "font:sans": good, "font:user-__proto__": good,
    "font:user-bad": { kind: "font", name: "Broken\u202e", data: "AAEAAA==" }, "font:user-bad2": { kind: "font", data: 5 }, "font:user-bad3": { kind: "font", name: "x", data: "%%%" }, none: null }, readFontFile);
  assert.deepEqual(Object.keys(r.assets), [id, "s1", "none"]);
  assert.equal(r.assets[id], good);
  assert.equal(r.dropped.length, 7);
  assert.ok(r.dropped.includes("Broken"));
  assert.deepEqual(cleanFontAssets(undefined, readFontFile), { assets: undefined, dropped: [], changed: false });
});

test("a WOFF inside a design is unpacked once, and each font is checked once", () => {
  const a = asset(woff(lobster), "Mine");
  let parses = 0; const parse = (u8) => { parses++; return readFontFile(u8); };
  const r = cleanFontAssets({ "font:user-abc123": a }, parse);
  assert.equal(r.changed, true); assert.deepEqual(r.dropped, []);
  assert.equal(r.assets["font:user-abc123"].name, "Mine");
  const again = cleanFontAssets(r.assets, parse);
  assert.equal(again.changed, false); assert.equal(parses, 1);
});

test("more fonts than a design may carry are left out", () => {
  const good = asset(lobster), many = Object.fromEntries(Array.from({ length: FONT_LIMITS.COUNT + 3 }, (_, i) => ["font:user-a" + i, good]));
  const r = cleanFontAssets(many, readFontFile);
  assert.equal(Object.keys(r.assets).length, FONT_LIMITS.COUNT); assert.equal(r.dropped.length, 3);
});

test("only font:user-… is the id of a font of your own", () => {
  assert.equal(fontAssetKey("font:user-1a2b"), "user-1a2b");
  for (const id of ["font:sans", "user-1a2b", "font:user-", "font:user-A!", "font:user-../x", null]) assert.equal(fontAssetKey(id), null);
});
