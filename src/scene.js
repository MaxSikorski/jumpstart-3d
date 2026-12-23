// Keeps three.js objects in sync with the document and kernel results.
import * as THREE from "three";
import { isSafeMediaSrc, warnUnsafeMedia } from "./safeurl.js"; // jumpstart-3d: project pictures cannot fetch URLs
import { theme, sketchColor, sketchScaled } from "./theme.js";
import { thickLines } from "./thickline.js";
import { assetPayload, equalBytes, nodeAssets, ownFontIds, tooManyCopies, TOO_MANY } from "./meshstore.js"; // jumpstart-3d: detect changed imported bytes; mark bodies that repeat too much
import { store, resolveNode, bodyKey, regionsFor, sketchTexts } from "./store.js"; // jumpstart-3d: store, for the load count
import { fontAssetKey } from "./fontguard.js"; // jumpstart-3d
import { textContours } from "./textgeo.js";
import { resolveSketch, sampleCurve } from "./regions.js";
import { applyTextures, matchTextureFaces } from "./texture.js";
import { lookOf, heightColors } from "./appearance.js";
import { retainIndexedGeometry, releaseIndexedGeometry, indexedFace, translateMeshMatrix } from "./fullmeshview.js"; // jumpstart-3d: reuse full-detail display and picking buffers
import { syncMeshPreview, disposePreview, meshStretch } from "./meshpreview.js"; // jumpstart-3d: import preview

// textured meshes are expensive to make: keep the last few
// jumpstart-3d: an entry is used only for the very mesh it was made from. A key can get another mesh (a file's built shape, then the
// engine's own build of the same recipe), and the key alone would keep showing (and exporting) the textured copy of the first one.
const texCache = new Map();
export function texturedMesh(key, mesh, textures) {
  const k = key + "|" + JSON.stringify(textures);
  const hit = texCache.get(k);
  if (hit && hit.src === mesh) { texCache.delete(k); texCache.set(k, hit); return hit.out; } // jumpstart-3d: same source mesh only
  let out;
  try { out = applyTextures(mesh, textures); }
  catch (e) { console.warn("texture failed", e); out = mesh; }
  texCache.delete(k); texCache.set(k, { src: mesh, out }); // jumpstart-3d
  while (texCache.size > 8) texCache.delete(texCache.keys().next().value);
  return out;
}
// jumpstart-3d: is the textured copy of this very mesh ready (an entry for the same key can be of an earlier mesh)?
const hasTextured = (key, mesh, textures) => texCache.get(key + "|" + JSON.stringify(textures))?.src === mesh;
export const textureSig = (b) => (!b.hole && b.textures && b.textures.length ? JSON.stringify(b.textures) : "");

const ACCENT = new THREE.Color("#1f4fa8");
const HOVER = new THREE.Color("#e8a317");
const SEL_BLUE = new THREE.Color("#2f6fe8"), SEL_TOOL = new THREE.Color("#f08a24");

// fill geometry for a profile (text profiles carry their own letter shapes)
export function regionGeometry(r) {
  const V = (p) => new THREE.Vector2(p[0], p[1]);
  const mk = (outer, holes) => {
    const s = new THREE.Shape(outer.map(V));
    for (const h of holes) s.holes.push(new THREE.Path(h.map(V)));
    return s;
  };
  const shapes = r.shapes ? r.shapes.map((s) => mk(s.outer, s.holes)) : [mk(r.poly, r.holePolys)];
  return new THREE.ShapeGeometry(shapes);
}
// closed outline polylines of every text in a sketch
export function textOutlines(sk) {
  const out = [];
  for (const t of sketchTexts(sk)) for (const c of textContours(t.spec)) out.push({ id: t.id, pts: [...c, c[0]] });
  return out;
}

// a sketch's reference picture, as a see-through plane in sketch coordinates
const imgTex = new Map();
export function sketchImageMesh(im, onLoad, id) {
  // jumpstart-3d: reference pictures also come from untrusted projects.
  if (!isSafeMediaSrc(im.src, "image")) { warnUnsafeMedia(id || im.id || "sketch image"); return new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial()); }
  let tex = imgTex.get(im.src);
  if (!tex) {
    tex = new THREE.TextureLoader().load(im.src, () => onLoad && onLoad());
    tex.colorSpace = THREE.SRGBColorSpace;
    imgTex.set(im.src, tex);
    if (imgTex.size > 12) imgTex.delete(imgTex.keys().next().value);
  }
  const m = new THREE.Mesh(new THREE.PlaneGeometry(im.w, im.h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: im.opacity ?? 0.6, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }));
  // (pulled toward the viewer, so a picture on a body's face shows on top of the face)
  m.position.set(im.cx || 0, im.cy || 0, 0.02);
  m.rotation.z = ((im.rot || 0) * Math.PI) / 180;
  m.renderOrder = 1;
  m.userData.sketchImage = true;
  return m;
}

export function planeMatrix(pl) {
  const o = new THREE.Vector3(...pl.o), x = new THREE.Vector3(...pl.x).normalize(), n = new THREE.Vector3(...pl.n).normalize();
  const y = new THREE.Vector3().crossVectors(n, x).normalize();
  return new THREE.Matrix4().makeBasis(x, y, n).setPosition(o);
}

// a node's trailing Scale feature, and everything before it
function scaleOf(n) {
  const ms = n.mods || [], l = ms[ms.length - 1];
  const isS = l && l.t === "scale";
  return { k: isS ? l.k : [1, 1, 1], o: isS ? l.o : [0, 0, 0], pre: JSON.stringify({ ...n, mods: isS ? ms.slice(0, -1) : ms }) };
}

class BodyView {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    this.group.matrixAutoUpdate = false;
    this.mesh = null;
    this.edges = null;
    this.data = null;
    this.key = null;
    this.src = null; // jumpstart-3d: the kernel result's mesh shown (data may be its textured copy)
  }
  setData(data, body, style) {
    if (this.mesh) {
      this.clearFaceHighlight(); // jumpstart-3d: indexed highlights have their own small geometry
      this.group.remove(this.mesh);
      if (this.data.indexed) releaseIndexedGeometry(this.data); // jumpstart-3d: copies share their indexed geometry
      else this.mesh.geometry.dispose();
      for (const material of this.mats) material.dispose();
    }
    this.data = data;
    if (this.edges) { this.group.remove(this.edges); this.edges.geometry.dispose(); this.edges.material.dispose(); }
    const g = data.indexed ? retainIndexedGeometry(data) : new THREE.BufferGeometry(); // jumpstart-3d: full detail uses one indexed geometry
    if (!data.indexed) {
      g.setAttribute("position", new THREE.BufferAttribute(data.vertices, 3));
      g.setAttribute("normal", new THREE.BufferAttribute(data.normals, 3));
      g.setIndex(new THREE.BufferAttribute(data.triangles, 1));
      data.faceGroups.forEach(([s, c]) => g.addGroup(s, c, 0));
      g.computeBoundingSphere();
      g.computeBoundingBox();
    }
    this.mats = this.makeMats(body, style);
    this.dataVer = (this.dataVer || 0) + 1; this.apSig = null; this.faceMat = null;
    // jumpstart-3d: full-detail display is flat shaded and drawn once for the body material.
    if (data.indexed) {
      for (const m of this.mats) m.flatShading = true;
      for (const m of this.mats.slice(1)) { m.polygonOffsetFactor = -1; m.polygonOffsetUnits = -1; }
    }
    this.mesh = new THREE.Mesh(g, data.indexed ? this.mats[0] : this.mats);
    this.mesh.userData.bodyView = this;
    this.group.add(this.mesh);
    const eg = new THREE.BufferGeometry();
    // edge polylines -> segments
    const L = data.lines;
    eg.setAttribute("position", new THREE.BufferAttribute(L, 3));
    const idx = [];
    for (const [s, c] of data.edgeGroups) for (let i = s; i < s + c - 1; i++) idx.push(i, i + 1);
    eg.setIndex(idx);
    this.edgeIdx = idx;
    this.edges = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: theme.c.edge, transparent: true, opacity: theme.c.edgeOpacity }));
    this.edges.renderOrder = 2;
    this.group.add(this.edges);
    this.applyStyle(body, style);
  }
  makeMats(body, style) {
    const base = new THREE.MeshStandardMaterial({ color: body.color || "#a7b0ba", roughness: 0.62, metalness: 0.04, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1, side: THREE.DoubleSide });
    const hover = base.clone(); hover.color = HOVER.clone(); hover.emissive = new THREE.Color("#5a3a00"); hover.emissiveIntensity = 0.25;
    const sel = base.clone(); sel.color = new THREE.Color("#4a86f0"); sel.emissive = new THREE.Color("#0c3a99"); sel.emissiveIntensity = 0.45;
    return [base, hover, sel];
  }
  applyStyle(body, style) {
    if (!this.mesh) return;
    const [base, hover, sel] = this.mats;
    const hole = body.hole;
    const color = style.mono ? "#b4bcc5" : body.color || "#a7b0ba";
    const cut = !!body.cutPreview; // the volume an extrude is about to cut away
    base.color.set(cut ? "#e5484d" : hole ? "#8f99a3" : style.collide ? "#e5484d" : color);
    // style.standIn: an earlier step of a slow body, shown while it builds
    const ghost = hole || style.ghost || cut || !!style.standIn;
    // (for the Projector: the color without any highlight, and whether this is a see-through preview)
    this.plainColor = base.color.clone(); this.ghost = ghost || !!style.collide;
    for (const m of [base, hover, sel]) {
      m.transparent = ghost;
      m.opacity = cut ? 0.5 : hole ? 0.32 : style.ghost ? 0.25 : style.standIn ? 0.45 : 1;
      m.depthWrite = !ghost;
      m.needsUpdate = true;
    }
    const em = this.edges.material;
    // selected bodies take on a strong blue tint (tool bodies of a Combine: orange) so it's
    // obvious at a glance what is selected
    const pick = style.tool ? SEL_TOOL : style.selected ? SEL_BLUE : null;
    this.tinted = false;
    if (pick && !cut && !style.collide) { base.color.lerp(pick, hole ? 0.4 : 0.55); this.tinted = true; }
    if (style.tool) { em.color.set("#d9480f"); em.opacity = 1; base.emissive = new THREE.Color("#6a2400"); base.emissiveIntensity = 0.35; }
    else if (style.selected) { em.color.set(theme.c.accent); em.opacity = 1; base.emissive = new THREE.Color("#0e3a99"); base.emissiveIntensity = 0.4; }
    else if (style.hovered) { em.color.set(theme.c.hover); em.opacity = 1; base.emissive = new THREE.Color("#3b2a00"); base.emissiveIntensity = 0.12; }
    else if (cut) { em.color.set("#c81e1e"); em.opacity = 1; base.emissive = new THREE.Color("#5a0000"); base.emissiveIntensity = 0.35; }
    else if (style.collide) { em.color.set("#ff2d2d"); em.opacity = 1; base.emissive = new THREE.Color("#5a0000"); base.emissiveIntensity = 0.3; }
    else { em.color.set(hole ? "#4c5662" : theme.c.edge); em.opacity = theme.name === "contrast" ? 1 : style.edgesStrong ? 0.7 : 0.38; base.emissiveIntensity = 0; }
    if (body.locked && !style.selected && !style.hovered) { em.color.set(theme.name === "light" ? "#7c8794" : "#9aa6b2"); em.opacity = 0.9; }
    this.mesh.renderOrder = ghost ? 3 : 0;
    this.mesh.castShadow = this.mesh.receiveShadow = !ghost;
    this.applyAppearance(ghost || cut || style.collide ? null : style.appearance, base, ghost || cut || style.collide || style.mono ? null : style.multi);
  }
  // colors and simulated materials (Advanced mode): the whole body and/or single faces
  applyAppearance(ap, base, multi = null) {
    const env = ap && this.scene.vp.studioEnv ? this.scene.vp.studioEnv() : null;
    let zr = null; // the body's bottom and top, for rainbow / gradient silk
    const zRange = () => { if (!zr) { const g = this.mesh.geometry; if (!g.boundingBox) g.computeBoundingBox(); this.mesh.updateMatrixWorld(); const b = g.boundingBox.clone().applyMatrix4(this.mesh.matrixWorld); zr = [b.min.z, b.max.z]; } return zr; };
    const setLook = (m, a) => {
      const L = lookOf(a);
      m.color.set(L.color);
      m.metalness = L.metal; m.roughness = L.rough;
      m.envMap = env; m.envMapIntensity = L.env ?? (L.metal > 0.5 ? 1.9 : 0.6);
      if (L.opacity < 1) { m.transparent = true; m.opacity = L.opacity; m.depthWrite = false; }
      if (L.fx) heightColors(m, L, ...zRange()); else heightColors(m, L, 0, 0);
      m.needsUpdate = true;
    };
    if (ap && ap.body) { setLook(base, ap.body); this.tinted = false; }
    else {
      if (base.userData.fxKey) heightColors(base, { fx: null }, 0, 0);
      if (base.metalness !== 0.04 || base.envMap) { base.metalness = 0.04; base.roughness = 0.62; base.envMap = null; base.needsUpdate = true; }
    }
    const faces = !this.data.indexed && ap && ap.faces && ap.faces.length ? ap.faces : null;
    // a multicolor group: each face in the color of the part it came from
    const kidCols = !faces && multi && this.data && !this.data.indexed && this.data.faceKids ? multi : null; // jumpstart-3d: an indexed body draws with one material, so it never takes per-face colors
    const sig = faces ? JSON.stringify(faces) + "|" + this.dataVer : kidCols ? "kids:" + kidCols.join(",") + "|" + this.dataVer : "";
    if (sig !== this.apSig) {
      this.apSig = sig;
      for (const m of this.mats.splice(3)) m.dispose(); // drop old face materials
      this.faceMat = null;
      if (kidCols) {
        this.faceMat = new Map();
        const byCol = new Map();
        this.data.faceKids.forEach((k, i) => {
          const col = k >= 0 ? kidCols[k] : null;
          if (!col) return;
          let mi = byCol.get(col);
          if (mi === undefined) {
            const m = this.mats[0].clone();
            m.userData.fxKey = null; m.onBeforeCompile = () => {}; m.customProgramCacheKey = () => "";
            m.color.set(col);
            this.mats.push(m); mi = this.mats.length - 1; byCol.set(col, mi);
          }
          this.faceMat.set(i, mi);
        });
      } else if (faces) {
        this.faceMat = new Map();
        for (const f of faces) {
          const idx = matchTextureFaces(this.data, [f]);
          if (!idx.length) continue;
          const m = this.mats[0].clone();
          m.userData.fxKey = null; m.onBeforeCompile = () => {}; m.customProgramCacheKey = () => "";
          setLook(m, f);
          m.userData.look = f;
          this.mats.push(m);
          for (const i of idx) this.faceMat.set(i, this.mats.length - 1);
        }
      }
      this.mesh.material = this.data.indexed ? base : this.mats; // jumpstart-3d: one draw for indexed bodies
    }
    // face materials follow the body's highlight
    for (let i = 3; i < this.mats.length; i++) { const m = this.mats[i]; m.emissive.copy(base.emissive); m.emissiveIntensity = base.emissiveIntensity; if (m.envMap !== env) { m.envMap = env; m.needsUpdate = true; } }
  }
  setFaceStates(states) {
    // states: Map(faceIndex -> 1 hover | 2 selected)
    if (!this.mesh) return;
    if (this.data.indexed) { this.highlightIndexedFaces(states); return; } // jumpstart-3d: highlight only the picked triangles
    const groups = this.mesh.geometry.groups;
    groups.forEach((g, i) => (g.materialIndex = states.get(i) || (this.faceMat && this.faceMat.get(i)) || 0));
  }
  // jumpstart-3d: batch the sparse face highlights into one draw per material.
  highlightIndexedFaces(states) {
    const sig = JSON.stringify([...states]);
    if (sig === this.faceHighlightSig) return;
    this.clearFaceHighlight();
    this.faceHighlightSig = sig;
    if (!states.size) return;
    const { vertices, triangles } = this.data;
    const positions = [], geometry = new THREE.BufferGeometry();
    for (const mat of [1, 2]) {
      const start = positions.length / 3;
      for (const [face, picked] of states) if (picked === mat && face >= 0 && face * 3 < triangles.length) {
        for (let i = face * 3; i < face * 3 + 3; i++) {
          const v = triangles[i] * 3;
          positions.push(vertices[v], vertices[v + 1], vertices[v + 2]);
        }
      }
      if (positions.length / 3 > start) geometry.addGroup(start, positions.length / 3 - start, mat);
    }
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.computeVertexNormals();
    this.faceHighlight = new THREE.Mesh(geometry, this.mats);
    this.faceHighlight.raycast = () => {};
    this.faceHighlight.renderOrder = 4;
    this.mesh.add(this.faceHighlight);
  }
  clearFaceHighlight() {
    this.faceHighlightSig = null;
    if (!this.faceHighlight) return;
    this.mesh.remove(this.faceHighlight);
    this.faceHighlight.geometry.dispose();
    this.faceHighlight = null;
  }
  dispose() {
    this.clearFaceHighlight(); // jumpstart-3d: release indexed face highlights
    disposePreview(this); // jumpstart-3d: import preview
    if (this.mesh) {
      if (this.data.indexed) releaseIndexedGeometry(this.data); // jumpstart-3d: last view releases the GPU buffers
      else this.mesh.geometry.dispose();
      for (const material of this.mats) material.dispose();
    }
    if (this.edges) { this.edges.geometry.dispose(); this.edges.material.dispose(); }
  }
}

// area of one face of a built mesh (cached on the mesh data)
export function faceArea(d, fi) {
  if (!d || fi < 0 || !d.faceGroups || !d.faceGroups[fi]) return 0;
  if (!d._fa) d._fa = new Map();
  if (d._fa.has(fi)) return d._fa.get(fi);
  const V = d.vertices, T = d.triangles, [s0, c] = d.faceGroups[fi];
  let a = 0;
  for (let k = s0; k < s0 + c; k += 3) {
    const i = T[k] * 3, j = T[k + 1] * 3, l = T[k + 2] * 3;
    const ux = V[j] - V[i], uy = V[j + 1] - V[i + 1], uz = V[j + 2] - V[i + 2], wx = V[l] - V[i], wy = V[l + 1] - V[i + 1], wz = V[l + 2] - V[i + 2];
    a += Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
  }
  d._fa.set(fi, a);
  return a;
}
// jumpstart-3d: rf3-seed. A body's view belongs to one load of a design: it only ever shows a mesh that came during that load (the
// engine's build, or the opened file's own mesh). Body ids repeat across designs ("b1"), so a view kept across a load would keep the
// last design's shape on screen, and in every export that reads the views, whenever the new body fails or is not built yet. So the
// first sync after a load starts with no views and no errors; a recipe the engine has already built is drawn again in that same sync.
// The count is kept by a listener added when this module loads, before app.js adds the listener that syncs the scene, so it is
// always counted before that sync runs.
let loads = 0; // jumpstart-3d: rf3-seed
store.on((kind) => { if (kind === "load") loads++; }); // jumpstart-3d: rf3-seed
export class SceneSync {
  constructor(vp, kernel) {
    this.vp = vp;
    this.kernel = kernel;
    this.loads = loads; // jumpstart-3d: rf3-seed. the load the views belong to
    this.views = new Map(); // bodyId -> BodyView
    this.sketchViews = new Map();
    this.errors = new Map(); // bodyId -> message
    this.root = new THREE.Group();
    vp.world.add(this.root);
    this.sketchRoot = new THREE.Group();
    vp.world.add(this.sketchRoot);
    this.edgeHi = new THREE.Group();
    vp.world.add(this.edgeHi);
    this.state = { selected: new Set(), hovered: null, faces: new Map(), edges: [], hoverEdge: null, ghost: new Set(), pre: new Set(), tools: new Set(), hideSketch: null, mode: "advanced", pose: new Map(), simHide: new Set(), collide: new Set(), iso: null };
    // construction planes
    this.planeRoot = new THREE.Group();
    vp.world.add(this.planeRoot);
    this.showSketches = true;
  }

  // body id -> {key, node}
  sync(doc) {
    this.doc = doc;
    if (this.loads !== loads) { // jumpstart-3d: rf3-seed. another design loaded: nothing of the last one's views or errors carries over
      this.loads = loads;
      for (const id of [...this.views.keys()]) this.dropView(id);
      this.errors.clear();
    }
    // imported models' files go to the geometry worker before anything that uses them
    // (sculpt data is only for Chisel; the kernel builds the sculpt's preview mesh)
    // jumpstart-3d: keep worker and view caches in step with a same-id asset replacement.
    const replaced = new Set(), pending = new Map();
    for (const [id, a] of Object.entries(doc.assets || {})) {
      if (a.kind === "sculpt") continue;
      if (a.kind === "font" && !fontAssetKey(id)) continue; // jumpstart-3d: only a font of your own; "font:sans" in a file would replace the app's letters in every design
      const held = this.kernel.assets.get(id);
      const payload = assetPayload(a);
      if (payload.pending) pending.set(id, payload.pending);
      if (held?.payload === payload) continue;
      const same = held?.payload?.content && payload.content
        ? held.payload.content === payload.content
        : held && equalBytes(held.bytes, payload.value);
      if (held && (held.kind !== a.kind || !same)) {
        this.kernel.dropAsset(id);
        replaced.add(id);
      }
      if (!this.kernel.hasAsset(id)) this.kernel.addAsset(id, a.kind, payload.value);
      const active = this.kernel.assets.get(id);
      active.bytes = payload.value;
      active.payload = payload;
    }
    // jumpstart-3d: assets of a closed design can be reloaded from its saved source.
    for (const [id, held] of this.kernel.assets) {
      if (held.payload && !Object.hasOwn(doc.assets || {}, id)) this.kernel.dropAsset(id);
    }
    if (pending.size) {
      const ready = this.assetHashes = Promise.all(pending.values());
      ready.then(() => { if (this.assetHashes === ready && this.doc === doc) this.sync(doc); });
    } else this.assetHashes = null;
    if (replaced.size) this.kernel.clearAssetCaches(replaced);
    const want = [];
    const keys = new Set();
    const tooMany = tooManyCopies(doc); // jumpstart-3d
    for (const b of doc.bodies) {
      let resolved, key;
      try {
        if (tooMany.has(b.id)) throw Object.assign(new Error(TOO_MANY), { tooMany: true }); // jumpstart-3d
        resolved = resolveNode(b.node, doc);
        key = bodyKey(resolved, doc) + (this.kernel.quality > 1 ? "@q" + this.kernel.quality : "");
      } catch (e) {
        this.errors.set(b.id, e.tooMany ? e.message : "Couldn't read this body's sketch"); // jumpstart-3d: tooMany
        delete b._key; // jumpstart-3d: rf5-key-stl. a body whose recipe can't be read has no key, so refresh never reads a cached mesh for it
        continue;
      }
      b._key = key;
      keys.add(key);
      const assets = replaced.size || pending.size ? [...nodeAssets(resolved), ...ownFontIds(resolved)] : []; // jumpstart-3d: fonts
      const view = this.views.get(b.id);
      if (view && assets.some((id) => replaced.has(id))) { disposePreview(view); view.previewBad = null; }
      // The hash callback resyncs the scene. Wait for the final cache key before building.
      if (!this.kernel.has(key) && !assets.some((id) => pending.has(id))) want.push({ id: b.id, key, node: resolved });
    }
    this.kernel.prune(keys);
    this.kernel.request(want);
    this.refresh();
    this.syncSketches(doc);
    this.syncPlanes(doc);
  }

  refresh() {
    const doc = this.doc;
    if (!doc) return;
    const seen = new Set();
    for (const b of doc.bodies) {
      seen.add(b.id);
      let v = this.views.get(b.id);
      if (!v) { v = new BodyView(this); this.views.set(b.id, v); this.root.add(v.group); }
      const res = b._key && this.kernel.get(b._key);
      if (res) {
        if (res.ok) {
          this.errors.delete(b.id);
          // something the engine wants said once (a fillet that only partly fit, say)
          if (res.notes && res.notes.length) {
            this.noted = this.noted || new Set();
            if (!this.noted.has(b._key)) { this.noted.add(b._key); this.onNotes && this.onNotes(b, res.notes); }
          }
          const tsig = !res.mesh.indexed && textureSig(b); // jumpstart-3d: keep the full-detail view indexed
          // a tool previewing a new shape (Extrude dragged, Fillet…) shows a textured body without
          // its texture until OK: texturing a big body takes a second or two each time, and the
          // preview would lag behind (the Texture tool itself previews the texture as usual)
          const plain = tsig && this.isPreview && this.isPreview() && !hasTextured(b._key, res.mesh, b.textures) && v.key && (v.key !== b._key || v.tsig === "plain:" + tsig); // jumpstart-3d: hasTextured; and it stays plain when another body's result refreshes the scene
          const sig = plain ? "plain:" + tsig : tsig;
          // jumpstart-3d: v.src: the result's own mesh. The same key can get another mesh (a file's built shape is forgotten when
          // another design loads, and the engine builds that recipe for real), so the key alone would keep the first one on screen
          if (v.key !== b._key || v.tsig !== sig || v.src !== res.mesh) {
            v.setData(tsig && !plain ? texturedMesh(b._key, res.mesh, b.textures) : res.mesh, b, this.styleFor(b));
            v.key = b._key; v.tsig = sig; v.src = res.mesh; v.shownNode = JSON.parse(JSON.stringify(b.node)); // jumpstart-3d: v.src
          }
        } else this.errors.set(b.id, res.error);
        v.standIn = false;
      } else {
        // a very slow body still building: show it as it was a step or two earlier (see-through)
        const pre = this.kernel.standIn && this.kernel.standIn(b._key);
        if (pre && v.key !== "pre:" + b._key) {
          v.setData(pre.mesh, b, this.styleFor(b));
          v.key = "pre:" + b._key; v.tsig = null; v.src = null; v.shownNode = null; // jumpstart-3d: v.src
        }
        v.standIn = !!pre;
      }
      v.body = b;
      v.pending = !res;
      syncMeshPreview(this, v, b); // jumpstart-3d: import preview. a see-through copy of the file's triangles until the solid is built
      v.group.matrix.fromArray(b.m);
      // joint simulations move bodies without changing the design
      const pose = this.state.pose.get(b.id);
      if (pose) v.group.matrix.premultiply(pose);
      translateMeshMatrix(v.group.matrix, v.data?.origin);
      v.group.matrixWorldNeedsUpdate = true;
      v.group.visible = !b.hidden && !this.state.simHide.has(b.id) && (!this.state.iso || this.state.iso.has(b.id));
      if (v.mesh) {
        // while a resized primitive rebuilds, stretch the old mesh so the drag feels immediate
        let k = [1, 1, 1], off = [0, 0, 0];
        const s0 = v.shownNode;
        const mk = v.key !== b._key && s0 ? meshStretch(s0, b.node) : null; // jumpstart-3d: import preview
        if (v.key !== b._key && b.node.t === "prim" && s0 && s0.t === "prim" && s0.kind === b.node.kind && !(b.node.mods || []).length) {
          const p0 = s0.p, p = b.node.p;
          k = [p.w / p0.w || 1, p.d / p0.d || 1, b.node.kind === "torus" ? 1 : p.h / p0.h || 1];
        } else if (mk) {
          k = [mk, mk, mk]; // jumpstart-3d: import preview. a units change on an imported mesh
        } else if (v.key !== b._key && s0) {
          // a Scale feature being dragged: stretch what is shown until the kernel catches up
          const a = scaleOf(s0), c = scaleOf(b.node);
          if (a.pre === c.pre) { k = c.k.map((x, i) => x / a.k[i]); off = c.o.map((x, i) => x - k[i] * a.o[i]); }
        }
        v.mesh.scale.set(...k);
        v.edges.scale.set(...k);
        const origin = v.data.origin;
        const relativeOff = origin ? off.map((x, i) => x + (k[i] - 1) * origin[i]) : off;
        v.mesh.position.set(...relativeOff);
        v.edges.position.set(...relativeOff);
      }
      v.applyStyle(b, v.standIn ? { ...this.styleFor(b), standIn: true } : this.styleFor(b));
      v.setFaceStates(this.state.faces.get(b.id) || new Map());
      // projection media (pictures / videos on the object)
      if (this.onView) this.onView(v, b, doc);
    }
    for (const id of [...this.views.keys()]) if (!seen.has(id)) this.dropView(id); // jumpstart-3d: rf3-seed. dropView
    this.drawEdgeHighlights();
    this.vp.request();
    this.onRefresh && this.onRefresh();
  }

  dropView(id) { const v = this.views.get(id); this.root.remove(v.group); v.dispose(); this.views.delete(id); } // jumpstart-3d: rf3-seed

  styleFor(b) {
    const s = this.state;
    return {
      // bodies a window is about to catch, and an extrude's new body while it's previewed
      // (a body whose face was clicked shows just that face picked, like Fusion 360)
      selected: (s.selected.has(b.id) && !(s.faces.get(b.id) && [...s.faces.get(b.id).values()].includes(2))) || s.pre.has(b.id) || !!b.cmdPreview,
      tool: s.tools.has(b.id),
      hovered: s.hovered === b.id,
      ghost: s.ghost.has(b.id),
      edgesStrong: s.mode === "advanced",
      mono: false,
      collide: !!(s.collide && s.collide.has(b.id)),
      appearance: s.mode === "advanced" && s.appearance !== false && b.appearance && !b.hole ? b.appearance : null,
      multi: b.node && b.node.t === "group" && b.node.multi && !b.hole ? b.node.children.map((c) => (c.hole ? null : c.color || b.color)) : null,
    };
  }

  // jumpstart-3d: holdBusy is raised while a Combine or Group is still staging its result (see combinesplit.js)
  busy() { return this.holdBusy > 0 || (this.doc ? this.doc.bodies.some((b) => this.views.get(b.id)?.pending) : false); }

  // ---------------------------------------------------------- selection visuals
  setSelected(ids) { this.state.selected = new Set(ids); this.refresh(); }
  // bodies a selection window is about to catch
  setPreselected(ids) { const n = new Set(ids); if (n.size === this.state.pre.size && [...n].every((x) => this.state.pre.has(x))) return; this.state.pre = n; this.refresh(); }
  // tool bodies of an open Combine (shown in their own color)
  setToolBodies(ids) { this.state.tools = new Set(ids); this.refresh(); }
  setHovered(id) { if (this.state.hovered !== id) { this.state.hovered = id; this.refresh(); } }
  setFaces(map) { this.state.faces = map; this.refresh(); }
  setEdges(list, hover) { this.state.edges = list; this.state.hoverEdge = hover; this.drawEdgeHighlights(); this.vp.request(); }
  drawEdgeHighlights() {
    for (const c of [...this.edgeHi.children]) { this.edgeHi.remove(c); c.geometry.dispose(); }
    const add = (e, color) => {
      const v = this.views.get(e.body);
      if (!v || !v.data) return;
      const [s, c] = v.data.edgeGroups[e.edge] || [0, 0];
      if (!c) return;
      const pts = [];
      for (let i = s; i < s + c; i++) pts.push(new THREE.Vector3(v.data.lines[i * 3], v.data.lines[i * 3 + 1], v.data.lines[i * 3 + 2]).applyMatrix4(v.group.matrix));
      const g = new THREE.BufferGeometry().setFromPoints(pts);
      const line = new THREE.Line(g, new THREE.LineBasicMaterial({ color, depthTest: false, transparent: true }));
      line.renderOrder = 10;
      this.edgeHi.add(line);
    };
    for (const e of this.state.edges) add(e, ACCENT);
    if (this.state.hoverEdge) add(this.state.hoverEdge, HOVER);
  }

  // ---------------------------------------------------------- picking
  meshes(filter) {
    const out = [];
    for (const [id, v] of this.views) if (v.mesh && v.group.visible && (!filter || filter(v.body))) out.push(v.mesh);
    return out;
  }
  pickFace(e, filter) {
    const hits = this.vp.pick(e, this.meshes(filter));
    if (!hits.length) return null;
    // a slow body still building shows an earlier step see-through: its faces aren't the real
    // ones yet, and a click must not go through it to a body behind
    const h = this.preferHit(hits, (x) => x.object.userData.bodyView.body.id, (x) => this.faceOfHit(x.object.userData.bodyView.data, x.faceIndex));
    const v = h.object.userData.bodyView;
    const face = this.faceOfHit(v.data, h.faceIndex);
    const nWorld = h.face.normal.clone().transformDirection(v.group.matrix);
    return { body: v.body.id, face, point: h.point.clone(), normal: nWorld, info: v.data.faceInfo[face], view: v, distance: h.distance };
  }
  faceOfHit(data, faceIndex) {
    if (data.indexed) return indexedFace(data, faceIndex); // jumpstart-3d: derive the picked triangle on demand
    const idx = faceIndex * 3, groups = data.faceGroups;
    let lo = 0, hi = groups.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      const [s, c] = groups[mid];
      if (idx < s) hi = mid - 1; else if (idx >= s + c) lo = mid + 1; else return mid;
    }
    return -1;
  }
  // Two bodies with a face in the same place (flush bottoms, say) fight for the click: the nearest
  // triangle wins by rounding. Among hits that tie, take a selected body, then the one asked for
  // (prefer), then the larger face, so the same click always picks the same face.
  preferHit(hits, bodyOf, faceOf, dataOf) {
    const h0 = hits[0];
    const eps = Math.max(1e-3, h0.distance * 2e-5);
    const ties = hits.filter((h) => h.distance - h0.distance <= eps && bodyOf(h) !== bodyOf(h0));
    if (!ties.length) return h0;
    const all = [h0, ...ties.filter((h, i) => ties.findIndex((q) => bodyOf(q) === bodyOf(h)) === i)];
    const pref = this.preferBodies;
    const score = (h) => {
      const id = bodyOf(h);
      if (pref && pref.has(id)) return 3e12;
      if (this.state.selected.has(id)) return 2e12;
      const d = dataOf ? dataOf(h) : h.object.userData.bodyView.data;
      return faceArea(d, faceOf(h)) * (h.object.matrixWorld ? Math.abs(h.object.matrixWorld.determinant()) ** (2 / 3) : 1);
    };
    let best = h0, bs = -1;
    for (const h of all) { const sc = score(h); if (sc > bs) { bs = sc; best = h; } }
    if (this.onOverlapPick) this.onOverlapPick(all.map(bodyOf));
    return best;
  }
  pickEdge(e, filter, px = 7) {
    const [mx, my] = this.vp.local(e);
    const faceHit = this.pickFace(e, filter);
    let best = null, bd = px;
    const cam = this.vp.camera;
    const tmp = new THREE.Vector3();
    for (const [id, v] of this.views) {
      if (!v.data || !v.group.visible || (filter && !filter(v.body))) continue;
      const L = v.data.lines;
      const m = v.group.matrix;
      // screen position and depth along the view (for perspective-correct depth between points)
      const proj = new Float32Array((L.length / 3) * 3), W = new Float32Array(L.length);
      const fwd = new THREE.Vector3(); cam.getWorldDirection(fwd);
      for (let i = 0; i < L.length / 3; i++) {
        tmp.set(L[i * 3], L[i * 3 + 1], L[i * 3 + 2]).applyMatrix4(m);
        W[i * 3] = tmp.x; W[i * 3 + 1] = tmp.y; W[i * 3 + 2] = tmp.z;
        const vz = Math.max(1e-6, tmp.clone().sub(cam.position).dot(fwd));
        tmp.project(cam);
        proj[i * 3] = ((tmp.x + 1) / 2) * this.vp.w;
        proj[i * 3 + 1] = ((1 - tmp.y) / 2) * this.vp.h;
        proj[i * 3 + 2] = cam.isOrthographicCamera ? 1 : vz;
      }
      v.data.edgeGroups.forEach(([s, c], ei) => {
        for (let i = s; i < s + c - 1; i++) {
          const ax = proj[i * 3], ay = proj[i * 3 + 1], bx = proj[i * 3 + 3], by = proj[i * 3 + 4];
          const dx = bx - ax, dy = by - ay;
          const t = Math.max(0, Math.min(1, ((mx - ax) * dx + (my - ay) * dy) / (dx * dx + dy * dy || 1)));
          const d = Math.hypot(ax + dx * t - mx, ay + dy * t - my);
          if (d < bd) {
            // the point of the edge under the pointer, and how far it is: (a straight line between
            // the ends' distances made the middle of a long edge look farther than it is, hidden
            // behind its own face, so it couldn't be picked and the face was picked instead)
            const za = proj[i * 3 + 2], zb = proj[i * 3 + 5], tw = (t / zb) / ((1 - t) / za + t / zb || 1);
            const P = new THREE.Vector3(W[i * 3] + (W[i * 3 + 3] - W[i * 3]) * tw, W[i * 3 + 1] + (W[i * 3 + 4] - W[i * 3 + 1]) * tw, W[i * 3 + 2] + (W[i * 3 + 5] - W[i * 3 + 2]) * tw);
            const depth = P.distanceTo(cam.position);
            // hidden edges behind the picked face don't count
            if (faceHit && depth > faceHit.distance + Math.max(0.5, faceHit.distance * 0.004)) continue;
            // nor edges of walls faded by X-Ray
            if (this.xrayFaded) { const wa = new THREE.Vector3(L[i * 3], L[i * 3 + 1], L[i * 3 + 2]), wb = new THREE.Vector3(L[i * 3 + 3], L[i * 3 + 4], L[i * 3 + 5]); if (this.xrayFaded(wa.lerp(wb, t).applyMatrix4(m))) continue; }
            bd = d;
            best = { body: v.body.id, edge: ei, info: v.data.edgeInfo[ei] };
          }
        }
      });
    }
    return best;
  }
  bodyWorldBox(id) {
    const v = this.views.get(id);
    if (!v || !v.data) return null;
    const b = v.data.bbox;
    const box = new THREE.Box3(new THREE.Vector3(...b.min), new THREE.Vector3(...b.max));
    return box.applyMatrix4(v.group.matrix);
  }
  // exact world bbox from the mesh vertices (rotations make the local box loose)
  bodyTightBox(id) {
    const v = this.views.get(id);
    if (!v || !v.mesh) return null;
    return this.boxWithMatrix(id, v.group.matrix);
  }
  boxWithMatrix(id, matrix) {
    const v = this.views.get(id);
    if (!v || !v.data) return null;
    if (v.data.origin && matrix !== v.group.matrix) matrix = translateMeshMatrix(matrix.clone(), v.data.origin);
    // cached per mesh + matrix: textured meshes can have a million vertices
    const mk = matrix.elements.join(",");
    if (v._box && v._box.data === v.data && v._box.mk === mk) return v._box.box.clone();
    const box = new THREE.Box3();
    const p = v.data.vertices, t = new THREE.Vector3();
    for (let i = 0; i < p.length; i += 3) box.expandByPoint(t.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(matrix));
    v._box = { data: v.data, mk, box: box.clone() };
    return box;
  }
  allBox(filter) {
    const box = new THREE.Box3();
    for (const [id, v] of this.views) if (v.group.visible && v.data && (!filter || filter(v.body))) box.union(this.bodyTightBox(id));
    return box;
  }

  // ---------------------------------------------------------- construction planes
  syncPlanes(doc) {
    for (const c of [...this.planeRoot.children]) { this.planeRoot.remove(c); c.traverse((o) => { o.geometry && o.geometry.dispose(); o.material && o.material.dispose(); }); }
    for (const p of doc.planes || []) {
      if (p.hidden) continue;
      const s = p.size || 60;
      const g = new THREE.Group();
      g.matrixAutoUpdate = false;
      g.matrix.copy(planeMatrix(p.plane));
      g.matrixWorldNeedsUpdate = true;
      const hot = this.state.hotPlane === p.id;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(s, s), new THREE.MeshBasicMaterial({ color: hot ? 0xe8a317 : 0xf0a23a, transparent: true, opacity: hot ? 0.5 : this.state.planesBold ? 0.3 : 0.16, side: THREE.DoubleSide, depthWrite: false }));
      m.userData.cplane = p.id;
      m.renderOrder = 6;
      const h = s / 2;
      const edge = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([[-h, -h], [h, -h], [h, h], [-h, h]].map(([x, y]) => new THREE.Vector3(x, y, 0))), new THREE.LineBasicMaterial({ color: hot ? 0xe8a317 : 0xc9790c }));
      g.add(m, edge);
      this.planeRoot.add(g);
    }
    this.vp.request();
  }
  planeMeshes() {
    const out = [];
    for (const g of this.planeRoot.children) for (const c of g.children) if (c.userData.cplane) out.push(c);
    return out;
  }

  // ---------------------------------------------------------- sketches
  syncSketches(doc) {
    for (const c of [...this.sketchRoot.children]) { this.sketchRoot.remove(c); c.traverse((o) => o.geometry && o.geometry.dispose()); }
    this.sketchViews.clear();
    for (const sk of doc.sketches) {
      const forced = this.state.forceSketch === sk.id || !!(this.state.forceSketches && this.state.forceSketches.has(sk.id));
      if (!forced && (!this.showSketches || sk.hidden)) continue;
      if (this.state.hideSketch === sk.id) continue;
      // while a sketch is being edited, other sketches lying on the same plane are not drawn
      // (they'd sit on top of the new lines and catch clicks)
      if (!forced && this.state.hideSketch && coplanarSketch(doc, this.state.hideSketch, sk)) continue;
      const g = new THREE.Group();
      g.matrixAutoUpdate = false;
      g.matrix.copy(planeMatrix(sk.plane));
      g.matrixWorldNeedsUpdate = true;
      g.userData.sketch = sk.id;
      const curves = resolveSketch(sk);
      const pos = [], cpos = [];
      for (const c of curves) {
        if (c.t === "point") continue;
        const pts = sampleCurve(c);
        const arr = c.cons ? cpos : pos;
        for (let i = 0; i < pts.length - 1; i++) arr.push(pts[i][0], pts[i][1], 0, pts[i + 1][0], pts[i + 1][1], 0);
      }
      for (const { pts } of textOutlines(sk)) for (let i = 0; i < pts.length - 1; i++) pos.push(pts[i][0], pts[i][1], 0, pts[i + 1][0], pts[i + 1][1], 0);
      const lines = thickLines(pos, sketchColor(), sketchScaled(1.4), true);
      lines.renderOrder = 4;
      g.add(lines);
      if (cpos.length) {
        const cg = new THREE.BufferGeometry();
        cg.setAttribute("position", new THREE.Float32BufferAttribute(cpos, 3));
        const cl = new THREE.LineSegments(cg, new THREE.LineDashedMaterial({ color: 0xc07a12, dashSize: 2, gapSize: 1.5 }));
        cl.computeLineDistances();
        g.add(cl);
      }
      // jumpstart-3d: name rejected reference pictures by sketch id.
      if (sk.image?.src) g.add(sketchImageMesh(sk.image, () => this.vp.request(), sk.id));
      // profile fills (pickable for extrude)
      const regs = regionsFor(sk);
      regs.forEach((r, i) => {
        const m = new THREE.Mesh(regionGeometry(r), new THREE.MeshBasicMaterial({ color: theme.c.sketchFill, transparent: true, opacity: theme.name === "light" ? 0.18 : 0.38, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
        m.userData.region = { sketch: sk.id, index: i, region: r };
        m.renderOrder = 5;
        g.add(m);
      });
      this.sketchRoot.add(g);
      this.sketchViews.set(sk.id, { group: g, regions: regs });
    }
    this.vp.request();
  }
  regionMeshes() {
    const out = [];
    for (const { group } of this.sketchViews.values()) group.children.forEach((c) => c.userData.region && out.push(c));
    return out;
  }
  highlightRegions(selected, hover) {
    for (const m of this.regionMeshes()) {
      const r = m.userData.region;
      const k = r.sketch + ":" + r.index;
      const sel = selected.has(k), hov = hover instanceof Set ? hover.has(k) : hover === k;
      m.material.color.set(sel ? "#1f6fff" : hov ? "#e8a317" : theme.c.sketchFill);
      m.material.opacity = sel ? 0.62 : hov ? 0.45 : theme.name === "light" ? 0.18 : 0.38;
    }
    this.vp.request();
  }
}

function coplanarSketch(doc, activeId, sk) {
  const a = (doc.sketches || []).find((x) => x.id === activeId);
  if (!a || !a.plane || !sk.plane) return false;
  const n1 = a.plane.n, n2 = sk.plane.n;
  const l1 = Math.hypot(...n1), l2 = Math.hypot(...n2);
  const dot = (n1[0] * n2[0] + n1[1] * n2[1] + n1[2] * n2[2]) / (l1 * l2);
  if (Math.abs(dot) < 0.9999) return false;
  const d = ((sk.plane.o[0] - a.plane.o[0]) * n1[0] + (sk.plane.o[1] - a.plane.o[1]) * n1[1] + (sk.plane.o[2] - a.plane.o[2]) * n1[2]) / l1;
  return Math.abs(d) < 1e-3;
}
