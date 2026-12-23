// jumpstart-3d: project mesh payloads and the portable asset table.
import { fromB64, toB64 } from "./meshimport.js";
import { fontAssetKey } from "./fontguard.js";

export function nodeAssets(node, ids = new Set()) {
  if (!node || typeof node !== "object") return ids;
  if (typeof node.asset === "string") ids.add(node.asset);
  if (typeof node.sculpt?.data === "string") ids.add(node.sculpt.data);
  for (const value of Object.values(node)) if (value && typeof value === "object") nodeAssets(value, ids);
  return ids;
}

// jumpstart-3d: fonts are used by name, not by asset id: every value of a font field, anywhere in value. A field added later with one of
// these names is covered by itself.
const FONT_FIELDS = new Set(["font", "artFont", "textFont"]);
export function fontsUsed(value, fonts = new Set()) {
  if (!value || typeof value !== "object") return fonts;
  for (const [key, v] of Object.entries(value)) {
    if (v != null && FONT_FIELDS.has(key)) fonts.add(v); // whatever it is: share links refuse a font that is no name
    else if (v && typeof v === "object") fontsUsed(v, fonts);
  }
  return fonts;
}

// jumpstart-3d: the fonts of your own in a recipe, as asset ids ("font:user-…")
export const ownFontIds = (value) => [...fontsUsed(value)].map((f) => "font:" + f).filter(fontAssetKey);

export function usedAssetEntries(doc) {
  if (!doc.assets) return [];
  const ids = nodeAssets(doc.bodies);
  // jumpstart-3d: a font of your own ("font:<key>") is kept while a body or a sketch names it; without this a save lost it
  if (Object.keys(doc.assets).some((id) => id.startsWith("font:"))) for (const key of fontsUsed([doc.bodies, doc.sketches])) ids.add("font:" + key);
  return Object.entries(doc.assets).filter(([id]) => ids.has(id));
}

// jumpstart-3d: copied bodies bring what they are made of (a font of your own, an imported mesh), so they paste into another design too
export const clipAssets = (bodies, doc) => usedAssetEntries({ bodies, sketches: [], assets: doc.assets });
export function pasteAssets(doc, entries) { for (const [id, a] of entries || []) if (!doc.assets?.[id]) (doc.assets ??= {})[id] = a; }

export function pruneAssets(doc) {
  if (!doc.assets) return doc;
  const used = usedAssetEntries(doc);
  return used.length === Object.keys(doc.assets).length ? doc : { ...doc, assets: Object.fromEntries(used) };
}

const packed = new WeakMap();
const isDigest = (key) => /^[0-9a-f]{64}$/.test(key);
let nextAsset = 0;
function cachePayload(asset, value, content) {
  const payload = { data: asset.data, value, content, temporaryKey: ++nextAsset };
  packed.set(asset, payload);
  if (!content && globalThis.crypto?.subtle) {
    payload.pending = crypto.subtle.digest("SHA-256", value).then((hash) => {
      payload.content = Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
    }).catch(() => {}).finally(() => { payload.pending = null; }); // Inline persistence is available even when hashing fails.
  }
  return payload;
}
export function assetPayload(asset) {
  const payload = packed.get(asset);
  return payload && payload.data === asset.data ? payload : cachePayload(asset, fromB64(asset.data));
}

export function prepareMeshAssets(doc) {
  const pending = [];
  for (const asset of Object.values(doc?.assets || {})) {
    if (asset?.kind === "mesh" && typeof asset.data === "string") {
      try {
        const task = assetPayload(asset).pending;
        if (task) pending.push(task);
      } catch (e) { /* Keep unreadable inline payloads intact. */ }
    }
  }
  return pending;
}

const ASSET_CONTENT = "@asset-content:", ASSET_PENDING = "@asset-pending:";
export function assetKeyStart(key) {
  const at = key.lastIndexOf("}") + 1;
  return key.startsWith(ASSET_CONTENT, at) || key.startsWith(ASSET_PENDING, at) ? at : -1;
}
export const hasPendingAssetKey = (key) => key.startsWith(ASSET_PENDING, assetKeyStart(key));
export function assetKeySuffix(node, assets) {
  if (!assets) return "";
  const keys = [];
  let temporary = false;
  // jumpstart-3d: a recipe names its font, not whether the design carries it: text built with the font and text built in Rounded sans without
  // it must never pass for each other. So a font the design carries is part of the key, by its content (two files can share a font's name).
  const fonts = Object.keys(assets).some(fontAssetKey) ? ownFontIds(node).filter((id) => Object.hasOwn(assets, id) && assets[id]?.kind === "font") : [];
  for (const id of [...nodeAssets(node), ...fonts]) {
    const asset = assets[id];
    if (asset?.kind === "sculpt") continue;
    if (typeof asset?.data !== "string") { temporary = true; keys.push("missing"); continue; }
    const payload = assetPayload(asset);
    temporary ||= !payload.content;
    keys.push(payload.content || payload.temporaryKey);
  }
  return keys.length ? (temporary ? ASSET_PENDING : ASSET_CONTENT) + keys.join(",") : "";
}

const meshKey = (id, asset) => asset.content || id;
export function meshRefs(doc) {
  const ids = new Set();
  for (const [id, asset] of Object.entries(doc.assets || {})) {
    if (asset?.ref === true && typeof asset.data !== "string") ids.add(meshKey(id, asset));
  }
  return ids;
}

export function splitMeshDoc(source) {
  const doc = pruneAssets(source), bytes = new Map();
  const assets = [];
  for (const [id, asset] of Object.entries(doc.assets || {})) {
    if (asset?.kind !== "mesh" || typeof asset.data !== "string") { assets.push([id, asset]); continue; }
    const payload = packed.get(asset);
    if (!payload?.content || payload.data !== asset.data) return { doc, bytes: new Map() };
    const { data, ref, content, ...metadata } = asset;
    bytes.set(payload.content, payload.value);
    assets.push([id, { ...metadata, ref: true, content: payload.content }]);
  }
  return { doc: bytes.size ? { ...doc, assets: Object.fromEntries(assets) } : doc, bytes };
}

export function equalBytes(a, b) {
  return a === b || (a.length === b.length && a.every((byte, i) => byte === b[i]));
}

export async function embedMeshDoc(doc, read) {
  if (doc == null || typeof doc !== "object") return doc;
  const refs = meshRefs(doc);
  if (!refs.size) return doc; // legacy inline documents retain their exact asset table
  const payloads = new Map(await Promise.all([...refs].map(async (id) => {
    const value = await read(id);
    if (!(value instanceof Uint8Array)) throw Error("Missing mesh bytes: " + id);
    return [id, { value, data: toB64(value) }];
  })));
  const assets = Object.entries(doc.assets).map(([id, asset]) => {
    if (asset?.ref !== true || typeof asset.data === "string") return [id, asset];
    const { ref, content, ...metadata } = asset;
    const key = meshKey(id, asset), payload = payloads.get(key), embedded = { ...metadata, data: payload.data };
    cachePayload(embedded, payload.value, isDigest(key) ? key : undefined);
    return [id, embedded];
  });
  return { ...doc, assets: Object.fromEntries(assets) };
}

export const isPlainMesh = (node) => node?.t === "mesh" && !node.mods?.length;

// jumpstart-3d: a live mirror stands for the whole recipe of its body. Two mirrors of a body that is two mirrors of a body ... double at each step, so 6 KB
// of file could fill the memory. Each body gets so many shapes and features (outlines count too, 20 pieces for one), then a plain error.
export const MAX_NODES = 20000;
const MAX_DESIGN_NODES = 300000; // all bodies together
export const TOO_MANY = "This body repeats itself too many times to build (mirrors of mirrors, or patterns of patterns). Delete some of them.";
export const spend = (work, cost) => { if (!((work.left -= cost) >= 0)) throw Object.assign(new Error(TOO_MANY), { tooMany: true }); };
export const outlineCost = (regions) => (Array.isArray(regions) ? regions.reduce((n, r) => [r?.outer, ...(Array.isArray(r?.holes) ? r.holes : [])].reduce((k, loop) => k + (Array.isArray(loop) ? loop.length : 0), n), 0) / 20 : 0);
export const ownCost = (node) => 1 + (Array.isArray(node.mods) ? node.mods.length : 0);

// jumpstart-3d: the ids of the bodies that would go over, worked out without expanding anything: each body's count is kept, so a file made to
// double opens at once with that body marked. resolveNode's own limit stays the judge for what this only estimates (bodies that follow each other in a loop).
export function tooManyCopies(doc) {
  const byId = new Map(), sketches = new Map((doc.sketches || []).map((s) => [s?.id, s])), sizes = new Map(), over = new Set();
  for (const b of doc.bodies) if (b && b.node && !byId.has(b.id)) byId.set(b.id, b);
  const sizeOf = (id) => {
    let e = sizes.get(id);
    if (e) return e;
    sizes.set(id, (e = { n: 0, busy: true, loop: false }));
    e.n = cost(byId.get(id).node, e);
    e.busy = false;
    return e;
  };
  const follow = (id, e) => {
    if (!byId.has(id)) return 1;
    const src = sizeOf(id);
    if (src.busy || src.loop) e.loop = true;
    // a followed recipe is written out again for each follower, so its length counts as well
    src.text ??= JSON.stringify(byId.get(id).node).length / 1000;
    return src.busy ? 1 : src.n + src.text;
  };
  const cost = (node, e) => {
    if (!node || typeof node !== "object") return 0;
    let n = ownCost(node) + outlineCost(node.regions) + (sketches.get(node.sketch)?.ents?.length || 0) / 20;
    n += node.t === "mirror" && node.srcBody ? follow(node.srcBody, e) : cost(node.src, e);
    for (const c of Array.isArray(node.children) ? node.children : []) n += cost(c?.node, e);
    const tools = new Map();
    for (const m of Array.isArray(node.mods) ? node.mods : []) {
      if (m?.t === "bool") { const k = cost(m.tool, e); tools.set(m.id, k); n += k; }
      else if (m?.t === "pattern" && Array.isArray(m.feats)) for (const id of m.feats) n += 1 + (tools.get(id) || 0);
    }
    return n;
  };
  let total = 0;
  for (const id of byId.keys()) {
    let n = Infinity;
    try { const e = sizeOf(id); n = e.loop ? Math.max(e.n, MAX_NODES) : e.n; } catch (e) { /* nested too deeply to follow */ }
    if (n <= MAX_NODES && total + n <= MAX_DESIGN_NODES) total += n; else over.add(id);
  }
  return over;
}
