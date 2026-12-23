// jumpstart-3d: fonts of your own ("Load your own font", the JumpStart original 3.0.8.71) are outside data: a file someone downloaded, or a
// font inside a design someone else made (doc.assets["font:user-…"]). Nothing here touches the page or the design. checkUserFont checks one
// font before it is registered; cleanFontAssets checks the fonts of a design before the page and the geometry engine get them, and leaves
// out the bad ones (their text then builds in Rounded sans). The parser itself (textgeo.js readFontFile, opentype.js) is passed in, and runs
// only after the file's own numbers have been checked: it trusts them, so a few bytes could make it loop or fill the memory.
// A WOFF is unpacked here, with a limit, and goes on as the TrueType or OpenType file inside it.
import { inflateRaw } from "./inflate.js";

export const FONT_LIMITS = {
  BYTES: 8e6, // one font (the JumpStart original's limit); a WOFF once unpacked too, because that is what the design keeps
  COUNT: 24, TOTAL: 32e6, // fonts in one design, and their bytes together
  TABLES: 64, NAMES: 4096, NAME_BYTES: 2e6, // table directory, name records
  POINTS: 100000, DEPTH: 16, // one letter with its parts, parts inside parts
  READS: 5e6, READS_PER_BYTE: 12, // numbers the parser may read from one font
  SUBR_GLYPH: 2e6, SUBR_ALL: 40e6, // bytes of shared outline code (CFF subroutines) run for one letter, and for all
};
// the asset id of a loaded font: never the name of a built-in one
export const FONT_KEY = /^user-[0-9a-z]{2,24}$/;
export const fontAssetKey = (id) => (typeof id === "string" && id.startsWith("font:") && FONT_KEY.test(id.slice(5)) ? id.slice(5) : null);

// the same font loaded twice is the same font (the JumpStart original's key, so designs from it match)
export function userFontKey(bytes) {
  let h = 2166136261;
  for (let i = 0; i < bytes.length; i += 7) { h ^= bytes[i]; h = Math.imul(h, 16777619) >>> 0; }
  return "user-" + h.toString(36) + bytes.length.toString(36);
}

const SAY = {
  woff2: "WOFF2 files can't be read here. Use the .ttf or .otf version of the font.",
  big: "That font file is very big (over 8 MB). Pick a smaller one (a single style, not a whole family).",
  read: "This file couldn't be read as a font. Use a .ttf, .otf or .woff file.",
  letters: "This font has no ordinary letters (A–Z, 0–9) to make text with. Pick another font.",
  heavy: "This font's letters are too complicated to use. Pick another font.",
};
class Refused extends Error {}
const refuse = (why) => { throw new Refused(SAY[why]); };
const need = (ok) => { if (!ok) refuse("read"); };

const tagAt = (u8, p) => String.fromCharCode(u8[p], u8[p + 1], u8[p + 2], u8[p + 3]);
const view = (u8) => new DataView(u8.buffer, u8.byteOffset, u8.byteLength);

// WOFF 1 -> the font file inside it
function unpackWoff(u8) {
  const v = view(u8);
  need(u8.length >= 44);
  const n = v.getUint16(12), tables = [];
  need(n > 0 && n <= FONT_LIMITS.TABLES && 44 + n * 20 <= u8.length);
  let total = 12 + n * 16;
  for (let i = 0, p = 44; i < n; i++, p += 20) {
    const t = { tag: tagAt(u8, p), at: v.getUint32(p + 4), packed: v.getUint32(p + 8), size: v.getUint32(p + 12), sum: v.getUint32(p + 16) };
    need(t.packed <= t.size && t.at + t.packed <= u8.length);
    if (t.size > FONT_LIMITS.BYTES) refuse("big"); // first: the rounding below is 32-bit
    total += (t.size + 3) & ~3;
    if (total > FONT_LIMITS.BYTES) refuse("big");
    tables.push(t);
  }
  const out = new Uint8Array(total), o = view(out);
  out.set(u8.subarray(4, 8), 0);
  const pow = Math.floor(Math.log2(n));
  o.setUint16(4, n); o.setUint16(6, 16 << pow); o.setUint16(8, pow); o.setUint16(10, n * 16 - (16 << pow));
  let at = 12 + n * 16;
  tables.sort((a, b) => (a.tag < b.tag ? -1 : 1)).forEach((t, i) => {
    let data = u8.subarray(t.at, t.at + t.packed);
    if (t.packed < t.size) { // zlib: two header bytes, then the packed data; the output may not pass the size the table claims
      need(t.packed > 6 && (data[0] & 15) === 8 && !(data[1] & 32));
      data = inflateRaw(data.subarray(2), t.size, t.size);
      need(data.length === t.size);
    }
    const p = 12 + i * 16;
    for (let j = 0; j < 4; j++) out[p + j] = t.tag.charCodeAt(j);
    o.setUint32(p + 4, t.sum); o.setUint32(p + 8, at); o.setUint32(p + 12, t.size);
    out.set(data, at); at += (t.size + 3) & ~3;
  });
  return out;
}

// a CFF INDEX (a list of byte strings) at p: its end, and where each entry is. The entries must follow each other
function cffIndex(u8, p) {
  need(p + 2 <= u8.length);
  const n = (u8[p] << 8) | u8[p + 1];
  if (!n) return { end: p + 2, at: [] };
  const size = u8[p + 2], base = p + 3 + (n + 1) * size - 1, at = [];
  need(size >= 1 && size <= 4 && base < u8.length);
  for (let i = 0, last = 1; i <= n; i++) {
    let o = 0;
    for (let j = 0; j < size; j++) o = o * 256 + u8[p + 3 + i * size + j];
    need(o >= last && base + o <= u8.length);
    at.push(base + o); last = o;
  }
  return { end: at[n], at };
}
// the whole-number operands of a CFF DICT, by operator (12 x is 1200 + x)
function cffDict(u8, p, end) {
  const out = new Map();
  let args = [];
  while (p < end) {
    const b = u8[p++];
    if (b <= 21) { out.set(b === 12 ? 1200 + u8[p++] : b, args); args = []; }
    else if (b === 28) { args.push(((u8[p] << 8) | u8[p + 1]) << 16 >> 16); p += 2; }
    else if (b === 29) { args.push((u8[p] << 24) | (u8[p + 1] << 16) | (u8[p + 2] << 8) | u8[p + 3]); p += 4; }
    else if (b === 30) { while (p < end && (u8[p] & 15) !== 15 && u8[p] >> 4 !== 15) p++; p++; args.push(NaN); }
    else if (b >= 32 && b <= 246) args.push(b - 139);
    else if (b >= 247 && b <= 250) args.push((b - 247) * 256 + u8[p++] + 108);
    else if (b >= 251 && b <= 254) args.push(-(b - 251) * 256 - u8[p++] - 108);
    else refuse("read");
    need(args.length <= 513);
  }
  return out;
}
function checkCff(u8) {
  need(u8.length > 4);
  const names = cffIndex(u8, u8[2]), tops = cffIndex(u8, names.end), strings = cffIndex(u8, tops.end);
  cffIndex(u8, strings.end); // the shared subroutines
  need(tops.at.length === 2); // one font
  const top = cffDict(u8, tops.at[0], tops.at[1]), offset = (d, op) => { const a = d.get(op); if (!a) return 0; const o = a[a.length - 1]; need(o > 0 && o < u8.length); return o; };
  const subrs = (d) => { // a font's own subroutines, through its Private DICT
    const a = d.get(18); if (!a) return;
    need(a.length === 2 && a[0] >= 0 && a[1] >= 0 && a[0] + a[1] <= u8.length);
    const own = cffDict(u8, a[1], a[1] + a[0]).get(19);
    if (own) { need(own[0] > 0); cffIndex(u8, a[1] + own[0]); }
  };
  need(top.has(17)); cffIndex(u8, offset(top, 17));
  subrs(top);
  const parts = offset(top, 1236);
  if (parts) { const { at } = cffIndex(u8, parts); need(at.length <= 257); for (let i = 0; i + 1 < at.length; i++) subrs(cffDict(u8, at[i], at[i + 1])); }
}

// letters made of other letters: no circles, and no letter that unfolds into millions of points
function checkGlyf(glyf, loca, long, count) {
  const v = view(glyf), l = view(loca), at = (i) => (long ? l.getUint32(i * 4) : l.getUint16(i * 2) * 2);
  need(loca.length >= (count + 1) * (long ? 4 : 2));
  const points = new Int32Array(count).fill(-1); // -1: not known yet, -2: being counted
  const count1 = (i, depth) => {
    if (i >= count) return 0;
    if (points[i] >= 0) return points[i];
    if (points[i] === -2 || depth > FONT_LIMITS.DEPTH) refuse("heavy");
    const start = at(i), end = at(i + 1);
    need(end >= start && end <= glyf.length);
    if (end - start < 10) return (points[i] = 0);
    const n = v.getInt16(start);
    if (n >= 0) { need(start + 10 + n * 2 <= end); return (points[i] = n ? v.getUint16(start + 8 + n * 2) + 1 : 0); }
    points[i] = -2;
    let sum = 0, p = start + 10, flags;
    do {
      need(p + 6 <= end);
      flags = v.getUint16(p); sum += count1(v.getUint16(p + 2), depth + 1);
      if (sum > FONT_LIMITS.POINTS) refuse("heavy");
      p += 4 + (flags & 1 ? 4 : 2) + (flags & 8 ? 2 : flags & 64 ? 4 : flags & 128 ? 8 : 0);
    } while (flags & 32);
    return (points[i] = sum);
  };
  for (let i = 0; i < count; i++) count1(i, 0);
}

// a TrueType or OpenType file: its table directory and the numbers the parser would loop over
function checkSfnt(u8) {
  const v = view(u8);
  need(u8.length >= 12);
  const n = v.getUint16(4), tables = new Map();
  need(n > 0 && n <= FONT_LIMITS.TABLES && 12 + n * 16 <= u8.length);
  for (let i = 0, p = 12; i < n; i++, p += 16) {
    const tag = tagAt(u8, p), at = v.getUint32(p + 8), size = v.getUint32(p + 12);
    need(at + size <= u8.length && !tables.has(tag));
    tables.set(tag, u8.subarray(at, at + size));
  }
  const table = (tag, min) => { const t = tables.get(tag); need(t && t.length >= min); return t; };
  const head = view(table("head", 54)), upem = head.getUint16(18), glyphs = view(table("maxp", 6)).getUint16(4);
  need(upem >= 16 && upem <= 16384 && glyphs > 0);
  table("hhea", 36); table("hmtx", 4);

  const name = table("name", 6), nv = view(name), names = nv.getUint16(2);
  need(names <= FONT_LIMITS.NAMES && 6 + names * 12 <= name.length);
  let bytes = 0;
  for (let i = 0; i < names; i++) bytes += nv.getUint16(6 + i * 12 + 8);
  need(bytes <= FONT_LIMITS.NAME_BYTES);

  const cmap = table("cmap", 4), cv = view(cmap), subs = cv.getUint16(2);
  need(4 + subs * 8 <= cmap.length);
  for (let i = 0; i < subs; i++) {
    const p = cv.getUint32(4 + i * 8 + 4);
    need(p + 8 <= cmap.length);
    const format = cv.getUint16(p);
    let chars = 0;
    if (format === 12) {
      need(p + 16 <= cmap.length);
      const groups = cv.getUint32(p + 12);
      need(p + 16 + groups * 12 <= cmap.length);
      for (let g = 0, q = p + 16; g < groups; g++, q += 12) { const a = cv.getUint32(q), b = cv.getUint32(q + 4); need(a <= b && b <= 0x10ffff); chars += b - a + 1; }
      need(chars <= 0x110000);
    } else if (format === 4) {
      need(p + 16 <= cmap.length);
      const segs = cv.getUint16(p + 6) >> 1, ends = p + 14, starts = ends + segs * 2 + 2;
      need(starts + segs * 2 <= cmap.length);
      for (let g = 0; g < segs; g++) chars += Math.max(0, cv.getUint16(ends + g * 2) - cv.getUint16(starts + g * 2) + 1);
      need(chars <= 0x20000);
    }
  }

  if (tables.has("glyf") && tables.has("loca")) checkGlyf(tables.get("glyf"), tables.get("loca"), head.getInt16(50) !== 0, glyphs);
  else checkCff(table("CFF ", 5));
}

// The trial parse, with a limit on the numbers it may read. The layout tables (kerning, ligatures) are lists of lists whose parts may overlap,
// so a small file can describe billions of entries; whatever the parser loops over, it reads through a DataView. The parse is one
// synchronous call, so nothing else sees the counting versions of these five methods.
function limitedParse(sfnt, parse) {
  const proto = DataView.prototype, own = {}, max = FONT_LIMITS.READS + FONT_LIMITS.READS_PER_BYTE * sfnt.length;
  let reads = 0;
  for (const m of ["getUint8", "getInt8", "getUint16", "getInt16", "getUint32"]) {
    const real = own[m] = proto[m];
    proto[m] = function (at, little) { if (++reads > max) refuse("heavy"); return real.call(this, at, little); };
  }
  try { return parse(sfnt); } finally { Object.assign(proto, own); }
}

// The height of a capital sets the size of the text. A file that claims a silly one (letters kilometres tall) gets none: 0.7 em is used then.
function saneCapHeight(sfnt) {
  const v = view(sfnt);
  for (let i = 0, p = 12; i < v.getUint16(4); i++, p += 16) if (tagAt(sfnt, p) === "OS/2") {
    const at = v.getUint32(p + 8);
    if (v.getUint32(p + 12) < 90 || v.getUint16(at) < 2) return sfnt;
    const cap = v.getInt16(at + 88), upem = sfntHead(sfnt).getUint16(18);
    if (cap === 0 || (cap > upem * 0.1 && cap < upem * 2)) return sfnt;
    const fixed = sfnt.slice(); view(fixed).setInt16(at + 88, 0); return fixed;
  }
  return sfnt;
}
const sfntHead = (u8) => { const v = view(u8); for (let p = 12; ; p += 16) if (tagAt(u8, p) === "head") return view(u8.subarray(v.getUint32(p + 8))); };

// Every letter of a CFF font runs small programs that call each other: run them once here with a limit, on this throw-away copy of the font.
function checkSubroutines(font) {
  let glyph = 0, all = 0;
  const counted = (list) => list && new Proxy(list, { get(t, k) {
    const code = t[k];
    if (code && typeof code === "object") { glyph += 64 + code.length; all += 64 + code.length; if (glyph > FONT_LIMITS.SUBR_GLYPH || all > FONT_LIMITS.SUBR_ALL) refuse("heavy"); }
    return code;
  } });
  const top = font.tables?.cff?.topDict;
  if (!top) return;
  font.gsubrs = counted(font.gsubrs);
  for (const d of [top, ...(top._fdArray || [])]) d._subrs = counted(d._subrs);
  for (let i = 0; i < font.glyphs.length; i++) {
    glyph = 0;
    try { void font.glyphs.get(i).path; }
    catch (e) { if (e instanceof Refused || e instanceof RangeError) refuse("heavy"); } // one odd letter does not spoil a font
  }
}

// a font's name goes into menus: no control characters, nothing that turns the text around
const cleanName = (s) => String(s || "").replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, "").trim().slice(0, 40);
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"];

// One font. bytes: Uint8Array; name: what to call it when the font has no name of its own; parse: textgeo.js readFontFile.
// -> { ok: true, key, name, bytes } (bytes: what to register and to keep in the design: the same array, or a copy when a WOFF was unpacked)
// or { ok: false, error } with a sentence for the user. Never throws.
export function checkUserFont(bytes, name, parse) {
  try {
    if (!(bytes instanceof Uint8Array) || bytes.length < 12) refuse("read");
    if (bytes.length > FONT_LIMITS.BYTES) refuse("big");
    const key = userFontKey(bytes), kind = tagAt(bytes, 0);
    if (kind === "wOF2") refuse("woff2");
    let sfnt = kind === "wOFF" ? unpackWoff(bytes) : bytes;
    need(["\0\x01\0\0", "true", "OTTO"].includes(tagAt(sfnt, 0)));
    checkSfnt(sfnt);
    sfnt = saneCapHeight(sfnt);
    let info;
    try { info = limitedParse(sfnt, parse); } catch (e) { if (e instanceof Refused) throw e; refuse(/ordinary letters/.test(e && e.message) ? "letters" : "read"); }
    checkSubroutines(info.font);
    // the ordinary letters the font has must draw
    for (const c of LETTERS) { const g = info.font.charToGlyph(c); if (g && g.index > 0) void g.path; }
    return { ok: true, key, name: cleanName(info.name) || cleanName(name) || "My font", bytes: sfnt };
  } catch (e) { return { ok: false, error: e instanceof Refused ? e.message : SAY.read }; }
}

function fromBase64(s) {
  const bin = atob(s), out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
export function toBase64(u8) {
  let s = "";
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
  return btoa(s);
}

const checked = new WeakMap(); // asset -> its verdict: a design's assets keep their identity from edit to edit, so each font is checked once
function checkAsset(a, parse) {
  const known = checked.get(a);
  if (known && known.data === a.data) return known;
  let v = { ok: false, bytes: 0 };
  if (typeof a.data === "string" && a.data.length <= FONT_LIMITS.BYTES * 1.4) {
    let raw = null;
    try { raw = fromBase64(a.data); } catch (e) { /* not base64: checkUserFont refuses it */ }
    const r = checkUserFont(raw, a.name, parse), name = cleanName(a.name) || r.name;
    if (r.ok) v = { ok: true, bytes: r.bytes.length, asset: r.bytes === raw && a.name === name ? a : { ...a, name, data: r.bytes === raw ? a.data : toBase64(r.bytes) } };
  }
  v.data = a.data;
  checked.set(a, v);
  if (v.asset && v.asset !== a) checked.set(v.asset, { ...v, data: v.asset.data });
  return v;
}

// The fonts of a design. assets: doc.assets. -> { assets, dropped, changed }: assets is the same object when nothing had to change, else a
// copy without the fonts that cannot be used (dropped: their names) and with any WOFF unpacked. Other kinds of asset are not looked at.
export function cleanFontAssets(assets, parse) {
  const dropped = [], out = [];
  let changed = false, count = 0, total = 0;
  for (const [id, a] of Object.entries(assets || {})) {
    if (!a || typeof a !== "object" || a.kind !== "font") { out.push([id, a]); continue; }
    let v = null;
    if (fontAssetKey(id) && count < FONT_LIMITS.COUNT) v = checkAsset(a, parse);
    if (!v || !v.ok || total + v.bytes > FONT_LIMITS.TOTAL) { dropped.push(cleanName(a.name) || "a font"); changed = true; continue; }
    count++; total += v.bytes;
    out.push([id, v.asset]);
    if (v.asset !== a) changed = true;
  }
  return { assets: changed ? Object.fromEntries(out) : assets, dropped, changed };
}
