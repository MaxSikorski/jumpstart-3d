// Read replacement geometry with the same parsers and triangle limit as Insert.
import { CAD_TRIANGLE_TARGET, contentId, readMeshFile, repairMesh, simplify } from "./meshimport.js";
import { readLayerscape } from "./lsimport.js";
import { objParts } from "./partsimport.js";

export const REPLACE_MODELS = ".stl,.obj,.3mf,.step,.stp,model/stl,model/obj,model/3mf,application/sla";

export async function readReplacement(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (!/\.(stl|obj|3mf|stp|step)$/i.test(file.name)) throw new Error("Choose an STL, 3MF, OBJ or STEP file.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (ext === "step" || ext === "stp") return { kind: "step", bytes };

  const obj = ext === "obj" ? objParts(bytes) : [];
  const kit = ext === "3mf" ? await readLayerscape(bytes) : null;
  let info;
  if (obj.length > 1) info = { ...repairMesh(obj[0].pos), format: "OBJ", unitFromFile: null, parts: obj.length };
  else if (kit) info = { ...repairMesh(kit.parts[0].pos), format: "3MF", unitFromFile: "millimeter", parts: kit.parts.length };
  else info = await readMeshFile(bytes, file.name, { firstPart: true });
  const ntOrig = info.mesh.I.length / 3;
  if (!ntOrig) throw new Error("This file has no usable triangles in its first part.");
  const { mesh, err } = ntOrig > CAD_TRIANGLE_TARGET ? simplify(info.mesh, CAD_TRIANGLE_TARGET) : { mesh: info.mesh, err: 0 };
  return { kind: "mesh", mesh, info: { format: info.format, unitFromFile: info.unitFromFile, report: info.report, err }, parts: info.parts, ntOrig };
}

export async function replacementAsset(bytes, data, assets, cachedAssets) {
  // The sampled ID can miss a byte change. The worker can also retain an asset from another design.
  const conflicts = id => {
    const saved = assets?.[id], cached = cachedAssets.get(id)?.bytes;
    return (saved && saved.data !== data) ||
      (cached && (cached.length !== bytes.length || !cached.every((v, i) => v === bytes[i])));
  };
  const base = contentId(bytes);
  // Web Crypto is unavailable on some self-hosted HTTP installs. Hash every byte there too.
  const digest = globalThis.crypto?.subtle
    ? Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), b => b.toString(16).padStart(2, "0")).join("")
    : contentId(bytes, 1);
  const asset = conflicts(base) ? `${base}-${digest.slice(0, 12)}` : base;
  if (asset !== base && conflicts(asset)) throw new Error("The replacement conflicts with an existing asset.");
  return { asset, probeKey: `inspect:replace:${asset}:${digest}` };
}

const ownerOfPart = { gearPart: "gear", jigPart: "jig", binPart: "bin", binLid: "bin", hingePart: "hinge", fitPart: "fitcase", lampPart: "lamp", gameboardPart: "gameboard" }; // jumpstart-3d: the last three, makers of the JumpStart original 3.0.8.90
const origins = ["gear", "jig", "fastener", "bin", "hinge", "sculpt", "codeCad", "turned", "fitcase", "lamp", "gameboard", "storageOf", "lampGen", "gbGen", ...Object.keys(ownerOfPart)];
export function replaceBodyNode(doc, body, node) {
  const removedJoints = new Set();
  if (origins.some(key => body[key])) {
    for (const joint of doc.joints || []) if (joint.body === body.id) removedJoints.add(joint.id);
    if (removedJoints.size) {
      doc.joints = doc.joints.filter(joint => !removedJoints.has(joint.id));
      for (const joint of doc.joints) if (removedJoints.has(joint.link?.to)) delete joint.link;
    }
  }
  // Disconnect both ends so editing the old generator cannot overwrite the replacement.
  for (const [part, origin] of Object.entries(ownerOfPart)) {
    if (body[origin]) {
      for (const b of doc.bodies) if (b[part] === body.id) delete b[part];
    }
    const owner = body[part] && doc.bodies.find(b => b.id === body[part])?.[origin];
    if (!owner) continue;
    for (const [key, id] of Object.entries(owner.ids || {})) {
      if (id !== body.id) continue;
      delete owner.ids[key];
      if (owner.jids) delete owner.jids[key];
    }
    for (const [key, id] of Object.entries(owner.jids || {})) if (removedJoints.has(id)) delete owner.jids[key];
    for (const key of ["lidId", "bId", "pinId"]) if (owner[key] === body.id) delete owner[key];
  }
  const oldAsset = body.node.asset;
  body.node = node;
  const usesAsset = value => value && typeof value === "object" && (value.asset === oldAsset || Object.values(value).some(usesAsset));
  if (oldAsset && oldAsset !== node.asset && !doc.bodies.some(b => usesAsset(b.node))) delete doc.assets?.[oldAsset];
  for (const key of origins) delete body[key];
  return removedJoints.size;
}
