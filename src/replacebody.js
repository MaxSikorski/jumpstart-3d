// Read replacement geometry with the same parsers and triangle limit as Insert.
import { CAD_TRIANGLE_TARGET, readMeshFile, repairMesh, simplify } from "./meshimport.js";
import { objParts } from "./partsimport.js";

export const REPLACE_MODELS = ".stl,.obj,.3mf,.step,.stp,model/stl,model/obj,model/3mf,application/sla";

export async function readReplacement(file) {
  const ext = file.name.split(".").pop().toLowerCase();
  if (!/\.(stl|obj|3mf|stp|step)$/i.test(file.name)) throw new Error("Choose an STL, 3MF, OBJ or STEP file.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (ext === "step" || ext === "stp") return { kind: "step", bytes };

  const obj = ext === "obj" ? objParts(bytes) : [];
  const multipartObj = obj.length > 1;
  const info = multipartObj
    ? { ...repairMesh(obj[0].pos), format: "OBJ", unitFromFile: null, parts: obj.length }
    : await readMeshFile(bytes, file.name, { firstPart: true });
  const ntOrig = info.mesh.I.length / 3;
  if (!ntOrig) throw new Error("This file has no usable triangles in its first part.");
  const { mesh, err } = ntOrig > CAD_TRIANGLE_TARGET ? simplify(info.mesh, CAD_TRIANGLE_TARGET) : { mesh: info.mesh, err: 0 };
  return { kind: "mesh", mesh, info: { format: info.format, unitFromFile: info.unitFromFile, report: info.report, err }, parts: info.parts, multipartObj, ntOrig };
}

// These features store picks on the result of the preceding step.
const faceFeatures = new Set(["fillet", "chamfer", "hole", "smartremove", "thread", "emboss", "facepat", "wrap", "route", "splitface", "fillopen"]);
export function usesBodyFaces(mod) {
  return faceFeatures.has(mod.t) || !!mod.faces?.length || mod.src === "keyhole" || mod.src === "rib";
}
