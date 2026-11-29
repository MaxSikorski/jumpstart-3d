// Feature labels: small floating tags on every body, face, edge and hole in the view (A · Box 1,
// A-F3, A-E2, A-H1 ⌀5), so anyone can say exactly which one they mean: a teacher pointing out
// where to edit, a student asking, or the Chat Builder ("round A-E2 2 mm"). Hover a tag to light
// up its feature; click it to flash the feature (and, with the chat open, type its name there).
// Tags hidden behind other faces, or facing away, are left out; crowded tags give way to the
// most useful ones (bodies, holes, the bigger faces, then edges). Theme menu → Feature labels.
import * as THREE from "three";
import { store } from "./store.js";

const PREF = "jumpstart3d.labels", KINDS_PREF = "jumpstart3d.labels.kinds";
// how many tags, by the Labels slider: fewest (the default, as if the computer were a slow
// one) to most. Each level also sets how big a feature must look on screen to get a tag, so the
// big ones come first and smaller ones join in as you zoom toward them.
const LEVELS = [
  { max: 14, px: 90 }, { max: 26, px: 64 }, { max: 45, px: 44 }, { max: 80, px: 28 }, { max: 140, px: 16 },
];
// the most the performance setting allows (Normal: level 3, High: 4, Ultra: 5)
const PERF_CAP = { normal: 3, high: 4, ultra: 5 };
const LEVEL_PREF = "jumpstart3d.labels.level";
export const letterOf = (i) => { let s = "", n = i; do { s = String.fromCharCode(65 + (n % 26)) + s; n = Math.floor(n / 26) - 1; } while (n >= 0); return s; };

// what a body's mesh holds, numbered the same way every time (cached per mesh)
const cache = new WeakMap();
export function featuresOfData(d) {
  let f = cache.get(d);
  if (f) return f;
  const V = d.vertices, T = d.triangles, info = d.faceInfo || [];
  const faces = d.faceGroups.map(([s0, c], fi) => {
    // the triangle nearest the face's middle: a spot that is on the face (an L-shaped face's
    // middle can be off it)
    let A = 0; const m = [0, 0, 0]; const tris = [];
    for (let k = s0; k < s0 + c; k += 3) {
      const i = T[k] * 3, j = T[k + 1] * 3, l = T[k + 2] * 3;
      const ux = V[j] - V[i], uy = V[j + 1] - V[i + 1], uz = V[j + 2] - V[i + 2], wx = V[l] - V[i], wy = V[l + 1] - V[i + 1], wz = V[l + 2] - V[i + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, a = Math.hypot(nx, ny, nz) / 2;
      const cx = (V[i] + V[j] + V[l]) / 3, cy = (V[i + 1] + V[j + 1] + V[l + 1]) / 3, cz = (V[i + 2] + V[j + 2] + V[l + 2]) / 3;
      tris.push([cx, cy, cz, nx, ny, nz, a]);
      A += a; m[0] += cx * a; m[1] += cy * a; m[2] += cz * a;
    }
    if (A > 0) { m[0] /= A; m[1] /= A; m[2] /= A; }
    let best = tris[0], bd = Infinity;
    for (const t of tris) { const dd = (t[0] - m[0]) ** 2 + (t[1] - m[1]) ** 2 + (t[2] - m[2]) ** 2 - (t[6] > 0 ? 0 : -1e9); if (dd < bd) { bd = dd; best = t; } }
    const L = best ? Math.hypot(best[3], best[4], best[5]) || 1 : 1;
    return { fi, area: A, p: best ? [best[0], best[1], best[2]] : m, n: best ? [best[3] / L, best[4] / L, best[5] / L] : [0, 0, 1], info: info[fi] || {} };
  });
  // holes: inside round faces (the material is outside them); halves of one hole join up
  const holes = [], inHole = new Set();
  for (const fc of faces) {
    const q = fc.info;
    if (q.t !== "CYLINDRE" || q.ext !== false || !q.ax || !q.o || !(q.r > 0)) continue;
    const ax = q.ax, same = holes.find((h) => Math.abs(h.r - q.r) < 1e-4 && Math.abs(Math.abs(ax[0] * h.ax[0] + ax[1] * h.ax[1] + ax[2] * h.ax[2]) - 1) < 1e-5 && lineDist(q.o, h.o, h.ax) < 1e-3);
    if (same) same.faces.push(fc.fi); else holes.push({ faces: [fc.fi], r: q.r, ax, o: q.o, p: fc.p, n: fc.n });
    inHole.add(fc.fi);
  }
  // the middle of each opening (the ends of the hole along its axis): where its tag goes
  holes.forEach((h, i) => {
    h.num = i + 1;
    let t0 = Infinity, t1 = -Infinity;
    for (const fi of h.faces) {
      const [s0, c] = d.faceGroups[fi];
      for (let k = s0; k < s0 + c; k++) { const v = T[k] * 3, t = (V[v] - h.o[0]) * h.ax[0] + (V[v + 1] - h.o[1]) * h.ax[1] + (V[v + 2] - h.o[2]) * h.ax[2]; if (t < t0) t0 = t; if (t > t1) t1 = t; }
    }
    h.ends = isFinite(t0) ? [t0, t1].map((t) => [h.o[0] + h.ax[0] * t, h.o[1] + h.ax[1] * t, h.o[2] + h.ax[2] * t]) : [h.p];
  });
  const edges = [];
  const L = d.lines, ei0 = d.edgeInfo || [];
  // a hole's rim edges are named by the hole's own tag
  const rim = new Set();
  if (d.faceEdges) for (const h of holes) for (const fi of h.faces) for (const ei of d.faceEdges[fi] || []) rim.add(ei);
  d.edgeGroups.forEach(([s, c], ei) => {
    if (!c) return; // seams and smooth joins aren't drawn, so they get no tag
    const inf = ei0[ei] || {};
    let p = inf.m;
    if (!p) { const k = s + Math.floor((c - 1) / 2); p = [L[k * 3], L[k * 3 + 1], L[k * 3 + 2]]; }
    let len = 0; for (let k = s; k < s + c - 1; k++) len += Math.hypot(L[k * 3 + 3] - L[k * 3], L[k * 3 + 4] - L[k * 3 + 1], L[k * 3 + 5] - L[k * 3 + 2]);
    edges.push({ ei, num: edges.length + 1, p, len, info: inf, rim: rim.has(ei) });
  });
  // Numbers come from where each feature is in the body (its own coordinates, so moving the body
  // changes nothing), never from the order the kernel happens to list them: top to bottom, then
  // front to back, then left to right, then biggest first. The same shape gets the same names on
  // every computer, at every performance setting, however it was built.
  const TOL = 0.005;
  const order = (a, b) => { for (let i = 0; i < a.length; i++) { const x = a[i], y = b[i]; if (typeof x === "string") { if (x !== y) return x < y ? -1 : 1; continue; } if (Math.abs(x - y) > TOL * Math.max(1, Math.abs(x), Math.abs(y)) * (i < 3 ? 1 : 0.2)) return x - y; } return 0; };
  const fkey = (fc) => { const c = fc.info.c || fc.p, n = fc.info.n || [0, 0, 0]; return [-c[2], c[1], c[0], -fc.area, fc.info.t || "", -n[2], n[1], n[0]]; };
  const faceByFi = faces;
  const sortedFaces = faces.slice().sort((a, b) => order(fkey(a), fkey(b)) || a.fi - b.fi);
  sortedFaces.forEach((fc, i) => (fc.num = i + 1));
  const ekey = (e) => { const m = e.info.m || e.p; return [-m[2], m[1], m[0], -e.len, e.info.t || ""]; };
  edges.sort((a, b) => order(ekey(a), ekey(b)) || a.ei - b.ei);
  edges.forEach((e, i) => (e.num = i + 1));
  const hkey = (h) => { const c = h.ends.length > 1 ? h.ends[0].map((v, i) => (v + h.ends[1][i]) / 2) : h.ends[0]; return [-c[2], c[1], c[0], -h.r]; };
  holes.sort((a, b) => order(hkey(a), hkey(b)) || a.faces[0] - b.faces[0]);
  holes.forEach((h, i) => (h.num = i + 1));
  f = { faces: sortedFaces, faceByFi, holes, edges, inHole };
  cache.set(d, f);
  return f;
}
function lineDist(p, o, ax) {
  const v = [p[0] - o[0], p[1] - o[1], p[2] - o[2]], t = v[0] * ax[0] + v[1] * ax[1] + v[2] * ax[2];
  return Math.hypot(v[0] - t * ax[0], v[1] - t * ax[1], v[2] - t * ax[2]);
}

export function initFeatureLabels(app, vp, scene) {
  let on = false;
  try { on = localStorage.getItem(PREF) === "1"; } catch (e) {}
  const kinds = { bodies: true, faces: true, edges: true, holes: true };
  try { Object.assign(kinds, JSON.parse(localStorage.getItem(KINDS_PREF) || "{}")); } catch (e) {}
  let level = 1;
  try { const v = parseInt(localStorage.getItem(LEVEL_PREF), 10); if (v >= 1 && v <= 5) level = v; } catch (e) {}
  const cap = () => PERF_CAP[app.perfLevel] || 3;
  const lv = () => LEVELS[Math.min(level, cap()) - 1];

  const layer = document.createElement("div");
  layer.className = "fl-layer";
  vp.labels.append(layer);
  const bar = document.createElement("div");
  bar.className = "fl-bar"; bar.hidden = true;
  bar.innerHTML = `<b>Labels</b>` + [["bodies", "Bodies"], ["faces", "Faces"], ["edges", "Edges"], ["holes", "Holes"]].map(([k, n]) => `<label class="fl-k fl-${k}"><input type="checkbox" data-k="${k}"${kinds[k] ? " checked" : ""}> ${n}</label>`).join("") + `<label class="fl-more" title="Fewer tags is lighter work for the computer; more names smaller features too. Zooming in always names more."><span>Fewer</span><input type="range" id="fl-level" min="1" max="5" step="1" value="${level}" aria-label="How many labels"><span>More</span></label><button type="button" class="fl-x" title="Turn feature labels off" aria-label="Turn feature labels off">✕</button>`;
  vp.labels.parentElement.append(bar);
  bar.addEventListener("change", (e) => { const k = e.target.dataset.k; if (!k) return; kinds[k] = e.target.checked; try { localStorage.setItem(KINDS_PREF, JSON.stringify(kinds)); } catch (er) {} recompute(); });
  bar.querySelector(".fl-x").onclick = () => setOn(false);
  const slider = bar.querySelector("#fl-level");
  const syncSlider = () => { slider.max = String(cap()); slider.value = String(Math.min(level, cap())); slider.title = `${lv().max} labels at most`; };
  slider.addEventListener("input", () => { level = +slider.value; try { localStorage.setItem(LEVEL_PREF, String(level)); } catch (e) {} syncSlider(); recompute(); });
  bar.addEventListener("pointerdown", (e) => e.stopPropagation());

  // the feature being pointed at, drawn on top of everything
  const hi = new THREE.Group(); hi.renderOrder = 20;
  vp.overlay.add(hi);
  let flashTimer = 0;
  function clearHi() { for (const c of [...hi.children]) { hi.remove(c); c.geometry.dispose(); c.material.dispose(); } vp.request(); }
  function showHi(ref) {
    clearHi();
    if (!ref) return;
    const src = sourceOf(ref.body); if (!src) return;
    const { data: d, m } = src;
    const faceList = ref.kind === "face" ? [ref.fi] : ref.kind === "hole" ? ref.faces : [];
    for (const fi of faceList) {
      const [s0, c] = d.faceGroups[fi] || [0, 0];
      const pos = new Float32Array(c * 3);
      for (let k = 0; k < c; k++) { const v = d.triangles[s0 + k] * 3; pos[k * 3] = d.vertices[v]; pos[k * 3 + 1] = d.vertices[v + 1]; pos[k * 3 + 2] = d.vertices[v + 2]; }
      const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: ref.kind === "hole" ? 0x19b37a : 0xffc21a, transparent: true, opacity: 0.55, depthTest: false, depthWrite: false, side: THREE.DoubleSide }));
      mesh.matrixAutoUpdate = false; mesh.matrix.copy(m); mesh.renderOrder = 20;
      hi.add(mesh);
    }
    if (ref.kind === "edge") {
      const [s, c] = d.edgeGroups[ref.ei] || [0, 0];
      const pts = []; for (let k = s; k < s + c; k++) pts.push(new THREE.Vector3(d.lines[k * 3], d.lines[k * 3 + 1], d.lines[k * 3 + 2]));
      if (pts.length > 1) {
        // a thick-looking line: the edge plus copies nudged a pixel or so either way
        const px = vp.pixelSize(new THREE.Vector3(...ref.p).applyMatrix4(m)) * 1.2;
        for (const o of [[0, 0, 0], [px, 0, 0], [-px, 0, 0], [0, px, 0], [0, -px, 0], [0, 0, px], [0, 0, -px]]) {
          const g = new THREE.BufferGeometry().setFromPoints(pts.map((p) => p.clone().add(new THREE.Vector3(...o).applyMatrix4(new THREE.Matrix4().extractRotation(m).invert()))));
          const ln = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xff6a00, depthTest: false, transparent: true }));
          ln.matrixAutoUpdate = false; ln.matrix.copy(m); ln.renderOrder = 21;
          hi.add(ln);
        }
      }
    }
    vp.request();
  }
  function flash(ref) { showHi(ref); clearTimeout(flashTimer); flashTimer = setTimeout(() => { if (!hoverRef) clearHi(); }, 2600); }

  // a body's mesh and where it sits: the base Advanced builds from (so the numbers match what the
  // tools change), or what is shown
  function sourceOf(id) {
    const b = app.featureBase && app.featureBase(id);
    if (b && b.data) return { data: b.data, m: b.m };
    const v = scene.views.get(id);
    if (v && v.data && v.group) return { data: v.data, m: v.group.matrix };
    return null;
  }
  function bodyIndex(id) { return store.doc.bodies.findIndex((b) => b.id === id); }

  // every label that could be shown (in world space), in order of how much it matters
  let all = [], shown = [];
  function collect() {
    const out = [];
    const doc = store.doc;
    doc.bodies.forEach((b, i) => {
      if (b.hidden) return;
      const v = scene.views.get(b.id);
      if (!v || !v.group || !v.group.visible) return;
      const src = sourceOf(b.id); if (!src || !src.data || !src.data.faceGroups) return;
      const L = letterOf(i), M = src.m, F = featuresOfData(src.data);
      const N3 = new THREE.Matrix3().getNormalMatrix(M);
      if (kinds.bodies) {
        const bb = new THREE.Box3(); const bx = src.data.bbox;
        if (bx) { bb.set(new THREE.Vector3(...bx.min), new THREE.Vector3(...bx.max)).applyMatrix4(M); }
        const top = bb.isEmpty() ? new THREE.Vector3().setFromMatrixPosition(M) : new THREE.Vector3((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, bb.max.z);
        out.push({ kind: "body", body: b.id, text: `${L} · ${b.name}`, w: top, pri: 4, always: true, size: Infinity });
      }
      if (b.hole) return;
      if (kinds.holes) for (const h of F.holes) out.push({ kind: "hole", body: b.id, faces: h.faces, text: `${L}-H${h.num} ⌀${fmt(h.r * 2)}`, ends: h.ends.map((e) => new THREE.Vector3(...e).applyMatrix4(M)), w: new THREE.Vector3(...h.ends[0]).applyMatrix4(M), p: h.p, pri: 3, size: h.r * 2 * 2.5 });
      if (kinds.faces) for (const fc of F.faces) if (!F.inHole.has(fc.fi) || !kinds.holes) out.push({ kind: "face", body: b.id, fi: fc.fi, text: `${L}-F${fc.num}`, w: new THREE.Vector3(...fc.p).applyMatrix4(M), n: new THREE.Vector3(...fc.n).applyMatrix3(N3).normalize(), p: fc.p, pri: 2 + Math.min(0.9, fc.area / 1e5), size: Math.sqrt(fc.area) });
      if (kinds.edges) for (const e of F.edges) if (!(e.rim && kinds.holes)) out.push({ kind: "edge", body: b.id, ei: e.ei, text: `${L}-E${e.num}`, w: new THREE.Vector3(...e.p).applyMatrix4(M), p: e.p, pri: 1 + Math.min(0.9, e.len / 1e3), size: e.len * 0.8 });
    });
    return out;
  }
  const fmt = (v) => (Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1));

  // which ones can be seen (facing this way, nothing in front), and room for each on screen
  function recompute() {
    if (!active()) { layer.innerHTML = ""; shown = []; bar.hidden = !on || !cadMode(); return; }
    bar.hidden = false;
    syncSlider();
    all = collect();
    const cam = vp.camera; cam.updateMatrixWorld();
    const camPos = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld), camDir = cam.getWorldDirection(new THREE.Vector3());
    const ortho = !!cam.isOrthographicCamera;
    const meshes = scene.meshes((b) => !b.hole);
    const rc = new THREE.Raycaster();
    // 1) cheap: on screen, facing this way, and big enough on screen for this level; biggest first
    const { max, px } = lv();
    const pre = [];
    for (const L of all) {
      const ndc = L.w.clone().project(cam);
      if (!L.ends && (ndc.z > 1 || ndc.z < -1 || Math.abs(ndc.x) > 1.02 || Math.abs(ndc.y) > 1.02)) continue;
      const toCam = ortho ? camDir.clone().negate() : camPos.clone().sub(L.w).normalize();
      if (L.n && L.n.dot(toCam) < 0.05) continue; // facing away
      L.px = L.size === Infinity ? Infinity : L.size / Math.max(1e-6, vp.pixelSize(L.w));
      if (L.px < px) continue;
      pre.push(L);
    }
    pre.sort((a, b) => (b.px === a.px ? b.pri - a.pri : b.px - a.px));
    // 2) the costly part, only until there are enough: is anything in front of it? (faces seen
    // through X-Ray don't count), and is there room on screen for it?
    const seen = (e) => {
      const from = ortho ? e.clone().addScaledVector(camDir, -1e5) : camPos;
      const dist = from.distanceTo(e);
      rc.set(from, e.clone().sub(from).normalize()); rc.far = dist;
      const hit = rc.intersectObjects(meshes, false)[0];
      return !hit || hit.distance > dist - Math.max(0.05, dist * 2e-3);
    };
    const taken = [], picked = [];
    let tries = 0;
    for (const L of pre) {
      if (picked.length >= max + (L.always ? 99 : 0) || tries > max * 4) break;
      if (L.ends) { const vis = L.ends.find((e) => { const q = e.clone().project(cam); return Math.abs(q.x) <= 1.02 && Math.abs(q.y) <= 1.02 && q.z <= 1 && q.z >= -1 && (tries++, seen(e)); }); if (!vis) continue; L.w = vis.clone(); }
      const s = vp.project(L.w), w = L.text.length * 6.2 + 10, h = 15;
      const box = [s[0] - w / 2, s[1] - h / 2, s[0] + w / 2, s[1] + h / 2];
      if (!L.always && taken.some((t) => box[0] < t[2] && t[0] < box[2] && box[1] < t[3] && t[1] < box[3])) continue;
      if (L.kind !== "body" && !L.ends) { tries++; if (!seen(L.w)) continue; }
      taken.push(box); picked.push(L);
    }
    shown = picked;
    layer.innerHTML = "";
    for (const L of shown) {
      const d = document.createElement("div");
      d.className = "fl-tag fl-" + L.kind;
      d.textContent = L.text;
      d.title = describe(L);
      d.onpointerenter = () => { hoverRef = L; showHi(L); };
      d.onpointerleave = () => { hoverRef = null; clearHi(); };
      d.onpointerdown = (e) => e.stopPropagation();
      d.onclick = (e) => { e.stopPropagation(); clicked(L); };
      L.el = d;
      layer.append(d);
    }
    place();
  }
  let hoverRef = null;
  function place() {
    for (const L of shown) {
      if (!L.el) continue;
      const s = vp.project(L.w);
      L.el.style.transform = `translate(${Math.round(s[0])}px, ${Math.round(s[1] - (L.kind === "body" ? 14 : 0))}px) translate(-50%, -50%)`;
    }
  }
  function describe(L) {
    const src = sourceOf(L.body); const d = src && src.data;
    const b = store.doc.bodies.find((x) => x.id === L.body);
    if (L.kind === "body") return `${b ? b.name : "Body"}: click to point it out`;
    if (L.kind === "hole") { const F = featuresOfData(d); const h = F.holes.find((x) => x.faces[0] === L.faces[0]); return `Hole ${fmt(h.r * 2)} mm across in ${b.name}`; }
    if (L.kind === "face") { const q = d.faceInfo[L.fi] || {}; const a = featuresOfData(d).faceByFi[L.fi].area; return `${q.t === "PLANE" ? "Flat face" : q.t === "CYLINDRE" ? `Round face (radius ${fmt(q.r)} mm)` : "Curved face"} of ${b.name}, ${fmt(a)} mm²`; }
    const e = featuresOfData(d).edges.find((x) => x.ei === L.ei);
    return `${e.info.t === "LINE" ? "Straight edge" : e.info.t === "CIRCLE" ? "Round edge" : "Edge"} of ${b.name}, ${fmt(e.len)} mm long`;
  }
  function clicked(L) {
    flash(L);
    const name = L.kind === "body" ? L.text.split(" · ")[1] : L.text.split(" ")[0];
    // with the Chat Builder open, the tag's name goes into what is being typed
    const inp = document.getElementById("cb-in"), panel = document.getElementById("cb-panel");
    if (inp && panel && !panel.hidden) { const v = inp.value; inp.value = (v && !/\s$/.test(v) ? v + " " : v) + name + " "; inp.focus(); }
    else if (app.toast) app.toast(`${name}: ${describe(L)}`);
  }

  const cadMode = () => (app.mode === "beginner" || app.mode === "advanced") && !(app.gameStudio && app.gameStudio.isOpen);
  const active = () => on && cadMode();
  // tags follow the view every frame; which ones show is worked out when the view settles
  let lastSig = "", settle = 0;
  vp.labelFns.add(() => {
    if (!active()) { if (layer.childElementCount || !bar.hidden !== (on && cadMode())) { layer.innerHTML = ""; shown = []; bar.hidden = !on || !cadMode(); } return; }
    place();
    const v = vp.view;
    const sig = [v.az, v.el, v.dist, v.target.x, v.target.y, v.target.z, vp.useOrtho, vp.w, vp.h].map((q) => (typeof q === "number" ? q.toFixed(3) : q)).join(",");
    if (sig !== lastSig) { lastSig = sig; clearTimeout(settle); settle = setTimeout(recompute, 140); }
  });
  const prevRefresh = scene.onRefresh;
  scene.onRefresh = () => { prevRefresh && prevRefresh(); if (active()) { clearTimeout(settle); settle = setTimeout(recompute, 60); } };
  store.on(() => { if (active()) { clearTimeout(settle); settle = setTimeout(recompute, 120); } });

  function setOn(v, keep = true) {
    on = !!v;
    if (keep) try { localStorage.setItem(PREF, on ? "1" : "0"); } catch (e) {} // jumpstart-3d: the boot call below only shows the saved state; writing it there left a key in the temporary (embedded) workspace, which must keep nothing
    const b = document.getElementById("tm-labels");
    if (b) { b.setAttribute("aria-checked", on); const sm = b.querySelector("small"); if (sm) sm.textContent = on ? "on" : "off"; }
    const cb = document.getElementById("cb-labels");
    if (cb) cb.classList.toggle("on", on), cb.setAttribute("aria-pressed", on);
    if (!on) { clearHi(); layer.innerHTML = ""; shown = []; }
    bar.hidden = !on || !cadMode();
    recompute(); vp.request();
    if (on && !cadMode() && app.toast) app.toast("Feature labels show in Beginner and Advanced.");
  }
  const tmb = document.getElementById("tm-labels");
  if (tmb) tmb.addEventListener("click", () => { setOn(!on); const m = document.getElementById("menu-theme"); if (m) m.hidden = true; });
  setTimeout(() => setOn(on, false), 0); // jumpstart-3d: show, do not save (see setOn)

  // ---------------------------------------------------------------- names → features (for the chat)
  // "A-F3", "af3", "b-h1"; "F3" / "face 3" / "edge 2" / "hole 1" mean the one body in view (or the
  // picked one, or `fallbackBody`)
  function find(ref, fallbackBody) {
    const m = String(ref).toLowerCase().match(/^\s*(?:([a-z]{1,2})\s*[-·]?\s*)?(f|e|h|face|edge|hole)\s*#?\s*(\d+)\s*$/);
    if (!m) return null;
    let id = null;
    if (m[1]) { const i = lettersToIndex(m[1]); const b = store.doc.bodies[i]; id = b && b.id; }
    else id = fallbackBody || (app.sel && app.sel.length === 1 ? app.sel[0] : null) || (() => { const vis = store.doc.bodies.filter((b) => !b.hidden && !b.hole); return vis.length === 1 ? vis[0].id : null; })();
    if (!id) return { error: "which" };
    const src = sourceOf(id); if (!src) return { error: "building", body: id };
    const F = featuresOfData(src.data), k = m[2][0], n = +m[3];
    const b = store.doc.bodies.find((x) => x.id === id), L = letterOf(bodyIndex(id));
    if (k === "f") { const fc = F.faces[n - 1]; return fc ? { kind: "face", body: id, fi: fc.fi, name: `${L}-F${n}`, info: fc.info, p: fc.p, n: fc.n, area: fc.area, src, bodyName: b.name } : { error: "none", name: `${L}-F${n}`, max: F.faces.length, kind: "face" }; }
    if (k === "e") { const e = F.edges[n - 1]; return e ? { kind: "edge", body: id, ei: e.ei, name: `${L}-E${n}`, info: e.info, p: e.p, len: e.len, src, bodyName: b.name } : { error: "none", name: `${L}-E${n}`, max: F.edges.length, kind: "edge" }; }
    const h = F.holes[n - 1];
    return h ? { kind: "hole", body: id, faces: h.faces, name: `${L}-H${n}`, r: h.r, ax: h.ax, o: h.o, p: h.p, n: h.n, info: F.faceByFi[h.faces[0]].info, src, bodyName: b.name } : { error: "none", name: `${L}-H${n}`, max: F.holes.length, kind: "hole" };
  }
  function lettersToIndex(s) { let n = 0; for (const ch of s.toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; }
  function summary(id) {
    const src = sourceOf(id); if (!src) return null;
    const F = featuresOfData(src.data), L = letterOf(bodyIndex(id));
    return { letter: L, faces: F.faces.length, edges: F.edges.length, holes: F.holes.map((h) => `${L}-H${h.num} ⌀${fmt(h.r * 2)}`) };
  }

  return { get level() { return level; }, setLevel(v) { level = Math.max(1, Math.min(5, Math.round(v))); try { localStorage.setItem(LEVEL_PREF, String(level)); } catch (e) {} syncSlider(); recompute(); }, get on() { return on; }, setOn, toggle: () => setOn(!on), find, summary, flash, letterOf: (id) => letterOf(bodyIndex(id)), refresh: recompute, get shown() { return shown.map((L) => L.text); } };
}
