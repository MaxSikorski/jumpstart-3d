// jumpstart-3d: add imported parts together in one undo step.
import { store, nextSeq, IDENTITY } from "./store.js";
import { uid } from "./util.js";
import { nextName, groupBodiesInDoc } from "./ops.js";
import { repairMesh, packMesh, toB64, contentId, simplify, CAD_TRIANGLE_TARGET } from "./meshimport.js"; // jumpstart-3d: retain the CAD target

export function addPartBodies(app, parts, groups, label) {
  const meshes = parts.map((part) => { let mesh = repairMesh(part.pos).mesh; if (mesh.I.length / 3 > CAD_TRIANGLE_TARGET) { const result = simplify(mesh, CAD_TRIANGLE_TARGET); if (result?.mesh) mesh = result.mesh; } return mesh; });
  let top = [];
  store.update((doc) => {
    doc.assets = doc.assets || {};
    const children = groups.map(() => []), roots = [];
    parts.forEach((part, i) => {
      const bytes = packMesh(meshes[i]), asset = contentId(bytes), id = uid("b");
      if (!doc.assets[asset]) doc.assets[asset] = { kind: "mesh", name: part.name, data: toB64(bytes) };
      doc.bodies.push({ id, name: nextName(doc, part.name), seq: nextSeq(doc), color: /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(part.color || "") ? part.color : "#d8b98e", hole: false, hidden: false, m: IDENTITY.slice(), node: { t: "mesh", asset, keepPos: true, mods: [] } });
      const parent = part.path?.at(-1); (parent === undefined ? roots : children[parent]).push(id);
    });
    for (let i = groups.length - 1; i >= 0; i--) {
      const ids = children[i], id = groupBodiesInDoc(doc, ids, { name: groups[i].name || "Group" });
      const target = groups[i].parent == null ? roots : children[groups[i].parent];
      target.push(...(id ? [id] : ids));
    }
    top = roots;
  }, label);
  app.select && app.select(top);
  const t0 = Date.now();
  const iv = setInterval(() => {
    if (top.some((id) => !store.doc.bodies.some((body) => body.id === id))) {
      clearInterval(iv);
      return;
    }
    const ready = top.every((id) => (app.scene.views.get(id) || {}).data || app.scene.errors.has(id));
    if (ready || Date.now() - t0 > 90000) {
      clearInterval(iv);
      if (app.fit) app.fit();
    }
  }, 400);
  return top;
}
