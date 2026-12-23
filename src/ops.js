// Document operations shared by both modes.
import * as THREE from "three";
import { store, IDENTITY, nextSeq, findBody, primName, resolveNode, freezeNode, freezeMirrorsOf } from "./store.js";
import { uid, clone, nextColor } from "./util.js";
import { setExpr } from "./params.js"; // jumpstart-3d: parameters
import { fullMeshAssets } from "./fullmesh.js";
import { nodeAssets } from "./meshstore.js";
import { commitMeshCopies } from "./combinesplit.js";

export const M4 = (arr) => new THREE.Matrix4().fromArray(arr);
export const arr = (m) => m.toArray();

export const PRIM_DEFAULTS = {
  box: { w: 20, d: 20, h: 20, r: 0, c: 0 },
  cylinder: { w: 20, d: 20, h: 20, r: 0, c: 0 },
  sphere: { w: 20, d: 20, h: 20 },
  cone: { w: 20, d: 20, h: 20, top: 0 },
  pyramid: { w: 20, d: 20, h: 20, sides: 4 },
  wedge: { w: 20, d: 20, h: 20, r: 0, c: 0 },
  torus: { w: 20, d: 20, h: 4, tube: 4 },
  tube: { w: 20, d: 20, h: 20, wall: 2 },
  hemisphere: { w: 20, d: 20, h: 10 },
  prism: { w: 20, d: 20, h: 20, sides: 6, r: 0, c: 0 },
  text: { text: "TEXT", size: 15, h: 5, font: "sans" },
  star: { w: 20, d: 20, h: 5, points: 5, inner: 0.5 },
  heart: { w: 20, d: 18, h: 6 },
  roof: { w: 20, d: 20, h: 12 },
  roundroof: { w: 20, d: 20, h: 10 },
  paraboloid: { w: 20, d: 20, h: 20 },
  gem: { w: 20, d: 20, h: 20 },
  spring: { w: 20, d: 20, h: 30, turns: 5, wire: 2 },
  capsule: { w: 30, d: 12, h: 12 },
  arrow: { w: 30, d: 20, h: 5 },
};

let nameCounters = {};
export function nextName(doc, base) {
  let n = 1;
  const names = new Set(doc.bodies.map((b) => b.name));
  while (names.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

export function makePrimBody(doc, kind, m, opts = {}) {
  const p = { ...PRIM_DEFAULTS[kind], ...(opts.p || {}) };
  return {
    id: uid("b"),
    name: nextName(doc, opts.hole ? primName(kind) + " hole" : primName(kind)),
    seq: nextSeq(doc),
    color: opts.color || nextColor(),
    hole: !!opts.hole,
    hidden: false,
    m: m || IDENTITY.slice(),
    node: { t: "prim", kind, p, mods: [] },
  };
}

// matrix that puts local Z along a face normal, origin at point
export function frameOnFace(point, normal) {
  const z = normal.clone().normalize();
  let x = new THREE.Vector3(1, 0, 0);
  if (Math.abs(z.dot(x)) > 0.9) x = new THREE.Vector3(0, 1, 0);
  x = x.sub(z.clone().multiplyScalar(x.dot(z))).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  return new THREE.Matrix4().makeBasis(x, y, z).setPosition(point);
}

// sketch ids a body's features were built from
function sketchesUsed(b) {
  const out = new Set();
  JSON.stringify(b.node, (k, v) => { if (k === "sketch" && typeof v === "string") out.add(v); return v; });
  return out;
}
// jumpstart-3d: a sketch drawn on a face depends on that body's geometry.
export const sketchOnBody = (sketch, id) => sketch.onBody === id;
// ------------------------------------------------------------- folders and groups (Advanced Browser)
// doc.folders: { id, name, open, parent?, group? }. A body's folder is b.folder. Folders can sit in
// folders. A group (made by Group, Ctrl+G) is a folder whose bodies are picked together in the view.
export function folderById(doc, id) { return id ? (doc.folders || []).find((f) => f.id === id) || null : null; }
// a folder and the folders it sits in, innermost first
export function folderChain(doc, id) {
  const out = [], seen = new Set();
  for (let f = folderById(doc, id); f && !seen.has(f.id); f = folderById(doc, f.parent)) { seen.add(f.id); out.push(f); }
  return out;
}
// every body in a folder, also in the folders inside it
export function bodiesInFolder(doc, id) { return doc.bodies.filter((b) => b.folder && folderChain(doc, b.folder).some((f) => f.id === id)).map((b) => b.id); }
// the outermost group a body is in (null when it isn't in one)
export function groupOfBody(doc, bodyId) {
  const b = findBody(doc, bodyId);
  if (!b || !b.folder) return null;
  const gs = folderChain(doc, b.folder).filter((f) => f.group);
  return gs.length ? gs[gs.length - 1] : null;
}
export function nextFolderName(doc, base) {
  const names = new Set((doc.folders || []).map((x) => x.name));
  let n = 1; while (names.has(base + " " + n)) n++;
  return base + " " + n;
}
// folders whose bodies are all in this set (the outermost ones only)
export function wholeFolders(doc, idSet, onlyGroups = false) {
  const fs = (doc.folders || []).filter((f) => (!onlyGroups || f.group));
  const full = new Set(fs.filter((f) => { const ids = bodiesInFolder(doc, f.id); return ids.length && ids.every((id) => idSet.has(id)); }).map((f) => f.id));
  return fs.filter((f) => full.has(f.id) && !folderChain(doc, f.parent).some((p) => full.has(p.id)));
}
// groups with nothing left in them go (plain folders stay: they can be filled again)
export function pruneGroups(doc) {
  if (!doc.folders || !doc.folders.length) return;
  for (let pass = 0; pass < 8; pass++) {
    const used = new Set();
    for (const b of doc.bodies) for (const f of folderChain(doc, b.folder)) used.add(f.id);
    const gone = doc.folders.filter((f) => f.group && !used.has(f.id));
    if (!gone.length) break;
    const ids = new Set(gone.map((f) => f.id));
    for (const f of doc.folders) if (ids.has(f.parent)) f.parent = gone.find((g) => g.id === f.parent).parent;
    doc.folders = doc.folders.filter((f) => !ids.has(f.id));
  }
  for (const b of doc.bodies) if (b.folder && !folderById(doc, b.folder)) delete b.folder;
}
// jumpstart-3d: the makers whose set is several bodies: the first body holds the settings (b[maker]), every other one points back at it (b[part])
export const MAKER_OF_PART = { gearPart: "gear", jigPart: "jig", binPart: "bin", binLid: "bin", hingePart: "hinge", fitPart: "fitcase", lampPart: "lamp", gameboardPart: "gameboard" };
const MAKERS = ["fastener", ...new Set(Object.values(MAKER_OF_PART))];
// jumpstart-3d: the maker a body came from and the body that holds its settings: { maker, id }; null for an ordinary body, or a part whose set is gone
export function makerOf(doc, b) {
  const own = MAKERS.find((k) => b[k]);
  if (own) return { maker: own, id: b.id };
  for (const [part, maker] of Object.entries(MAKER_OF_PART)) if (b[part] && findBody(doc, b[part])?.[maker]) return { maker, id: b[part] };
  return null;
}
// jumpstart-3d: a maker's bodies name each other by id. The copies must name the copies: otherwise editing the copy changes the original's parts, and
// editing the original deletes the copied ones. A part copied without its maker becomes an ordinary body. Every command that copies bodies calls this
// (or copyGroups, which does) once per set of copies, with [old id, new id] pairs.
export function copyMakerSets(doc, pairs) {
  const to = new Map(pairs);
  for (const [, id] of pairs) {
    const b = findBody(doc, id);
    if (!b) continue;
    for (const part of Object.keys(MAKER_OF_PART)) if (b[part] !== undefined) { if (to.has(b[part])) b[part] = to.get(b[part]); else delete b[part]; }
    for (const main of MAKERS) {
      const set = b[main];
      if (!set || typeof set !== "object") continue;
      if (set.ids && typeof set.ids === "object") set.ids = Object.fromEntries(Object.entries(set.ids).filter(([, x]) => to.has(x)).map(([k, x]) => [k, to.get(x)]));
      for (const k of ["lidId", "bId", "pinId"]) if (set[k] != null) set[k] = to.get(set[k]) ?? null; // (a bin's lid; a hinge's second leaf and pin)
      if (set.jids) set.jids = {}; // (a gear set's motion joints are not copied: Edit makes the copy its own)
      // the things a case is made for: the copies when they came along, else the same ones, which then stay where they are
      if (Array.isArray(set.items)) { if (!set.items.every((x) => to.has(x))) set.putIn = false; set.items = set.items.map((x) => to.get(x) ?? x); }
    }
  }
}
// jumpstart-3d: is a click (hit) on the spot of a placed hole? Both { p, n } on the same body: the faces look the same way and lie level, so the hole
// right behind it on the far side, or on a step below, doesn't count
export function sameFaceSpot(hole, hit, slack) {
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  return dot(hole.n, hit.n) > 0.9 && Math.abs(dot(hit.p.map((v, i) => v - hole.p[i]), hole.n)) <= slack;
}
// copies of bodies (Duplicate, Paste): a whole group copied makes a new group for the copies
export function copyGroups(doc, pairs) {
  copyMakerSets(doc, pairs); // jumpstart-3d
  if (!doc.folders || !doc.folders.length) return;
  const src = new Set(pairs.map(([a]) => a));
  const map = new Map();
  const copyF = (f, parent) => {
    const c = { ...f, id: uid("fd"), name: f.group ? nextFolderName(doc, "Group") : f.name + " copy", parent: parent || undefined };
    doc.folders.push(c); map.set(f.id, c.id);
    for (const k of doc.folders.filter((x) => x.parent === f.id && !map.has(x.id))) copyF(k, c.id);
  };
  // (the copies already sit in their originals' folders: they count as part of what was copied)
  for (const f of wholeFolders(doc, new Set([...src, ...pairs.map(([, b]) => b)]), true)) copyF(f, f.parent);
  for (const [a, b] of pairs) { const sb = findBody(doc, a), cb = findBody(doc, b); if (sb && cb && sb.folder && map.has(sb.folder)) cb.folder = map.get(sb.folder); }
}

// Deleting bodies also deletes the sketches that belonged only to them (drawn on
// their faces or used only by their features), so no stray lines are left behind.
export function deleteBodies(ids, label = "Delete") {
  if (!ids.length) return 0;
  let removed = 0;
  store.update((doc) => {
    const gone = doc.bodies.filter((b) => ids.includes(b.id));
    freezeMirrorsOf(doc, ids);
    doc.bodies = doc.bodies.filter((b) => !ids.includes(b.id));
    pruneGroups(doc);
    // jumpstart-3d: parts whose maker body is gone are ordinary bodies from now on, so Edit opens the ordinary tools (Undo gives the set back)
    for (const part of ["fitPart", "lampPart", "gameboardPart"]) for (const b of doc.bodies) if (b[part] && ids.includes(b[part])) delete b[part];
    // jumpstart-3d: after freezeMirrorsOf, so a mirror kept as a fixed copy keeps the mesh data it now holds
    const removedMeshes = new Set();
    for (const b of gone) fullMeshAssets(b.node, removedMeshes);
    if (removedMeshes.size && doc.assets) {
      const remainingAssets = nodeAssets(doc.bodies);
      for (const id of removedMeshes) if (!remainingAssets.has(id)) delete doc.assets[id];
    }
    const usedByGone = new Set(), usedByKept = new Set();
    for (const b of gone) for (const id of sketchesUsed(b)) usedByGone.add(id);
    for (const b of doc.bodies) for (const id of sketchesUsed(b)) usedByKept.add(id);
    const before = doc.sketches.length;
    doc.sketches = doc.sketches.filter((sk) => usedByKept.has(sk.id) || !(usedByGone.has(sk.id) || ids.some(id => sketchOnBody(sk, id)))); // jumpstart-3d: shared face attachment check
    removed = before - doc.sketches.length;
  }, label);
  return removed;
}

export function duplicateBodies(ids, offset = [0, 0, 0]) {
  const newIds = [], pairs = [];
  store.update((doc) => {
    for (const id of ids) {
      const b = findBody(doc, id);
      if (!b) continue;
      const c = clone(b);
      c.id = uid("b");
      c.seq = nextSeq(doc);
      c.name = nextName(doc, b.name.replace(/\s\d+$/, ""));
      const m = M4(b.m).premultiply(new THREE.Matrix4().makeTranslation(...offset));
      c.m = arr(m);
      doc.bodies.push(c);
      newIds.push(c.id);
      pairs.push([id, c.id]);
    }
    copyGroups(doc, pairs);
  }, "Duplicate");
  return newIds;
}

// Tinkercad-style group: union of solids minus holes. op "intersect" for Combine > Intersect.
export function groupBodies(ids, opts = {}) {
  let gid = null;
  store.update((doc) => { gid = groupBodiesInDoc(doc, ids, opts); return gid ? undefined : false; }, opts.label || "Group");
  return gid;
}

export function groupBodiesChecked(app, ids, opts = {}) {
  const hasFullDetail = ids.some(id => {
    const body = findBody(store.doc, id);
    return body && fullMeshAssets(resolveNode(body.node, store.doc)).size;
  });
  if (!hasFullDetail) return groupBodies(ids, opts);
  let id;
  return commitMeshCopies(app, doc => { id = groupBodiesInDoc(doc, ids, opts); }, opts.label || "Group").then(() => id);
}

// jumpstart-3d: prepare a Group without committing, so its pieces share one undo step.
export function groupBodiesInDoc(doc, ids, opts = {}) {
  const bodies = ids.map((id) => findBody(doc, id)).filter(Boolean);
  if (bodies.length < 2) return false;
  const first = opts.target ? findBody(doc, opts.target) : bodies.find((b) => !b.hole) || bodies[0];
  const ordered = [first, ...bodies.filter((b) => b !== first)];
  const children = ordered.map((b) => ({
    node: freezeNode(b.node, doc), m: b.m, hole: opts.op === "cut" ? b !== first : !!b.hole, name: b.name, color: b.color,
  }));
  const allHoles = children.every((c) => c.hole);
  const g = {
    id: uid("b"),
    name: opts.name || (opts.op ? first.name : nextName(doc, allHoles ? "Hole group" : "Group")),
    seq: nextSeq(doc),
    color: first.hole ? (bodies.find((b) => !b.hole) || first).color : first.color,
    hole: allHoles,
    hidden: false,
    m: IDENTITY.slice(),
    node: { t: "group", op: opts.op === "intersect" ? "intersect" : undefined, children, mods: [] },
  };
  const keep = new Set(opts.keepTools ? [first.id] : ids);
  freezeMirrorsOf(doc, [...keep]);
  doc.bodies = doc.bodies.filter((b) => !keep.has(b.id));
  doc.bodies.push(g);
  pruneGroups(doc); // jumpstart-3d: an Advanced group whose bodies all went into this one leaves no empty row in the Browser
  return g.id;
}

// Push a stretch (x' = k*x + o) into a group's children. Only works when every child
// frame lines up with the group's axes.
export function scaleChildren(node, k, o) {
  const perm = (v) => { const i = [0, 1, 2].find((j) => Math.abs(Math.abs(v[j]) - 1) < 1e-9); return i === undefined ? null : i; };
  const plan = [];
  for (const c of node.children) {
    const m = c.m || IDENTITY;
    const cols = [0, 1, 2].map((j) => perm([m[4 * j], m[4 * j + 1], m[4 * j + 2]]));
    if (cols.some((x) => x === null)) return false;
    plan.push(cols.map((i) => k[i]));
  }
  node.children.forEach((c, n) => {
    const kc = plan[n];
    const m = (c.m || IDENTITY).slice();
    for (let i = 0; i < 3; i++) m[12 + i] = m[12 + i] * k[i] + o[i];
    c.m = m;
    const nd = c.node;
    const plain = nd.t === "prim" && !(nd.mods && nd.mods.length) && !["torus", "text"].includes(nd.kind);
    if (plain) { nd.p = { ...nd.p, w: nd.p.w * kc[0], d: nd.p.d * kc[1], h: nd.p.h * kc[2] }; if (nd.kind === "tube" && nd.p.wall) nd.p.wall *= Math.min(kc[0], kc[1]); ["w", "d", "h"].forEach((key, i) => { if (Math.abs(kc[i] - 1) > 1e-9) setExpr(nd, key, null); }); } // jumpstart-3d: parameters. a stretched size stops following its parameter
    else {
      nd.mods = nd.mods || [];
      const last = nd.mods[nd.mods.length - 1];
      if (last && last.t === "scale") { last.k = last.k.map((v, i) => v * kc[i]); last.o = last.o.map((v, i) => v * kc[i]); }
      else nd.mods.push({ id: uid("f"), seq: 0, t: "scale", k: kc, o: [0, 0, 0] });
    }
  });
  node.mods = [];
  return true;
}

export function ungroupBody(id) {
  const out = [];
  store.update((doc) => {
    const g = findBody(doc, id);
    if (!g || g.node.t !== "group") return false;
    const gm = M4(g.m);
    const idx = doc.bodies.indexOf(g);
    // a resized group hands its Scale feature down to the children
    const mods = (g.node.mods || []).filter((m) => !(m.t === "keeppiece" && m.sole)); // jumpstart-3d: a sole keep-piece (films dropped by Group) goes away with the group
    if (mods.length === 1 && mods[0].t === "scale" && !scaleChildren(g.node, mods[0].k, mods[0].o)) return false;
    const kids = g.node.children.map((c) => {
      const b = {
        id: uid("b"),
        name: c.name || nextName(doc, "Body"),
        seq: nextSeq(doc),
        color: c.color || g.color,
        hole: !!c.hole,
        hidden: false,
        m: arr(gm.clone().multiply(M4(c.m))),
        node: c.node,
      };
      out.push(b.id);
      return b;
    });
    doc.bodies.splice(idx, 1, ...kids);
  }, "Ungroup");
  return out;
}

export function transformBodies(ids, mat, label = "Move", doc = null) {
  const apply = (d) => {
    for (const id of ids) {
      const b = findBody(d, id);
      if (b) b.m = arr(M4(b.m).premultiply(mat));
    }
  };
  if (doc) return apply(doc);
  store.update(apply, label);
}

export function setBodyProps(ids, props, label = "Edit") {
  store.update((doc) => {
    for (const id of ids) {
      const b = findBody(doc, id);
      if (!b) continue; // jumpstart-3d
      Object.assign(b, props);
      // jumpstart-3d: one colour for a multicolour group turns Multicolor off, as Beginner's colour buttons do (beginner.js paint), so
      // jumpstart-3d: the colour shows (the page API's and MCP's set_color come here)
      if (props.color != null && b.node && b.node.t === "group" && b.node.multi) b.node.multi = false;
    }
  }, label);
}
