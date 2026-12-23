// jumpstart-3d: the 140 extra Text fonts (the JumpStart original's fonts_more.js, 6 MB) are not part of the app. The app carries only
// their names (__MORE_FONTS__, from build.mjs), so every font picker lists them all at once; a font's data is fetched the first time a
// text uses that font. On the site the 42 fonts of 3.0.8.62 are one file the service worker saves quietly once the engine is ready
// (they work offline after the first visit) and each of the other 98 is a small file of its own, kept once fetched; the single file has
// fonts_more.js inline. The data is read here as data, never run as code. Building or exporting a body waits only for the fonts its own
// text uses; other bodies do not wait. If a font cannot be had, one toast says so and its text builds in Rounded sans; when a later
// picker gets the font, that text is built again in its own font.
import { FONT_DATA, registerFont, listFont, hasFont, fontBytes, fontSelect, fontHooks } from "./fonts.js";

// [{ key, name, group, data (base64) }] from the text of fonts_more.js (whole, or the part build.mjs writes for the site)
export function parseMoreFonts(text) {
  const list = /^export const MORE_FONTS = (\[.*\]);$/m.exec(text);
  if (!list) throw new Error("fonts_more.js has no font list");
  const data = new Map();
  for (const m of text.matchAll(/^ {2}([a-z0-9]+): "([A-Za-z0-9+/=]+)",?$/gm)) data.set(m[1], m[2]);
  const fonts = JSON.parse(list[1]).map((f) => ({ key: String(f.key), name: String(f.name), group: String(f.group), data: data.get(f.key) }));
  const missing = fonts.filter((f) => !f.data).map((f) => f.key);
  if (missing.length) throw new Error("fonts_more.js has no data for " + missing.join(", "));
  return fonts;
}

// the fonts other than the classic three that a text (a node or a set of bodies as JSON) uses
const CLASSIC = new Set(Object.keys(FONT_DATA));
export const moreFontsIn = (json) => [...new Set([...json.matchAll(/"font":"([^"]*)"/g)].map((m) => m[1]).filter((k) => !CLASSIC.has(k)))];
export const usesMoreFonts = (json) => moreFontsIn(json).length > 0;

// [{ key, name, group, file, pack }]: file is the helper file with the data, pack marks the 42 fonts that share fonts_more.js on the site
const BUILT_LIST = typeof __MORE_FONTS__ === "undefined" ? [] : __MORE_FONTS__;
const PACK_FILE = "fonts_more.js";

// helperAsset and helperFailText come from helperpages.js (passed in, so Node tests can import this file)
export function initMoreFonts(app, { helperAsset, helperFailText, list = BUILT_LIST }) {
  const listed = new Map(list.map((f) => [f.key, f]));
  for (const f of list) listFont(f.key, f.name, f.group);
  const state = new Map(); // font key -> loading | ready | failed (absent: not asked for yet)
  const pending = new Map(); // font key -> its load
  const drawn = new Set(); // fonts the page has drawn a sketch text in, as Rounded sans, before their data was here
  let toasted = false, pack = null;
  const memo = new Map(); // body key -> the extra fonts it uses
  const fontsOf = (it) => {
    const key = it.key;
    if (key && memo.has(key)) return memo.get(key);
    const v = moreFontsIn(key || JSON.stringify(it.node || it));
    if (key) { if (memo.size > 2000) memo.clear(); memo.set(key, v); }
    return v;
  };
  const lacks = (key) => listed.has(key) && state.get(key) !== "ready";

  // one font's data (base64)
  async function read({ key, file }) {
    let data;
    if (file === PACK_FILE) {
      pack ??= helperAsset(PACK_FILE).then((text) => new Map(parseMoreFonts(text).map((f) => [f.key, f.data])));
      try { data = (await pack).get(key); } catch (e) { pack = null; throw e; }
    } else data = (await helperAsset(file)).trim();
    if (!/^AAEAA[A-Za-z0-9+/]+={0,2}$/.test(data || "")) throw new Error("the data of the font " + key + " is damaged"); // AAEAA: a TrueType file
    return data;
  }

  // load one font, register it on this page and send it to the geometry engines; always settles: true when it is in, false (after one
  // toast per session) when not
  function loadOne(key) {
    if (!lacks(key)) return Promise.resolve(true);
    if (pending.has(key)) return pending.get(key);
    const late = state.get(key) === "failed"; // text has been built in Rounded sans meanwhile
    state.set(key, "loading");
    const p = read(listed.get(key)).then((data) => {
      registerFont(key, data);
      app.kernel.addAsset("font:" + key, "font", fontBytes(key));
      state.set(key, "ready");
      if (late) forget(key);
      if (drawn.delete(key) || late) redraw();
      return true;
    }).catch((e) => {
      state.set(key, "failed");
      if (!toasted) { toasted = true; app.toast(e && e.skew ? helperFailText("the extra fonts", e) : "The extra fonts need a connection the first time, so text in them uses Rounded sans for now.", "err"); }
      return false;
    }).finally(() => {
      pending.delete(key);
      app.kernel.pump(); // a body that waited for this font only goes now, even while another font is still on its way
    });
    pending.set(key, p);
    return p;
  }
  // true when every one of these fonts is in. Without keys: the 42 fonts of the shared file. Keys that are not on the list are ignored
  const load = (keys = list.filter((f) => f.pack).map((f) => f.key)) => Promise.all([...new Set(keys)].map(loadOne)).then((r) => r.every(Boolean));

  // the font came in after text in it was built in Rounded sans: forget those meshes, here and in every engine
  function forget(font) {
    const k = app.kernel, uses = (it) => fontsOf(it).includes(font);
    for (const key of [...k.meshes.keys()]) if (uses({ key })) k.meshes.delete(key);
    // the main engine, the second one (very slow bodies) and the helpers (several engines at once, 3.0.8.90)
    for (const e of [k, k.slow, ...(k.helpers || [])]) {
      if (!e) continue;
      for (const it of e.inflight || []) if (uses(it)) k.stale.add(it.key); // its reply would bring the Rounded sans shape: dropped, built again
      if (e.worker) e.worker.postMessage({ type: "clear" });
    }
    if (app.scene) for (const v of app.scene.views.values()) if (v.key && uses({ key: v.key })) v.key = null; // a view redraws only when its key changes
  }
  function redraw() {
    if (app.scene && app.scene.doc) app.scene.sync(app.scene.doc); // bodies, and the outlines of sketch text
    if (app.sketcher && app.sketcher.active) app.sketcher.redraw();
  }

  // a body whose text uses an extra font waits for that font (kernelClient.js pump and step); after a failed load it goes ahead in
  // Rounded sans, and only a font picker tries again
  app.kernel.waitFor = (it) => {
    const wait = fontsOf(it).filter((k) => lacks(k) && state.get(k) !== "failed");
    return wait.length ? load(wait) : null;
  };
  // a Rounded sans stand-in is never saved in the browser's meshes (nor one for a font of your own that did not come with the design)
  app.kernel.fontless = (key) => fontsOf({ key }).some((k) => !hasFont(k));
  // sketch text is drawn by the page itself (textgeo.js): it shows Rounded sans until the font is in
  fontHooks.want = (key) => {
    if (!lacks(key)) return;
    drawn.add(key);
    if (!state.has(key)) loadOne(key);
  };

  // a font picker loads nothing for its list (names only). It tries again what failed before, and gets the font it is changed to
  fontSelect.onBuild = (s, value) => {
    const failed = [...state].filter(([, v]) => v === "failed").map(([k]) => k);
    if (lacks(value) || failed.length) load([value, ...failed]);
    s.addEventListener("change", () => { loadOne(s.value); });
  };

  return { load, state: (key) => state.get(key) || "none" };
}
