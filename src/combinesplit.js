// jumpstart-3d: keep editable pieces only when a cut creates new disconnected solids.
import { fullMeshAssets } from "./fullmesh.js";
import { store, findBody, nextSeq, resolveNode } from "./store.js";
import { clone, cloneDoc, uid } from "./util.js";
import { isNearEmpty } from "./pieces.js";

export function shouldSplitCombine({ op, beforeCount, afterCount, hasNonSolidFaces = false, isGroup = false, hasHoles = false }) {
  if (hasNonSolidFaces || !Number.isInteger(beforeCount) || beforeCount < 1 || !Number.isInteger(afterCount) || afterCount <= beforeCount) return false;
  return isGroup ? hasHoles : beforeCount === 1 && (op === "cut" || op === "intersect");
}

// Indexes of the solids worth keeping as bodies: a cut can leave a film or sliver of almost no thickness next to the real part
// (see pieces.js). If nothing qualifies or the measurements are missing, every piece stays.
export function significantPieces(volumes, areas, count) {
  const all = Array.from({ length: count }, (_, i) => i);
  if (!Array.isArray(volumes) || volumes.length !== count || !Array.isArray(areas) || areas.length !== count) return all;
  const keep = all.filter(i => !isNearEmpty(volumes[i], areas[i]));
  return keep.length ? keep : all;
}

// A cut that "succeeds" but returns the solid unchanged leaves the model as it was with no word. The volume of the result equals the volume
// before the cut, to within float noise (1e-9 of it, never less than 1e-3 mm3; a 2 mm pilot hole in a 200 mm cube still counts); a missing volume (null) never counts.
export function cutRemovedNothing(volumeBefore, volumeAfter) {
  if (!Number.isFinite(volumeBefore) || !Number.isFinite(volumeAfter) || volumeBefore <= 0 || volumeAfter <= 0) return false;
  return Math.abs(volumeBefore - volumeAfter) <= Math.max(1e-9 * volumeBefore, 1e-3);
}

export const GROUP_CUT_NOTHING = "The hole did not cut anything. Check that it overlaps the part, then try again (Undo brings the pieces back).";
export const COMBINE_CUT_NOTHING = "The cut did not remove anything. Check that the tool overlaps the part, then try again (Undo brings the pieces back).";

export function hasLaterKeepPiece(mods = [], modId) {
  const index = mods.findIndex(m => m.id === modId && m.src === "combine");
  return index >= 0 && mods.slice(index + 1).some(m => m.t === "keeppiece" && !m.sole);
}

async function stageDesign(app, label, run) {
  const source = store.doc, mode = app.mode, command = app.command, proposed = cloneDoc(source);
  let staged = null;
  const current = () => store.doc === source && app.mode === mode && app.command === command && store.preview === staged;
  const built = async (body) => {
    const deadline = Date.now() + 130000;
    while (true) {
      if (!current()) throw new Error(`${label} cancelled because the design changed. Try again.`);
      if (!body._key) throw new Error(app.scene.errors.get(body.id) || `${label} could not build this body.`);
      const result = app.kernel.get(body._key);
      if (result) {
        if (!result.ok) throw new Error(result.error);
        return result;
      }
      if (Date.now() > deadline) throw new Error(`${label} took too long. Try again.`);
      await new Promise(resolve => setTimeout(resolve, 25));
    }
  };
  // Until the atomic commit lands, store.doc still holds the inputs: tell waiters (tests, JS3D.ready) the app is busy.
  const scene = app.scene;
  scene.holdBusy = (scene.holdBusy || 0) + 1;
  const stage = doc => {
    // A resolution failure must not reuse the cloned body's previous mesh key.
    for (const b of doc.bodies) delete b._key;
    staged = doc;
    store.setTransient(doc);
  };
  try {
    return await run({ source, proposed, current, stage, built });
  } finally {
    scene.holdBusy--;
    if (staged && store.preview === staged) store.setPreview(null);
  }
}

export async function commitMeshCopies(app, prepare, label) {
  return stageDesign(app, label, async ({ source, proposed, current, stage, built }) => {
    prepare(proposed);
    const previous = new Map(source.bodies.map(body => [body.id, JSON.stringify(body.node)]));
    const outputs = proposed.bodies.filter(body => previous.get(body.id) !== JSON.stringify(body.node)
      && fullMeshAssets(resolveNode(body.node, proposed)).size);
    stage(proposed);
    for (const body of outputs) await built(body);
    if (!current()) throw new Error(label + " cancelled because the design changed. Try again.");
    store.update(doc => Object.assign(doc, proposed), label);
  });
}

export async function commitCombine(app, prepare, label, { target, op, edit = false } = {}) {
  return stageDesign(app, label, async ({ source, proposed, current, stage, built }) => {
    const id = prepare(proposed);
    if (!id) return [];
    const result = findBody(proposed, id);
    const isGroup = !target && result.node.t === "group";
    const hasHoles = isGroup && result.node.children.some(c => c.hole);
    let before;
    if (hasHoles || target && (op === "cut" || op === "intersect")) {
      const baseline = cloneDoc(isGroup ? proposed : source);
      const body = findBody(baseline, isGroup ? id : target);
      if (isGroup) body.node.children = body.node.children.filter(c => !c.hole);
      // An all-hole group has no solid baseline and cannot create cut pieces.
      if (!isGroup || body.node.children.length) {
        stage(baseline);
        before = (await built(body)).mesh;
        if (!current()) throw new Error(`${label} cancelled because the design changed. Try again.`);
      }
    }
    stage(proposed);
    const builtResult = await built(result);
    const count = builtResult.mesh.solidCount;
    const ids = [id];
    if (shouldSplitCombine({ op, isGroup, hasHoles, beforeCount: before?.solidCount, afterCount: count,
      hasNonSolidFaces: builtResult.mesh.hasNonSolidFaces || before?.hasNonSolidFaces })) {
      const whole = clone(result), names = new Set(proposed.bodies.map(b => b.name));
      let suffix = 1;
      const keep = significantPieces(builtResult.mesh.solidVolumes, builtResult.mesh.solidAreas, count);
      keep.forEach((i, n) => {
        const piece = n === 0 ? result : clone(whole);
        if (n > 0) {
          piece.id = uid("b"); piece.seq = nextSeq(proposed);
          do { piece.name = `${whole.name} (split${suffix === 1 ? "" : " " + suffix})`; suffix++; } while (names.has(piece.name));
          names.add(piece.name); proposed.bodies.push(piece); ids.push(piece.id);
        }
        piece.node.mods = piece.node.mods || [];
        piece.node.mods.push({ id: uid("f"), seq: nextSeq(proposed), t: "keeppiece", piece: i, count, ...(keep.length === 1 && count > 1 ? { sole: true } : {}) });
      });
      // Full-detail piece selection must succeed before publishing the edit.
      if (builtResult.mesh.indexed) {
        stage(proposed);
        for (const piece of ids) await built(findBody(proposed, piece));
      }
    }
    if (!current()) throw new Error(`${label} cancelled because the design changed. Try again.`);
    store.update(doc => Object.assign(doc, proposed), label);
    // The baseline (Group: the solids without their holes; Combine: the target before the cut) was built above, so this costs no extra build.
    // Editing an existing Combine starts from a baseline that already holds the cut, so the check only fits a commit that adds one.
    if (!edit && (hasHoles || op === "cut") && cutRemovedNothing(before?.volume, builtResult.mesh.volume)) app.toast(isGroup ? GROUP_CUT_NOTHING : COMBINE_CUT_NOTHING);
    return ids;
  });
}
