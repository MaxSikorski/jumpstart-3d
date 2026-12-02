// jumpstart-3d: project mesh payloads and the portable asset table.
import { fromB64, toB64 } from "./meshimport.js";

export function nodeAssets(node, ids = new Set()) {
  if (!node || typeof node !== "object") return ids;
  if (typeof node.asset === "string") ids.add(node.asset);
  if (typeof node.sculpt?.data === "string") ids.add(node.sculpt.data);
  for (const value of Object.values(node)) if (value && typeof value === "object") nodeAssets(value, ids);
  return ids;
}

export function usedAssetEntries(doc) {
  if (!doc.assets) return [];
  const ids = nodeAssets(doc.bodies);
  return Object.entries(doc.assets).filter(([id]) => ids.has(id));
}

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
  for (const id of nodeAssets(node)) {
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
