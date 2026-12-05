import { fullMeshAssets, unpackIndexed } from "./fullmesh.js";
import { assetPayload } from "./meshstore.js";
import { findBody, resolveNode, store } from "./store.js";

export function fullMeshSummary(app, ids) {
  let count = 0, found = false, missing = false;
  for (const id of ids) {
    const body = findBody(store.doc, id);
    if (!body) continue;
    let assets;
    try { assets = fullMeshAssets(resolveNode(body.node, store.doc)); }
    catch { continue; }
    if (!assets.size) continue;
    found = true;
    const mesh = app.kernel.get(body._key || "")?.mesh;
    if (mesh?.indexed) count += mesh.triangles.length / 3;
    else for (const asset of assets) {
      try { count += unpackIndexed(assetPayload(store.doc.assets[asset]).value).triangles.length / 3; }
      catch { missing = true; }
    }
  }
  return found ? "Full-detail mesh · " + (missing ? "triangle count unavailable" : count.toLocaleString() + " triangles") : "";
}
