// Game Studio: make 2D and 3D games by dragging things into a world and ticking what they do.
// Opens over any mode (Beginner, Advanced, Chisel, Architect) from the top bar's 🎮 button.
// Assets: the free library (made from code), pictures and model files, and anything made in
// JumpStart 3D: designs (Beginner / Advanced), houses (Architect) and sculpts from Chisel with
// their skeletons and animations (motion captures too). Games are saved with the design and
// as .js3dgame files, played here, and exported as a web game or a desktop / Steam package.
import * as THREE from "three";
import { ASSETS, CATS, assetSize, buildAsset3D, iconOf } from "./gameassets.js";
import { BEHAVIOURS, WIN_RULES, SKIES, GROUNDS, MUSIC, CAMERAS, RULE_WHEN, RULE_DO, RULE_IF, FX, FX_BURSTS, WEATHER, SOUNDS, blankGame, newId, buildVisual, entitySize, halfExtents, behaviours, normaliseMine, startGame, setSky, makeGround, findClip, poseRig } from "./gameruntime.js";
import { TEMPLATES, TUTORIALS } from "./gametemplates.js";
import { gameHTML, steamZip, gameFileName, loadPlayer } from "./gameexport.js"; // jumpstart-3d: loadPlayer (the player is an on-use helper file)
import { readMeshFile, simplify, toB64 } from "./meshimport.js";
import { helperFailText } from "./helperpages.js"; // jumpstart-3d: explain failed player downloads
import { store } from "./store.js";
import { cleanGame } from "./gameguard.js"; // jumpstart-3d: clean imported games

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const r2 = (v) => Math.round(v * 100) / 100;
const f32b64 = (a) => toB64(new Uint8Array(new Float32Array(a).buffer));
const u32b64 = (a) => toB64(new Uint8Array(new Uint32Array(a).buffer));
const u16b64 = (a) => toB64(new Uint8Array(new Uint16Array(a).buffer));

export function initGameStudio(app) {
  let game = null, open = false, sel = null, view = null, playing = null, dirty = false;
  const undoS = [], redoS = [];
  const ST = { played: false, playing: false, exported: "", selAsset: "", changed: false, won: false };
  // tutorial progress: finished tutorials, XP and trophies (kept on this device only)
  const PKEY = "jumpstart.gamestudio.progress";
  let prog = {}; try { prog = JSON.parse(localStorage.getItem(PKEY) || "{}") || {}; } catch (e) {}
  const saveProg = () => { try { localStorage.setItem(PKEY, JSON.stringify(prog)); } catch (e) {} };
  const XPL = { Beginner: 10, Intermediate: 20, Advanced: 30, Remix: 15 };
  const TROPHIES = [[1, "🥉", "First Steps"], [5, "🎮", "Apprentice Designer"], [12, "🥈", "Level Designer"], [25, "🥇", "Game Director"], [40, "💎", "Studio Pro"], [Infinity, "🏆", "Studio Legend (every tutorial)"]];
  const xpOf = () => TUTORIALS.filter((t) => prog[t.id]).reduce((a, t) => a + (XPL[t.level] || 10), 0);
  const nDone = () => TUTORIALS.filter((t) => prog[t.id]).length;
  const trophiesOf = (n) => TROPHIES.filter(([k]) => (k === Infinity ? n >= TUTORIALS.length : n >= k));
  let cat = "chars", search = "", tab = "insp", tut = null;

  // ---------------------------------------------------------------- the overlay
  const root = document.createElement("div");
  root.id = "gstudio"; root.className = "gstudio"; root.hidden = true;
  root.innerHTML = `
  <div class="gs-bar">
    <b class="gs-brand">🎮 Game Studio</b>
    <input id="gs-name" class="gs-name" aria-label="Game name">
    <span class="gs-mode" id="gs-mode"></span>
    <button id="gs-new" title="New game from a template">＋ New</button>
    <button id="gs-open" title="Open a .js3dgame file">📂 Open</button>
    <button id="gs-save" title="Save the game with your design (and download it as a .js3dgame file)">💾 Save</button>
    <button id="gs-undo" title="Undo (Ctrl+Z)">↶</button><button id="gs-redo" title="Redo (Ctrl+Shift+Z)">↷</button>
    <span class="gs-sp"></span>
    <button id="gs-play" class="gs-go" title="Play the game (P)">▶ Play</button>
    <span class="gs-sp"></span>
    <div class="gs-menu"><button id="gs-imp" aria-haspopup="true">⬆ Import ▾</button><div class="gs-pop" id="gs-imp-pop" hidden>
      <button data-imp="image">Picture (PNG, JPG…): a sprite</button><button data-imp="model">Model file (STL, OBJ, GLB, 3MF)</button><hr>
      <button data-imp="design">From Beginner / Advanced (the design)</button><button data-imp="arch">From Architect (the house)</button><button data-imp="chisel">From Chisel (sculpts, with skeletons and animations)</button></div></div>
    <div class="gs-menu"><button id="gs-exp" aria-haspopup="true">⇩ Export ▾</button><div class="gs-pop" id="gs-exp-pop" hidden>
      <button data-exp="html">Web game (one HTML file, plays in any browser)</button><button data-exp="steam">Desktop / Steam package (.zip)</button><button data-exp="file">Game project file (.js3dgame)</button></div></div>
    <button id="gs-tuts" title="Step-by-step tutorials">🎓 Tutorials</button>
    <div class="gs-menu"><button id="gs-theme" aria-haspopup="true" title="Theme and performance" aria-label="Theme and performance">◐ ▾</button><div class="gs-pop gs-themepop" id="gs-theme-pop" hidden></div></div>
    <button id="gs-close" title="Back to JumpStart 3D (the game stays with your design)">✕ Close</button>
  </div>
  <div class="gs-body">
    <div class="gs-lib"><div class="gs-cats" id="gs-cats"></div><input id="gs-search" placeholder="Search assets…" aria-label="Search assets"><div class="gs-grid" id="gs-grid"></div>
      <p class="gs-tip">Drag into the world, or tap to drop in the middle.</p></div>
    <div class="gs-view" id="gs-view"><canvas id="gs-cv"></canvas>
      <div class="gs-vbtns"><button id="gs-fit" title="See everything (F)">⤢ Fit</button><button id="gs-snap" aria-pressed="true" title="Snap to the grid">▦ Snap</button><button id="gs-camsave" title="Use this view as the game's fixed camera">📷 Use as game camera</button></div>
      <div class="gs-hint" id="gs-hint"></div>
      <div class="gs-playbox" id="gs-playbox" hidden></div>
      <div class="gs-tut" id="gs-tut" hidden></div>
    </div>
    <div class="gs-side">
      <div class="gs-tabs"><button data-tab="insp">Inspector</button><button data-tab="game">Game</button><button data-tab="rules">Rules</button><button data-tab="objs">Objects</button></div>
      <div class="gs-pane" id="gs-pane"></div>
    </div>
  </div>
  <div class="gs-dlg" id="gs-dlg" hidden></div>`;
  document.body.append(root);
  const $ = (s) => root.querySelector(s);

  // ---------------------------------------------------------------- the 3D view
  const cv = $("#gs-cv");
  let renderer = null;
  const scene = new THREE.Scene();
  const persp = new THREE.PerspectiveCamera(55, 1, 0.1, 900), ortho = new THREE.OrthographicCamera(-8, 8, 6, -6, -100, 100);
  const cam = { tx: 0, ty: 0, tz: 0, th: 0.7, ph: 1.0, r: 22, cx: 0, cy: 4, vh: 14 };
  const world = new THREE.Group(); scene.add(world);
  const env = new THREE.Group(); scene.add(env);
  const hemi = new THREE.HemisphereLight("#ffffff", "#556070", 1.1), sun = new THREE.DirectionalLight("#ffffff", 1.5);
  sun.position.set(20, 30, 15); scene.add(hemi, sun);
  let grid = null, selBox = null, snapOn = true;
  const objs = new Map();
  const camera = () => (game && game.mode === "2d" ? ortho : persp);
  function ensureRenderer() {
    if (renderer) return;
    renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    new ResizeObserver(() => { if (open) draw(); }).observe($("#gs-view"));
  }
  function updateCamera() {
    const v = $("#gs-view"), W = v.clientWidth || 1, H = v.clientHeight || 1;
    renderer.setSize(W, H, false);
    if (game.mode === "2d") {
      const vw = (cam.vh * W) / H;
      Object.assign(ortho, { left: -vw / 2, right: vw / 2, top: cam.vh / 2, bottom: -cam.vh / 2 });
      ortho.position.set(cam.cx, cam.cy, 50); ortho.lookAt(cam.cx, cam.cy, 0); ortho.updateProjectionMatrix();
      if (scene.userData.bg2) scene.userData.bg2(cam.cx, cam.cy, vw, cam.vh);
    } else {
      persp.aspect = W / H; persp.updateProjectionMatrix();
      persp.position.set(cam.tx + cam.r * Math.sin(cam.ph) * Math.sin(cam.th), cam.ty + cam.r * Math.cos(cam.ph), cam.tz + cam.r * Math.sin(cam.ph) * Math.cos(cam.th));
      persp.lookAt(cam.tx, cam.ty, cam.tz);
      if (scene.userData.sky) scene.userData.sky.position.copy(persp.position);
    }
  }
  let raf = 0;
  function draw() { if (!open || !renderer) return; cancelAnimationFrame(raf); raf = requestAnimationFrame(() => { updateCamera(); renderer.render(scene, camera()); }); }

  // the sky, ground and grid for the game's settings
  function buildEnv() {
    while (env.children.length) env.remove(env.children[0]);
    scene.userData = {}; scene.fog = null;
    const tmp = new THREE.Scene();
    setSky(THREE, tmp, game.settings.sky, game.mode === "2d", hemi, sun, game.mode === "2d" && !(game.settings.gravity > 0 && game.settings.topdown !== true));
    if (game.mode === "2d") { hemi.intensity = 1.6; sun.intensity = 0; } else sun.intensity = Math.max(1, sun.intensity);
    scene.background = tmp.background; scene.fog = tmp.fog; scene.userData = tmp.userData;
    for (const c of [...tmp.children]) env.add(c);
    if (game.settings.ground && game.settings.ground !== "none") env.add(makeGround(THREE, game.settings.ground, game.mode === "2d"));
    grid = game.mode === "2d" ? new THREE.GridHelper(400, 400, "#ffffff", "#ffffff") : new THREE.GridHelper(200, 200, "#ffffff", "#ffffff");
    grid.material.transparent = true; grid.material.opacity = game.mode === "2d" ? 0.12 : 0.16; grid.material.depthWrite = false;
    if (game.mode === "2d") { grid.rotation.x = Math.PI / 2; grid.position.z = -0.5; } else grid.position.y = 0.01;
    env.add(grid);
  }
  function buildAll() {
    for (const o of objs.values()) world.remove(o);
    objs.clear();
    for (const e of game.entities) addObj(e);
    showSel(); draw();
  }
  function addObj(e) {
    const o = buildVisual(THREE, game, e);
    o.position.set(e.x || 0, e.y || 0, game.mode === "2d" ? 0 : e.z || 0);
    if (e.hidden) o.traverse((m) => { if (m.material) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.35; } });
    o.traverse((m) => { if (m.userData && m.userData.rig) { const c = findClip(m.userData.rig, e.anim) || findClip(m.userData.rig, "idle"); poseRig(THREE, m.userData.rig, c, 0.4); } });
    world.add(o); objs.set(e.id, o);
    return o;
  }
  function rebuild(e) { const o = objs.get(e.id); if (o) world.remove(o); addObj(e); showSel(); draw(); }
  function showSel() {
    if (selBox) { scene.remove(selBox); selBox = null; }
    const e = selE(); if (!e) return;
    const o = objs.get(e.id); if (!o) return;
    const [hx, hy, hz] = halfExtents(game, e);
    const g = new THREE.BoxGeometry(hx * 2 + 0.06, hy * 2 + 0.06, game.mode === "2d" ? 0.1 : hz * 2 + 0.06);
    selBox = new THREE.LineSegments(new THREE.EdgesGeometry(g), new THREE.LineBasicMaterial({ color: "#ffd23f", depthTest: false }));
    selBox.renderOrder = 99;
    selBox.position.set(e.x, e.y + hy, game.mode === "2d" ? 1 : e.z || 0);
    scene.add(selBox);
  }
  const selE = () => (sel ? game.entities.find((x) => x.id === sel) : null);

  // ---------------------------------------------------------------- picking and dragging in the view
  const ray = new THREE.Raycaster();
  function ndc(ev) { const r = cv.getBoundingClientRect(); return new THREE.Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); }
  function pickEnt(ev) {
    ray.setFromCamera(ndc(ev), camera());
    const hits = ray.intersectObjects([...objs.values()], true);
    for (const h of hits) { let o = h.object; while (o && !(o.userData && o.userData.ent)) o = o.parent; if (o) return { id: o.userData.ent, point: h.point }; }
    return null;
  }
  // where a point lands: the top of what's under it (3D) or the 2D plane
  function groundAt(ev, y = 0, ignore) {
    ray.setFromCamera(ndc(ev), camera());
    if (game.mode === "2d") { const p = new THREE.Vector3(); ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), p); return p; }
    const p = new THREE.Vector3();
    if (!ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -y), p)) return null;
    return p;
  }
  function dropHeight(x, z, ignoreId, w = 0.4) {
    let top = 0;
    for (const e of game.entities) {
      if (e.id === ignoreId) continue;
      const b = behaviours(game, e); if (!(b.solid || b.push)) continue;
      const [hx, hy, hz] = halfExtents(game, e);
      if (Math.abs(x - e.x) < hx + w * 0.2 && Math.abs(z - (e.z || 0)) < hz + w * 0.2) top = Math.max(top, (e.y || 0) + hy * 2);
    }
    return top;
  }
  const snap = (v, s = 0.5) => (snapOn ? Math.round(v / s) * s : r2(v));
  let ptrs = new Map(), act = null;
  cv.addEventListener("pointerdown", (ev) => {
    if (playing) return;
    cv.setPointerCapture(ev.pointerId);
    ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (ptrs.size === 2) { act = { kind: "pinch", d: dist2(), c: mid2() }; return; }
    const hit = ev.button === 0 && !ev.shiftKey ? pickEnt(ev) : null;
    if (hit) {
      select(hit.id);
      const e = selE(), p = groundAt(ev, e.y || 0);
      act = { kind: "move", e, off: p ? { x: e.x - p.x, y: game.mode === "2d" ? e.y - p.y : 0, z: (e.z || 0) - p.z } : { x: 0, y: 0, z: 0 }, moved: false, start: { x: ev.clientX, y: ev.clientY }, before: JSON.stringify(game) };
    } else {
      act = { kind: ev.button === 2 || ev.button === 1 || ev.shiftKey || game.mode === "2d" ? "pan" : "orbit", x: ev.clientX, y: ev.clientY, moved: false };
    }
  });
  const dist2 = () => { const [a, b] = [...ptrs.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
  const mid2 = () => { const [a, b] = [...ptrs.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
  cv.addEventListener("pointermove", (ev) => {
    if (!ptrs.has(ev.pointerId) || !act) return;
    ptrs.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (act.kind === "pinch" && ptrs.size === 2) {
      const d = dist2(), c = mid2(), k = act.d / Math.max(1, d);
      if (game.mode === "2d") cam.vh = Math.max(3, Math.min(120, cam.vh * k)); else cam.r = Math.max(3, Math.min(300, cam.r * k));
      panBy(c.x - act.c.x, c.y - act.c.y); act.d = d; act.c = c; draw(); return;
    }
    if (act.kind === "move") {
      if (!act.moved && Math.hypot(ev.clientX - act.start.x, ev.clientY - act.start.y) < 4) return;
      act.moved = true;
      const e = act.e, p = groundAt(ev, e.y || 0); if (!p) return;
      e.x = snap(p.x + act.off.x);
      if (game.mode === "2d") e.y = snap(p.y + act.off.y); else e.z = snap(p.z + act.off.z);
      const o = objs.get(e.id); o.position.set(e.x, e.y, game.mode === "2d" ? 0 : e.z);
      showSel(); draw(); return;
    }
    const dx = ev.clientX - act.x, dy = ev.clientY - act.y; act.x = ev.clientX; act.y = ev.clientY; act.moved = true;
    if (act.kind === "orbit") { cam.th -= dx * 0.008; cam.ph = Math.max(0.12, Math.min(1.52, cam.ph - dy * 0.006)); }
    else panBy(dx, dy);
    draw();
  });
  function panBy(dx, dy) {
    const H = cv.clientHeight || 1;
    if (game.mode === "2d") { const k = cam.vh / H; cam.cx -= dx * k; cam.cy += dy * k; return; }
    const k = (cam.r * 1.1) / H, s = Math.sin(cam.th), c = Math.cos(cam.th);
    // drag right: the world follows the finger (target moves left); drag down: target moves forward
    cam.tx += (-dx * c - dy * s) * k; cam.tz += (dx * s - dy * c) * k;
  }
  const endPtr = (ev) => {
    ptrs.delete(ev.pointerId);
    if (!act) return;
    if (act.kind === "move" && act.moved) { pushUndo(act.before); changed(false); renderPane(); }
    if ((act.kind === "orbit" || act.kind === "pan") && !act.moved && ptrs.size === 0) { select(null); }
    if (ptrs.size === 0) act = null;
  };
  cv.addEventListener("pointerup", endPtr); cv.addEventListener("pointercancel", endPtr);
  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  cv.addEventListener("wheel", (ev) => { ev.preventDefault(); const k = Math.exp(ev.deltaY * 0.0012); if (game.mode === "2d") cam.vh = Math.max(3, Math.min(120, cam.vh * k)); else cam.r = Math.max(3, Math.min(300, cam.r * k)); draw(); }, { passive: false });

  function fit() {
    const E = game.entities;
    if (!E.length) { Object.assign(cam, { tx: 0, ty: 0, tz: 0, r: 22, cx: 0, cy: 4, vh: 14 }); draw(); return; }
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9;
    for (const e of E) { if (e.asset === "field") continue; const [hx, hy, hz] = halfExtents(game, e); x0 = Math.min(x0, e.x - hx); x1 = Math.max(x1, e.x + hx); y0 = Math.min(y0, e.y); y1 = Math.max(y1, e.y + hy * 2); z0 = Math.min(z0, (e.z || 0) - hz); z1 = Math.max(z1, (e.z || 0) + hz); }
    if (x0 > x1) { x0 = -5; x1 = 5; y0 = 0; y1 = 3; z0 = -5; z1 = 5; }
    if (game.mode === "2d") { cam.cx = (x0 + x1) / 2; cam.cy = (y0 + y1) / 2; const W = cv.clientWidth || 1, H = cv.clientHeight || 1; cam.vh = Math.max(6, Math.min(80, Math.max(y1 - y0 + 2, ((x1 - x0 + 2) * H) / W))); }
    else { cam.tx = (x0 + x1) / 2; cam.ty = (y0 + y1) / 4; cam.tz = (z0 + z1) / 2; cam.r = Math.max(8, Math.min(250, Math.hypot(x1 - x0, y1 - y0, z1 - z0) * 1.0 + 4)); }
    draw();
  }

  // ---------------------------------------------------------------- the asset library
  const thumbs = new Map();
  let thumbR = null;
  function thumb3D(id) {
    if (thumbs.has(id)) return thumbs.get(id);
    try {
      if (!thumbR) { thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); thumbR.setSize(112, 112); thumbR.outputColorSpace = THREE.SRGBColorSpace; }
      const s = new THREE.Scene(); s.add(new THREE.HemisphereLight("#fff", "#667", 1.4)); const d = new THREE.DirectionalLight("#fff", 1.4); d.position.set(3, 5, 4); s.add(d);
      const g = buildAsset3D(THREE, id); s.add(g);
      const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() || 1;
      const cm = new THREE.PerspectiveCamera(32, 1, 0.01, 100); cm.position.set(c.x + r * 0.95, c.y + r * 0.7, c.z + r * 1.35); cm.lookAt(c);
      thumbR.render(s, cm);
      const url = thumbR.domElement.toDataURL();
      thumbs.set(id, url); return url;
    } catch (e) { return null; }
  }
  function libItems() {
    const m = game.mode, q = search.trim().toLowerCase();
    const list = [];
    if (cat === "mine" || q) for (const [id, a] of Object.entries(game.assets)) if ((!q || (a.name || "").toLowerCase().includes(q)) && (cat === "mine" || q)) list.push({ id: "mine:" + id, name: a.name || "My asset", mine: a });
    if (cat !== "mine" || q) for (const [id, a] of Object.entries(ASSETS)) {
      if (a.only && a.only !== m) continue;
      if (q ? !a.name.toLowerCase().includes(q) : a.cat !== cat) continue;
      list.push({ id, name: a.name });
    }
    return list;
  }
  function renderLib() {
    $("#gs-cats").innerHTML = CATS.map(([id, n]) => `<button data-cat="${id}" aria-pressed="${cat === id}">${n}</button>`).join("");
    const L = libItems(), G = $("#gs-grid");
    G.innerHTML = L.length ? "" : `<p class="gs-tip">${cat === "mine" ? "Your pictures, models and Chisel characters appear here: ⬆ Import." : "Nothing found."}</p>`;
    for (const it of L) {
      const b = document.createElement("button"); b.className = "gs-tile"; b.dataset.asset = it.id; b.title = it.name;
      let pic = null;
      if (it.mine) { if (it.mine.kind === "image") pic = it.mine.data; else pic = it.mine.thumb || null; }
      else if (game.mode === "3d") pic = thumb3D(it.id);
      if (pic) { const im = new Image(); im.src = pic; im.alt = ""; b.append(im); }
      else if (!it.mine) { const c = iconOf(it.id, 52); b.append(c); }
      else b.insertAdjacentHTML("beforeend", `<span class="gs-ph">${it.mine.skel ? "🧍" : "🧊"}</span>`);
      b.insertAdjacentHTML("beforeend", `<span>${esc(it.name)}</span>`);
      if (it.mine) b.insertAdjacentHTML("beforeend", `<i class="gs-del" data-delasset="${esc(it.id.slice(5))}" title="Remove from My assets">×</i>`);
      G.append(b);
    }
  }
  $("#gs-cats").addEventListener("click", (e) => { const b = e.target.closest("[data-cat]"); if (!b) return; cat = b.dataset.cat; renderLib(); });
  $("#gs-search").addEventListener("input", (e) => { search = e.target.value; renderLib(); });
  // drag (or tap) from the library
  let ghost = null, ld = null;
  $("#gs-grid").addEventListener("pointerdown", (ev) => {
    const del = ev.target.closest("[data-delasset]");
    if (del) { ev.stopPropagation(); const id = del.dataset.delasset; if (game.entities.some((e) => e.asset === "mine:" + id) && !confirm("Things in the game use this asset. Remove them too?")) return; pushUndo(); game.entities = game.entities.filter((e) => e.asset !== "mine:" + id); delete game.assets[id]; changed(); buildAll(); renderLib(); return; }
    const t = ev.target.closest(".gs-tile"); if (!t) return;
    ld = { id: t.dataset.asset, x: ev.clientX, y: ev.clientY, moved: false, pid: ev.pointerId };
    t.setPointerCapture(ev.pointerId);
  });
  $("#gs-grid").addEventListener("pointermove", (ev) => {
    if (!ld || ev.pointerId !== ld.pid) return;
    if (!ld.moved && Math.hypot(ev.clientX - ld.x, ev.clientY - ld.y) < 6) return;
    ld.moved = true;
    if (!ghost) { ghost = document.createElement("div"); ghost.className = "gs-ghost"; const t = $(`.gs-tile[data-asset="${CSS.escape(ld.id)}"]`); ghost.innerHTML = t ? t.innerHTML : ""; document.body.append(ghost); }
    ghost.style.left = ev.clientX + "px"; ghost.style.top = ev.clientY + "px";
  });
  const libUp = (ev) => {
    if (!ld || ev.pointerId !== ld.pid) return;
    const id = ld.id, moved = ld.moved; ld = null;
    if (ghost) { ghost.remove(); ghost = null; }
    const r = cv.getBoundingClientRect();
    if (!moved) { addEntity(id, null); return; }
    if (ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom) addEntity(id, ev);
  };
  $("#gs-grid").addEventListener("pointerup", libUp); $("#gs-grid").addEventListener("pointercancel", () => { ld = null; if (ghost) { ghost.remove(); ghost = null; } });

  function defaultB(asset) {
    if (asset.startsWith("mine:")) { const a = game.assets[asset.slice(5)]; return clone((a && a.b) || {}); }
    return clone((ASSETS[asset] && ASSETS[asset].b) || {});
  }
  function addEntity(asset, ev, at) {
    pushUndo();
    const e = { id: newId(), asset, name: "", x: 0, y: 0, z: 0, sx: 1, sy: 1, sz: 1, ry: 0, color: "", tag: "", b: defaultB(asset) };
    // only one player: a second "player" asset dropped in becomes a plain character
    if (e.b.player && game.entities.some((x) => behaviours(game, x).player)) { delete e.b.player; if (!Object.keys(e.b).length && ASSETS[asset] && ASSETS[asset].cat === "chars") e.b.npc = { text: "Hi there!" }; toast("There's already a player, so this one talks instead (change it in Behaviours)"); }
    let p = null;
    if (at) p = at;
    else if (ev) { const hit = pickEnt(ev); p = game.mode === "2d" ? groundAt(ev) : hit ? hit.point : groundAt(ev, 0); }
    else p = game.mode === "2d" ? new THREE.Vector3(cam.cx, cam.cy, 0) : new THREE.Vector3(cam.tx, 0, cam.tz);
    if (!p) p = new THREE.Vector3();
    e.x = snap(p.x);
    if (game.mode === "2d") { e.y = snap(p.y); e.z = 0; }
    else { e.z = snap(p.z); e.y = dropHeight(e.x, e.z, e.id); const f = ASSETS[asset] && ASSETS[asset].float; if (f && f > 2) e.y += f; }
    game.entities.push(e);
    addObj(e); select(e.id); changed(); renderObjs();
    return e;
  }
  function select(id) { sel = id; const e = selE(); ST.selAsset = e ? e.asset : ""; if (id) tab = "insp"; showSel(); renderTabs(); renderPane(); draw(); }

  // ---------------------------------------------------------------- undo, saving
  let quietUndo = 0;
  function pushUndo(snapshot) { if (quietUndo) return; undoS.push(snapshot || JSON.stringify(game)); if (undoS.length > 80) undoS.shift(); redoS.length = 0; }
  function undo() { if (!undoS.length) return; redoS.push(JSON.stringify(game)); game = JSON.parse(undoS.pop()); afterLoad(false); changed(); }
  function redo() { if (!redoS.length) return; undoS.push(JSON.stringify(game)); game = JSON.parse(redoS.pop()); afterLoad(false); changed(); }
  let saveT = 0;
  function changed(rerender = true) {
    ST.changed = true;
    dirty = true;
    if (rerender) renderObjs();
    $("#gs-undo").disabled = !undoS.length; $("#gs-redo").disabled = !redoS.length;
    clearTimeout(saveT); saveT = setTimeout(() => keep(), 1500);
  }
  // the game lives in the design (saved with it, in undo history too)
  function keep() {
    if (!game || !dirty) return;
    dirty = false;
    const g = clone(game);
    try { store.update((doc) => { doc.game = g; }, "Game Studio"); app.projects && app.projects.changed && app.projects.changed(); } catch (e) { /* the studio keeps working */ }
  }
  async function download(name, bytes) {
    if (app.projects && app.projects.saveModel) return app.projects.saveModel(name, bytes);
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([bytes])); a.download = name; a.click();
  }
  function afterLoad(refit = true) {
    sel = null; buildEnv(); buildAll(); if (refit) fit();
    $("#gs-name").value = game.name || "";
    $("#gs-mode").textContent = game.mode === "2d" ? "2D" : "3D";
    renderLib(); renderTabs(); renderPane(); draw();
  }
  function load(g, keepUndo = true) {
    if (game && keepUndo) pushUndo();
    game = cleanGame(g); // jumpstart-3d: clean games before rendering
    game.assets = game.assets || {}; game.rules = game.rules || []; game.settings = { ...blankGame(game.mode).settings, ...(game.settings || {}) };
    for (const e of game.entities) if (!e.id) e.id = newId();
    afterLoad(true); changed();
  }

  // ---------------------------------------------------------------- side panel
  function renderTabs() { root.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.tab === tab)); }
  root.querySelector(".gs-tabs").addEventListener("click", (e) => { const b = e.target.closest("[data-tab]"); if (!b) return; tab = b.dataset.tab; renderTabs(); renderPane(); });
  const opt = (list, v) => list.map(([k, n]) => `<option value="${esc(k)}" ${String(k) === String(v) ? "selected" : ""}>${esc(n)}</option>`).join("");
  const num = (id, v, step = 0.5, lab = "") => `<label class="gs-f">${lab}<input type="number" step="${step}" data-f="${id}" value="${esc(v)}"></label>`; // jumpstart-3d: every value into HTML is escaped (CodeQL js/xss-through-dom)
  function renderPane() {
    const P = $("#gs-pane"); if (!game) return;
    if (tab === "insp") P.innerHTML = inspHTML();
    else if (tab === "game") P.innerHTML = gameHTMLPane();
    else if (tab === "rules") P.innerHTML = rulesHTML();
    else P.innerHTML = objsHTML();
  }
  function renderObjs() { if (tab === "objs") renderPane(); }
  function inspHTML() {
    const e = selE();
    if (!e) return `<p class="gs-tip">Click something in the world to change it, or drag something in from the library.</p><p class="gs-tip"><b>View:</b> ${game.mode === "2d" ? "drag empty space to scroll, wheel or pinch to zoom" : "drag empty space to turn, Shift-drag or right-drag (two fingers) to slide, wheel or pinch to zoom"}.</p><p class="gs-tip"><b>Keys:</b> Delete removes, Ctrl+D duplicates, arrows nudge, PageUp / PageDown raise and lower, R turns 90°, P plays.</p>`;
    const a = e.asset.startsWith("mine:") ? game.assets[e.asset.slice(5)] : ASSETS[e.asset];
    const b = behaviours(game, e), is2 = game.mode === "2d";
    let h = `<div class="gs-h">${esc(e.name || (a && a.name) || "Thing")}<small>${esc((a && a.name) || "")}</small></div>`;
    h += `<label class="gs-f wide">Name<input data-f="name" value="${esc(e.name)}" placeholder="${esc((a && a.name) || "")}"></label>`;
    h += `<div class="gs-row"><span>Position</span>${num("x", r2(e.x))}${num("y", r2(e.y))}${is2 ? "" : num("z", r2(e.z || 0))}</div>`;
    h += `<div class="gs-row"><span>Size ×</span>${num("sx", e.sx ?? 1, 0.25)}${num("sy", e.sy ?? 1, 0.25)}${is2 ? "" : num("sz", e.sz ?? 1, 0.25)}</div>`;
    const [w, hh, d] = entitySize(game, e);
    h += `<p class="gs-note">${r2(w)} × ${r2(hh)}${is2 ? "" : " × " + r2(d)} ${is2 ? "tiles" : "m"}</p>`;
    if (!is2) h += `<div class="gs-row"><span>Turn °</span>${num("ry", e.ry || 0, 15)}<button data-a="rot">⟳ 90°</button></div>`;
    h += `<div class="gs-row"><span>Colour</span><input type="color" data-f="color" value="${esc(e.color || (a && (e.asset.startsWith("mine:") ? a.color : a.col)) || "#888888")}"><button data-a="nocolor">Default</button></div>`;
    h += `<label class="gs-f wide">Tag (for rules and switches)<input data-f="tag" value="${esc(e.tag || "")}" placeholder="e.g. gate"></label>`;
    h += `<label class="gs-check"><input type="checkbox" data-f="hidden" ${e.hidden ? "checked" : ""}>Hidden at start (a rule or switch shows it)</label>`;
    if (a && a.skel && a.clips && a.clips.length) h += `<label class="gs-f wide">Animation<select data-f="anim"><option value="auto">Automatic (idle, walk, run, jump)</option>${a.clips.map((c) => `<option value="${esc(c.id)}" ${e.anim === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>`;
    h += `<div class="gs-acts"><button data-a="dup">⧉ Duplicate</button>${is2 ? "" : '<button data-a="up">↑ Raise</button><button data-a="down">↓ Lower</button><button data-a="drop">⤓ To ground</button>'}<button data-a="del" class="danger">🗑 Delete</button></div>`;
    h += `<div class="gs-h2">Behaviours</div>`;
    for (const [k, v] of Object.entries(b)) {
      const B = BEHAVIOURS[k]; if (!B) continue;
      h += `<div class="gs-beh"><div class="gs-bh"><b>${B.icon} ${B.name}</b><button data-rmb="${k}" title="Remove">×</button></div><p>${B.help}</p>`;
      for (const [pk, lab, type, def, opts] of B.params || []) {
        const val = v && v[pk] !== undefined ? v[pk] : def;
        if (type === "num") h += `<label class="gs-f">${lab}<input type="number" step="0.5" data-bp="${k}.${pk}" value="${esc(val)}"></label>`;
        else if (type === "bool") h += `<label class="gs-check"><input type="checkbox" data-bp="${k}.${pk}" ${val ? "checked" : ""}>${lab}</label>`;
        else if (type === "select") h += `<label class="gs-f wide">${lab}<select data-bp="${k}.${pk}">${opt(opts, val)}</select></label>`;
        else h += `<label class="gs-f wide">${lab}<input data-bp="${k}.${pk}" value="${esc(val)}"></label>`;
      }
      h += `</div>`;
    }
    h += `<label class="gs-f wide">+ Add a behaviour<select data-addb><option value="">Choose…</option>${Object.entries(BEHAVIOURS).filter(([k]) => !b[k]).map(([k, B]) => `<option value="${k}">${B.icon} ${B.name}</option>`).join("")}</select></label>`;
    return h;
  }
  function gameHTMLPane() {
    const s = game.settings, is2 = game.mode === "2d";
    let h = `<div class="gs-h">Game settings</div>`;
    h += `<label class="gs-f wide">Title (on the start screen)<input data-g="title" value="${esc(s.title)}" placeholder="${esc(game.name)}"></label>`;
    h += `<label class="gs-f wide">Story / how to win (start screen)<textarea data-g="intro" rows="3">${esc(s.intro)}</textarea></label>`;
    h += `<div class="gs-row"><span>Kind</span><button data-mode="3d" aria-pressed="${!is2}">3D</button><button data-mode="2d" aria-pressed="${is2}">2D</button></div>`;
    h += `<label class="gs-f wide">To win<select data-g="win">${opt(WIN_RULES, s.win)}</select></label>`;
    if (s.win === "score") h += `<label class="gs-f">Score to win<input type="number" data-g="winScore" value="${esc(s.winScore)}"></label>`;
    h += `<div class="gs-row">${`<label class="gs-f">Lives<input type="number" min="1" data-g="lives" value="${esc(s.lives)}"></label>`}<label class="gs-f">Time limit (s, 0 = none)<input type="number" min="0" step="5" data-g="time" value="${esc(s.time)}"></label></div>`;
    h += `<label class="gs-f wide">Camera<select data-g="camera">${opt(CAMERAS[game.mode], s.camera)}</select></label>`;
    h += `<label class="gs-f wide">Sky<select data-g="sky">${opt(SKIES, s.sky)}</select></label>`;
    h += `<label class="gs-f wide">Ground<select data-g="ground">${opt(GROUNDS, s.ground)}</select></label>`;
    h += `<label class="gs-f wide">Music<select data-g="music">${opt(MUSIC, s.music)}</select></label>`;
    h += `<div class="gs-row"><label class="gs-f">Weather<select data-g="weather">${opt(WEATHER, s.weather || "none")}</select></label><label class="gs-f">Effects<select data-g="fx">${opt([["on", "On: sparkles, poofs, dust…"], ["off", "Off"]], s.fx === false ? "off" : "on")}</select></label></div>`;
    h += `<div class="gs-row"><label class="gs-f">Gravity${is2 ? " (0 = top-down)" : ""}<input type="number" min="0" step="1" data-g="gravity" value="${esc(s.gravity)}"></label>${is2 ? `<label class="gs-f">Zoom (tiles high)<input type="number" min="4" step="1" data-g="zoom" value="${esc(s.zoom)}"></label>` : ""}</div>`;
    h += `<p class="gs-note">Players use the keyboard, any game controller or the on-screen touch controls: nothing to set up.</p>`;
    return h;
  }
  function rulesHTML() {
    let h = `<div class="gs-h">Rules<small>when … do …</small></div><p class="gs-tip">Rules make things happen: show a message when the score reaches 10, open a wall when everything is collected, win when every checkpoint is reached… Repeating rules (every few seconds, each enemy defeated, a key pressed) and <b>Only if</b> with the counter build bigger logic: levers, combos, timed doors.</p>`;
    (game.rules || []).forEach((r, i) => {
      const w = RULE_WHEN.find((x) => x[0] === r.when) || RULE_WHEN[0], d = RULE_DO.find((x) => x[0] === r.do) || RULE_DO[0];
      h += `<div class="gs-rule"><div class="gs-row"><b>When</b><select data-r="${i}.when">${opt(RULE_WHEN.map((x) => [x[0], x[1]]), r.when)}</select>${w[2] ? `<input data-r="${i}.arg" type="${w[2] === "num" ? "number" : "text"}" value="${esc(r.arg ?? "")}">` : ""}</div>
        <div class="gs-row"><b>Do</b><select data-r="${i}.do">${opt(RULE_DO.map((x) => [x[0], x[1]]), r.do)}</select>${d[2] === "sound" ? `<select data-r="${i}.arg2">${opt(SOUNDS.map((s) => [s, s]), r.arg2)}</select>` : d[2] === "effect" ? `<select data-r="${i}.arg2">${opt(FX_BURSTS.map((k) => [k, FX[k].name]), r.arg2 || "sparkle")}</select>` : d[2] ? `<input data-r="${i}.arg2" type="${d[2] === "num" ? "number" : "text"}" value="${esc(r.arg2 ?? "")}">` : ""}<button data-rmr="${i}" title="Remove">×</button></div>
        <div class="gs-row gs-if"><b>Only if</b><select data-r="${i}.if">${opt(RULE_IF, r.if || "")}</select>${r.if ? `<input data-r="${i}.ifn" type="number" value="${esc(r.ifn ?? 1)}">` : ""}</div></div>`;
    });
    h += `<button data-a="addrule" class="gs-wide">＋ Add rule</button>`;
    return h;
  }
  function objsHTML() {
    const E = game.entities;
    return `<div class="gs-h">Objects<small>${E.length}</small></div>` + (E.length ? `<div class="gs-objs">${E.map((e) => { const a = e.asset.startsWith("mine:") ? game.assets[e.asset.slice(5)] : ASSETS[e.asset]; const b = behaviours(game, e); return `<button data-pick="${esc(e.id)}" aria-pressed="${e.id === sel}">${Object.keys(b).map((k) => (BEHAVIOURS[k] || {}).icon || "").join("")} ${esc(e.name || (a && a.name) || e.asset)}${e.hidden ? " (hidden)" : ""}</button>`; }).join("")}</div>` : `<p class="gs-tip">Nothing yet.</p>`);
  }
  // panel edits
  const P = $("#gs-pane");
  P.addEventListener("keydown", (e) => e.stopPropagation());
  P.addEventListener("change", (ev) => {
    const t = ev.target, e = selE();
    if (t.dataset.f && e) {
      pushUndo();
      const k = t.dataset.f;
      if (t.type === "checkbox") e[k] = t.checked;
      else if (t.type === "number") { const v = parseFloat(t.value); if (isFinite(v)) e[k] = ["sx", "sy", "sz"].includes(k) ? Math.max(0.05, v) : v; }
      else e[k] = t.value;
      rebuild(e); changed(); renderPane(); return;
    }
    if (t.dataset.bp && e) {
      pushUndo();
      const [k, pk] = t.dataset.bp.split(".");
      e.b = behaviours(game, e); e.b[k] = e.b[k] || {};
      e.b[k][pk] = t.type === "checkbox" ? t.checked : t.type === "number" ? parseFloat(t.value) || 0 : t.value;
      if (k === "text") rebuild(e);
      changed(); return;
    }
    if (t.dataset.addb !== undefined && e && t.value) {
      pushUndo(); e.b = behaviours(game, e);
      const B = BEHAVIOURS[t.value], o = {}; for (const [pk, , , def] of B.params || []) o[pk] = def;
      if (t.value === "player") for (const x of game.entities) if (x !== e && x.b && x.b.player) delete x.b.player;
      e.b[t.value] = o; rebuild(e); changed(); renderPane(); return;
    }
    if (t.dataset.g) {
      pushUndo(); const k = t.dataset.g, s = game.settings;
      s[k] = t.type === "number" ? parseFloat(t.value) || 0 : k === "fx" ? t.value !== "off" : t.value;
      if (k === "sky" || k === "ground") buildEnv();
      changed(); renderPane(); draw(); return;
    }
    if (t.dataset.r) {
      pushUndo(); const [i, k] = t.dataset.r.split("."); game.rules[+i][k] = t.type === "number" ? parseFloat(t.value) || 0 : t.value;
      if (k === "do") { const d = RULE_DO.find((x) => x[0] === t.value); game.rules[+i].arg2 = d && d[2] === "sound" ? "coin" : d && d[2] === "effect" ? "sparkle" : d && d[2] === "num" ? 1 : d && d[2] === "text" ? "" : ""; }
      if (k === "if" && game.rules[+i].ifn === undefined) game.rules[+i].ifn = 1;
      if (k === "when") { const w = RULE_WHEN.find((x) => x[0] === t.value); game.rules[+i].arg = w && w[2] === "num" ? 5 : ""; }
      changed(); renderPane(); return;
    }
  });
  P.addEventListener("click", (ev) => {
    const t = ev.target.closest("button"); if (!t) return;
    const e = selE(), a = t.dataset.a;
    if (t.dataset.pick) { select(t.dataset.pick); tab = "objs"; renderTabs(); renderPane(); focusOn(selE()); return; }
    if (t.dataset.rmb && e) { pushUndo(); e.b = behaviours(game, e); delete e.b[t.dataset.rmb]; rebuild(e); changed(); renderPane(); return; }
    if (t.dataset.rmr) { pushUndo(); game.rules.splice(+t.dataset.rmr, 1); changed(); renderPane(); return; }
    if (t.dataset.mode) { setMode(t.dataset.mode); return; }
    if (a === "addrule") { pushUndo(); game.rules.push({ when: "score", arg: 5, do: "message", arg2: "Well done!" }); changed(); renderPane(); return; }
    if (!e) return;
    if (a === "del") delSel();
    else if (a === "dup") dupSel();
    else if (a === "rot") { pushUndo(); e.ry = ((e.ry || 0) + 90) % 360; rebuild(e); changed(); renderPane(); }
    else if (a === "up" || a === "down") { pushUndo(); e.y = r2((e.y || 0) + (a === "up" ? 0.5 : -0.5)); rebuild(e); changed(); renderPane(); }
    else if (a === "drop") { pushUndo(); e.y = dropHeight(e.x, e.z || 0, e.id); rebuild(e); changed(); renderPane(); }
    else if (a === "nocolor") { pushUndo(); e.color = ""; rebuild(e); changed(); renderPane(); }
  });
  function focusOn(e) { if (!e) return; if (game.mode === "2d") { cam.cx = e.x; cam.cy = e.y; } else { cam.tx = e.x; cam.tz = e.z || 0; } draw(); }
  function delSel() { const e = selE(); if (!e) return; pushUndo(); game.entities = game.entities.filter((x) => x !== e); world.remove(objs.get(e.id)); objs.delete(e.id); sel = null; showSel(); changed(); renderPane(); draw(); }
  function dupSel() {
    const e = selE(); if (!e) return; pushUndo();
    const c = clone(e); c.id = newId(); c.x = r2(c.x + 1); if (c.b && c.b.player) delete c.b.player;
    game.entities.push(c); addObj(c); select(c.id); changed();
  }
  function setMode(m) {
    if (m === game.mode) return;
    if (game.entities.length && !confirm(`Switch this game to ${m.toUpperCase()}? Everything stays, but positions mean different things (2D is side-on), so you may need to move things.`)) { renderPane(); return; }
    pushUndo();
    game.mode = m;
    if (m === "2d") { for (const e of game.entities) { e.y = e.y || 0; e.z = 0; } game.settings.gravity = 32; game.settings.camera = "follow"; if (game.settings.ground === "field") game.settings.ground = "grass"; }
    else { game.settings.gravity = 25; game.settings.camera = "follow"; }
    afterLoad(true); changed();
  }

  // ---------------------------------------------------------------- keys
  function onKey(ev) {
    if (!open) return;
    const tag = (ev.target && ev.target.tagName) || "";
    if (/INPUT|TEXTAREA|SELECT/.test(tag)) return;
    if (playing) return; // the game's own keyboard handler takes it from here
    const k = ev.key, mod = ev.ctrlKey || ev.metaKey, e = selE();
    let used = true;
    if (mod && (k === "z" || k === "Z")) { ev.shiftKey ? redo() : undo(); }
    else if (mod && (k === "y")) redo();
    else if (mod && (k === "d" || k === "D")) dupSel();
    else if (mod && (k === "s" || k === "S")) saveGame();
    else if ((k === "Delete" || k === "Backspace") && e) delSel();
    else if (k === "p" || k === "P") play();
    else if (k === "f" || k === "F") fit();
    else if (k === "Escape") { if (sel) select(null); else used = false; }
    else if (e && k.startsWith("Arrow")) {
      pushUndo(); const s = ev.shiftKey ? 0.1 : 0.5;
      if (game.mode === "2d") { if (k === "ArrowLeft") e.x -= s; if (k === "ArrowRight") e.x += s; if (k === "ArrowUp") e.y += s; if (k === "ArrowDown") e.y -= s; }
      else { const fw = new THREE.Vector3(-Math.sin(cam.th), 0, -Math.cos(cam.th)); const ax = Math.abs(fw.x) > Math.abs(fw.z) ? ["x", Math.sign(fw.x)] : ["z", Math.sign(fw.z)]; const side = ax[0] === "x" ? "z" : "x"; const sideSign = ax[0] === "x" ? -ax[1] : ax[1];
        if (k === "ArrowUp") e[ax[0]] += s * ax[1]; if (k === "ArrowDown") e[ax[0]] -= s * ax[1]; if (k === "ArrowRight") e[side] += s * sideSign; if (k === "ArrowLeft") e[side] -= s * sideSign; }
      e.x = r2(e.x); e.y = r2(e.y); e.z = r2(e.z || 0); rebuild(e); changed(); renderPane();
    }
    else if (e && (k === "PageUp" || k === "PageDown")) { pushUndo(); e.y = r2((e.y || 0) + (k === "PageUp" ? 0.5 : -0.5)); rebuild(e); changed(); renderPane(); }
    else if (e && (k === "r" || k === "R") && game.mode === "3d") { pushUndo(); e.ry = ((e.ry || 0) + 90) % 360; rebuild(e); changed(); renderPane(); }
    else used = false;
    if (used) ev.preventDefault();
    ev.stopPropagation();
  }
  window.addEventListener("keydown", onKey, true);

  // ---------------------------------------------------------------- play
  function play() {
    if (playing) { stopPlay(); return; }
    keep();
    if (!game.entities.some((e) => behaviours(game, e).player)) toast("Tip: add a player (the Hero, or any thing with the Player behaviour) so there's someone to control", "err");
    const box = $("#gs-playbox"); box.hidden = false; box.innerHTML = "";
    $("#gs-play").textContent = "■ Stop"; root.classList.add("playing");
    ST.played = true; ST.playing = true;
    ST.won = false;
    playing = startGame(THREE, box, game, { onExit: stopPlay, onEnd: (won) => { if (won) ST.won = true; } });
    window.__JS3D_GAME_PLAYING__ = playing;
  }
  function stopPlay() {
    if (!playing) return;
    playing.stop(); playing = null; ST.playing = false; window.__JS3D_GAME_PLAYING__ = null;
    const box = $("#gs-playbox"); box.hidden = true; box.innerHTML = "";
    $("#gs-play").textContent = "▶ Play"; root.classList.remove("playing");
    draw();
  }
  $("#gs-play").onclick = () => play();

  // ---------------------------------------------------------------- top bar
  $("#gs-name").addEventListener("change", (e) => { pushUndo(); game.name = e.target.value || "My game"; changed(); });
  $("#gs-name").addEventListener("keydown", (e) => e.stopPropagation());
  $("#gs-undo").onclick = undo; $("#gs-redo").onclick = redo;
  $("#gs-fit").onclick = fit;
  $("#gs-snap").onclick = (e) => { snapOn = !snapOn; e.currentTarget.setAttribute("aria-pressed", snapOn); };
  $("#gs-camsave").onclick = () => {
    pushUndo();
    const c = camera(); game.settings.camera = "fixed";
    game.settings.cam = game.mode === "2d" ? { pos: [cam.cx, cam.cy, 50], look: [cam.cx, cam.cy, 0] } : { pos: c.position.toArray().map(r2), look: [cam.tx, cam.ty, cam.tz].map(r2) };
    if (game.mode === "2d") game.settings.zoom = r2(cam.vh);
    changed(); renderPane(); toast("The game's camera is now fixed to this view (Game → Camera to change it back)");
  };
  $("#gs-close").onclick = () => close();
  $("#gs-new").onclick = () => newDialog();
  $("#gs-tuts").onclick = () => tutDialog();
  $("#gs-save").onclick = () => saveGame();
  async function saveGame() {
    dirty = true; keep();
    const bytes = new TextEncoder().encode(JSON.stringify(game));
    await download(gameFileName(game, ".js3dgame"), bytes);
    toast("Saved with your design (save the design too) and downloaded as " + gameFileName(game, ".js3dgame"));
  }
  $("#gs-open").onclick = () => pickFile(".js3dgame,.json,application/json", async (f) => {
    try { const g = JSON.parse(await f.text()); if (!g || !Array.isArray(g.entities)) throw new Error("not a game"); load(g); toast("Opened " + f.name); }
    catch (e) { toast("That file isn't a Game Studio game (.js3dgame)", "err"); }
  });
  const menus = [["#gs-imp", "#gs-imp-pop"], ["#gs-exp", "#gs-exp-pop"]];
  for (const [b, p] of menus) $(b).onclick = (e) => { e.stopPropagation(); const pop = $(p), was = pop.hidden; menus.forEach(([, q]) => ($(q).hidden = true)); pop.hidden = !was; };
  root.addEventListener("click", (e) => { if (!e.target.closest(".gs-menu")) menus.forEach(([, q]) => ($(q).hidden = true)); });
  $("#gs-exp-pop").addEventListener("click", async (e) => {
    const k = e.target.dataset.exp; if (!k) return; $("#gs-exp-pop").hidden = true;
    keep();
    try { // jumpstart-3d: report helper download failures so export can be retried
    if (k === "html") { await loadPlayer(); /* jumpstart-3d: the player loads on first use */ await download(gameFileName(game, ".html"), new TextEncoder().encode(gameHTML(game))); ST.exported = "html"; toast("Web game exported: one HTML file that plays in any browser"); }
    else if (k === "steam") { const z = await steamZip(game); await download(z.name, z.bytes); ST.exported = "steam"; toast("Desktop / Steam package exported: see README-STEAM.md inside"); }
    else { await download(gameFileName(game, ".js3dgame"), new TextEncoder().encode(JSON.stringify(game))); ST.exported = "file"; }
    } catch (err) { toast(helperFailText("Game export", err), "err"); }
  });
  $("#gs-imp-pop").addEventListener("click", (e) => { const k = e.target.dataset.imp; if (!k) return; $("#gs-imp-pop").hidden = true; doImport(k); });

  // ---------------------------------------------------------------- dialogs: new game, tutorials
  const dlg = $("#gs-dlg");
  function showDlg(html) { dlg.innerHTML = `<div class="gs-dbox"><button class="gs-dx" data-dx>×</button>${html}</div>`; dlg.hidden = false; }
  dlg.addEventListener("click", (e) => { if (e.target === dlg || e.target.closest("[data-dx]")) dlg.hidden = true; });
  function newDialog() {
    const GEN = [["all", "All"], ["3d", "3D"], ["2d", "2D"], ["rpg", "🗡️ RPG"], ["action", "💥 Action"], ["adventure", "🧭 Adventure"], ["platformer", "🦘 Platformer"], ["sports", "⚽ Sports"], ["racing", "🏎️ Racing"], ["puzzle", "🧩 Puzzle"], ["blank", "⬜ Empty"]];
    const ICON = { rpg: "🗡️", action: "💥", adventure: "🧭", platformer: "🦘", sports: "⚽", racing: "🏎️", puzzle: "🧩", blank: "⬜" };
    showDlg(`<h2>New game</h2><p class="gs-tip">Start from one of ${TEMPLATES.length - 2} complete games to play and change, or an empty world. Your current game can be brought back with Undo.</p><div class="gs-chips">${GEN.map(([k, n], i) => `<button class="gs-chip${i ? "" : " on"}" data-gen="${k}">${n}</button>`).join("")}</div><div class="gs-cards">${TEMPLATES.map((t) => `<button class="gs-card" data-tpl="${t.id}" data-g="${t.genre || ""} ${t.mode}"><span class="gs-k">${ICON[t.genre] || ""} ${t.mode.toUpperCase()} · ${esc(t.kind)}</span><b>${esc(t.name)}</b><span>${esc(t.blurb)}</span>${t.like ? `<i class="gs-like">${esc(t.like)}</i>` : ""}</button>`).join("")}</div>`);
    dlg.querySelectorAll("[data-gen]").forEach((c) => c.onclick = () => { dlg.querySelectorAll("[data-gen]").forEach((x) => x.classList.toggle("on", x === c)); const k = c.dataset.gen; dlg.querySelectorAll("[data-tpl]").forEach((b) => b.hidden = k !== "all" && !b.dataset.g.split(" ").includes(k)); });
    dlg.querySelectorAll("[data-tpl]").forEach((b) => b.onclick = () => { const t = TEMPLATES.find((x) => x.id === b.dataset.tpl); load(t.make()); dlg.hidden = true; toast(t.name + ": press ▶ Play to try it"); });
  }
  function tutDialog() {
    const lv = [["Beginner", "Start here: your first games, cameras, mood and sharing."], ["Intermediate", "Game-design skills: levels, enemies, rules, power-ups, genres."], ["Advanced", "Waves, switches, polish, motion capture and Steam."], ["Remix", "Change a finished game in every genre: the fastest way to learn."]];
    const n = nDone(), xp = xpOf(), tr = trophiesOf(n), next = TROPHIES.find((t) => !tr.includes(t));
    const tc = TROPHIES.map((t) => `<span class="gs-tro${tr.includes(t) ? " on" : ""}" title="${esc(t[2])}: ${t[0] === Infinity ? "every tutorial" : t[0] + " tutorials"}">${t[1]}</span>`).join("");
    showDlg(`<h2>🎓 Tutorials</h2><div class="gs-xp"><b>${xp} XP</b><span>${n} of ${TUTORIALS.length} done</span><i style="--p:${Math.round((n / TUTORIALS.length) * 100)}%"></i><span class="gs-tros">${tc}</span>${next ? `<small>Next trophy: ${next[1]} ${esc(next[2])}</small>` : ""}</div><p class="gs-tip">Each one opens a world and walks you through it step by step; steps tick themselves off as you do them. Finishing gives XP (Beginner 10, Intermediate 20, Advanced 30, Remix 15).</p>${lv.map(([l, d]) => { const L = TUTORIALS.filter((t) => t.level === l); return `<h3>${l} <small>${L.filter((t) => prog[t.id]).length} / ${L.length} · ${d}</small></h3><div class="gs-cards">${L.map((t) => `<button class="gs-card${prog[t.id] ? " done" : ""}" data-tut="${t.id}"><b>${prog[t.id] ? "✓ " : ""}${esc(t.title)}</b><span>${t.steps.length} steps · +${XPL[t.level] || 10} XP</span></button>`).join("")}</div>`; }).join("")}`);
    dlg.querySelectorAll("[data-tut]").forEach((b) => b.onclick = () => { dlg.hidden = true; startTut(b.dataset.tut); });
  }
  let tutTimer = 0;
  function startTut(id) {
    const T = TUTORIALS.find((t) => t.id === id); if (!T) return;
    const tp = TEMPLATES.find((t) => t.id === T.start);
    if (tp) load(tp.make());
    ST.played = false; ST.exported = ""; ST.changed = false; ST.won = false;
    tut = { T, i: 0, done: false };
    renderTut();
    clearInterval(tutTimer); tutTimer = setInterval(checkTut, 500);
  }
  function renderTut() {
    const box = $("#gs-tut");
    if (!tut) { box.hidden = true; clearInterval(tutTimer); return; }
    const { T, i } = tut, step = T.steps[i];
    box.hidden = false;
    box.innerHTML = `<div class="gs-th"><b>${esc(T.title)}</b><span>Step ${i + 1} of ${T.steps.length}</span><button data-t="x" title="Close the tutorial">×</button></div><p>${step[0]}</p>
      <div class="gs-tb"><button data-t="back" ${i ? "" : "disabled"}>‹ Back</button><span class="gs-ok" ${tut.done ? "" : "hidden"}>✓ Done!</span><button data-t="next">${i === T.steps.length - 1 ? "Finish" : step[1] && !tut.done ? "Skip ›" : "Next ›"}</button></div>`;
    box.querySelectorAll("[data-t]").forEach((b) => b.onclick = () => {
      const k = b.dataset.t;
      if (k === "x") { tut = null; renderTut(); return; }
      if (k === "back") tut.i = Math.max(0, tut.i - 1);
      if (k === "next") { if (tut.i >= T.steps.length - 1) { finishTut(T); tut = null; renderTut(); return; } tut.i++; }
      tut.done = false; renderTut();
    });
  }
  function finishTut(T) {
    const was = nDone(), first = !prog[T.id];
    prog[T.id] = 1; saveProg();
    const now = nDone(), got = trophiesOf(now).filter((t) => !trophiesOf(was).includes(t));
    toast(first ? `Tutorial finished: +${XPL[T.level] || 10} XP (${xpOf()} XP in all) 🎉` : "Tutorial finished again: well done! 🎉");
    if (got.length) setTimeout(() => toast(`${got[got.length - 1][1]} Trophy unlocked: ${got[got.length - 1][2]}!`), 1800);
  }
  function checkTut() {
    if (!tut || !open) return;
    const step = tut.T.steps[tut.i]; if (!step[1] || tut.done) return;
    let ok = false; try { ok = step[1](game, { ...ST, sel }); } catch (e) { ok = false; }
    if (ok) {
      tut.done = true; renderTut();
      setTimeout(() => { if (tut && tut.done && tut.T.steps[tut.i] === step && tut.i < tut.T.steps.length - 1) { tut.i++; tut.done = false; renderTut(); } }, 1200);
    }
  }

  // ---------------------------------------------------------------- importing
  function pickFile(accept, cb) { const i = document.createElement("input"); i.type = "file"; i.accept = accept; i.onchange = () => i.files[0] && cb(i.files[0]); i.click(); }
  function addAsset(a, select = true) {
    const id = "a" + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
    game.assets[id] = a;
    if (select) { cat = "mine"; renderLib(); }
    return id;
  }
  async function doImport(k) {
    if (k === "image") return pickFile("image/*", async (f) => {
      const url = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(r.result); r.readAsDataURL(f); });
      const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; }).catch(() => null);
      if (!img) { toast("Couldn't read that picture", "err"); return; }
      const k2 = Math.min(1, 512 / Math.max(img.naturalWidth, img.naturalHeight)), c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.naturalWidth * k2)); c.height = Math.max(1, Math.round(img.naturalHeight * k2));
      c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
      const H = game.mode === "2d" ? 1.5 : 1.8, W = (H * c.width) / c.height;
      pushUndo();
      addAsset({ kind: "image", name: f.name.replace(/\.[^.]+$/, "").slice(0, 30), data: c.toDataURL("image/png"), size: [r2(W), H, 0.1], b: { solid: {} } });
      changed(); toast("Picture added to My assets: drag it in");
    });
    if (k === "model") return pickFile(".stl,.obj,.glb,.3mf", async (f) => {
      try {
        const bytes = new Uint8Array(await f.arrayBuffer()), ext = f.name.split(".").pop().toLowerCase();
        let m;
        if (ext === "obj") m = parseOBJ(new TextDecoder().decode(bytes));
        else if (ext === "glb") m = parseGLB(bytes);
        else { const r = await readMeshFile(bytes); m = zUp(r.mesh.V, r.mesh.I); }
        pushUndo(); addMesh(f.name.replace(/\.[^.]+$/, ""), m, { max: 2 }); changed();
        toast("Model added to My assets: drag it in");
      } catch (e) { toast("Couldn't read that model: " + (e.message || e), "err"); }
    });
    if (k === "design" || k === "arch") {
      if (k === "arch" && app.mode !== "arch") { toast("Open Architect mode (with your house showing), then come back here and import", "err"); return; }
      if (k === "design" && (app.mode === "arch" || app.mode === "chisel")) { toast("Switch to Beginner or Advanced mode first (the design shows there), then import", "err"); return; }
      const m = captureView();
      if (!m) { toast("Nothing to bring in: the view is empty", "err"); return; }
      pushUndo(); addMesh(k === "arch" ? "House" : store.doc.name || "Design", m, k === "arch" ? "real" : { max: 2 }); changed();
      toast((k === "arch" ? "The house" : "The design") + " is in My assets: drag it in");
    }
    if (k === "chisel") {
      const list = app.chisel && app.chisel.gameAssets ? app.chisel.gameAssets() : null;
      if (!list) { toast("Open Chisel mode once (your sculpts load there), then import", "err"); return; }
      if (!list.length) { toast("No sculpts in Chisel yet", "err"); return; }
      receive(list, "Chisel");
    }
  }
  // Chisel sends sculpts here (from its Puppet Animator, or Import → From Chisel)
  function receive(list, from) {
    if (!open) openStudio(true);
    pushUndo();
    let n = 0;
    for (const s of list) {
      const a = { kind: "mesh", name: (s.name || "Sculpt").slice(0, 30), pos: f32b64(s.pos), idx: u32b64(s.idx), col: s.col ? f32b64(s.col) : null, color: s.color };
      if (s.skel) { a.skel = s.skel; a.bi = u16b64(s.bi); a.bw = f32b64(s.bw); a.clips = s.clips || []; }
      cleanGame({ assets: { incoming: a } }); // jumpstart-3d: validate Chisel rig and clips before use
      normaliseMine(a, a.skel ? { h: 1.8 } : { max: 1.8 });
      a.b = a.skel ? {} : { solid: {} };
      a.thumb = thumbMine(a);
      addAsset(a, false); n++;
    }
    cat = "mine"; renderLib(); changed();
    toast(`${n} ${n === 1 ? "sculpt" : "sculpts"} from ${from} in My assets${list.some((s) => s.skel) ? ", with skeletons and animations" : ""}: drag in`);
  }
  function addMesh(name, m, target) {
    let V = m.V, I = m.I, C = m.C;
    if (I.length / 3 > 40000 && !C) { const s = simplify({ V, I }, 40000); V = s.mesh.V; I = s.mesh.I; }
    const a = { kind: "mesh", name: name.slice(0, 30), pos: f32b64(V), idx: u32b64(I), col: C ? f32b64(C) : null, color: m.color || "#c8b8a8", b: { solid: {} } };
    if (target === "real") {
      // design units are millimetres: keep the real size in metres, unless it's tiny
      let mx = 0; for (let i = 0; i < 3; i++) { let lo = 1e9, hi = -1e9; for (let j = i; j < V.length; j += 3) { lo = Math.min(lo, V[j]); hi = Math.max(hi, V[j]); } mx = Math.max(mx, hi - lo); }
      normaliseMine(a, mx / 1000 > 1 ? { max: mx / 1000 } : { max: 2 });
    } else normaliseMine(a, target);
    a.thumb = thumbMine(a);
    return addAsset(a);
  }
  function thumbMine(a) {
    try {
      if (!thumbR) thumb3D("box");
      const s = new THREE.Scene(); s.add(new THREE.HemisphereLight("#fff", "#667", 1.4)); const d = new THREE.DirectionalLight("#fff", 1.4); d.position.set(3, 5, 4); s.add(d);
      const g = buildVisual(THREE, { mode: "3d", assets: { t: a } }, { id: "t", asset: "mine:t", x: 0, y: 0, z: 0 }); s.add(g);
      g.updateMatrixWorld(true);
      const b = new THREE.Box3().setFromObject(g), c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() || 1;
      const cm = new THREE.PerspectiveCamera(32, 1, 0.01, 1000); cm.position.set(c.x + r * 0.6, c.y + r * 0.45, c.z + r * 1.5); cm.lookAt(c);
      thumbR.render(s, cm); return thumbR.domElement.toDataURL();
    } catch (e) { return null; }
  }
  // what's showing in the JumpStart 3D view (design bodies, or the Architect house), merged
  function captureView() {
    const sc = app.vp && app.vp.scene; if (!sc) return null;
    const V = [], C = [], I = [], v = new THREE.Vector3(), col = new THREE.Color();
    sc.updateMatrixWorld(true);
    const shown = (o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; };
    sc.traverse((o) => {
      if (!o.isMesh || o === app.vp.grid || !o.geometry || !o.geometry.attributes.position || !shown(o)) return;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (!m || m.isShaderMaterial || (m.transparent && m.opacity < 0.3) || m.wireframe) return;
      if (o.userData && (o.userData.helper || o.userData.preview)) return;
      const g = o.geometry, P = g.attributes.position, ca = g.attributes.color, base = V.length / 3;
      if (P.count > 400000) return;
      if (m.color) col.copy(m.color); else col.set("#cccccc");
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        V.push(v.x, v.z, -v.y);
        if (ca) C.push(ca.getX(i) * col.r, ca.getY(i) * col.g, ca.getZ(i) * col.b); else C.push(col.r, col.g, col.b);
      }
      const flip = o.matrixWorld.determinant() < 0;
      if (g.index) { const X = g.index.array; for (let i = 0; i < X.length; i += 3) flip ? I.push(base + X[i], base + X[i + 2], base + X[i + 1]) : I.push(base + X[i], base + X[i + 1], base + X[i + 2]); }
      else for (let i = 0; i < P.count; i += 3) flip ? I.push(base + i, base + i + 2, base + i + 1) : I.push(base + i, base + i + 1, base + i + 2);
    });
    if (!I.length) return null;
    if (I.length / 3 > 150000) { const s = simplify({ V: new Float32Array(V), I: new Uint32Array(I) }, 60000); return { V: s.mesh.V, I: s.mesh.I, C: null }; }
    return { V, I, C };
  }
  const zUp = (V, I) => { const W = new Float32Array(V.length); for (let i = 0; i < V.length; i += 3) { W[i] = V[i]; W[i + 1] = V[i + 2]; W[i + 2] = -V[i + 1]; } return { V: W, I }; };
  function parseOBJ(t) {
    const P = [], V = [], I = [];
    for (const line of t.split(/\r?\n/)) {
      const s = line.trim().split(/\s+/);
      if (s[0] === "v") P.push([+s[1], +s[2], +s[3]]);
      else if (s[0] === "f") {
        const ids = s.slice(1).map((x) => { const n = parseInt(x, 10); return n < 0 ? P.length + n : n - 1; });
        for (let k = 1; k < ids.length - 1; k++) I.push(ids[0], ids[k], ids[k + 1]);
      }
    }
    for (const p of P) V.push(...p);
    if (!I.length) throw new Error("no faces");
    return { V, I };
  }
  function parseGLB(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (dv.getUint32(0, true) !== 0x46546c67) throw new Error("not a GLB file");
    let off = 12, json = null, bin = null;
    while (off < u8.length) { const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true); const chunk = u8.subarray(off + 8, off + 8 + len); if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(chunk)); else if (type === 0x004e4942) bin = chunk; off += 8 + len; }
    if (!json) throw new Error("no data");
    if ((json.extensionsUsed || []).includes("KHR_draco_mesh_compression")) throw new Error("Draco-compressed GLB isn't supported: export it without compression");
    const acc = (i) => {
      const a = json.accessors[i], bv = json.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type];
      const T = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5121: Uint8Array }[a.componentType];
      const start = bin.byteOffset + (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * T.BYTES_PER_ELEMENT;
      const out = new Float64Array(a.count * n), d = new DataView(bin.buffer);
      const rd = { 5126: (o) => d.getFloat32(o, true), 5125: (o) => d.getUint32(o, true), 5123: (o) => d.getUint16(o, true), 5121: (o) => d.getUint8(o) }[a.componentType];
      for (let i = 0; i < a.count; i++) for (let k = 0; k < n; k++) out[i * n + k] = rd(start + i * stride + k * T.BYTES_PER_ELEMENT);
      if (a.normalized) { const mx = { 5121: 255, 5123: 65535 }[a.componentType] || 1; for (let i = 0; i < out.length; i++) out[i] /= mx; }
      return { data: out, n };
    };
    const V = [], C = [], I = [];
    const visit = (ni, parent) => {
      const nd = json.nodes[ni], M = new THREE.Matrix4();
      if (nd.matrix) M.fromArray(nd.matrix); else M.compose(new THREE.Vector3(...(nd.translation || [0, 0, 0])), new THREE.Quaternion(...(nd.rotation || [0, 0, 0, 1])), new THREE.Vector3(...(nd.scale || [1, 1, 1])));
      const W = parent.clone().multiply(M);
      if (nd.mesh != null) for (const pr of json.meshes[nd.mesh].primitives) {
        if (pr.mode != null && pr.mode !== 4) continue;
        const P = acc(pr.attributes.POSITION), base = V.length / 3, v = new THREE.Vector3();
        const mat = pr.material != null ? json.materials[pr.material] : null, bc = (mat && mat.pbrMetallicRoughness && mat.pbrMetallicRoughness.baseColorFactor) || [0.8, 0.8, 0.8, 1];
        const CA = pr.attributes.COLOR_0 != null ? acc(pr.attributes.COLOR_0) : null;
        for (let i = 0; i < P.data.length / 3; i++) {
          v.set(P.data[i * 3], P.data[i * 3 + 1], P.data[i * 3 + 2]).applyMatrix4(W); V.push(v.x, v.y, v.z);
          if (CA) C.push(CA.data[i * CA.n] * bc[0], CA.data[i * CA.n + 1] * bc[1], CA.data[i * CA.n + 2] * bc[2]); else C.push(bc[0], bc[1], bc[2]);
        }
        if (pr.indices != null) { const X = acc(pr.indices).data; for (const x of X) I.push(base + x); }
        else for (let i = 0; i < P.data.length / 3; i++) I.push(base + i);
      }
      for (const c of nd.children || []) visit(c, W);
    };
    const sc = json.scenes ? json.scenes[json.scene || 0] : { nodes: json.nodes.map((_, i) => i) };
    for (const n of sc.nodes) visit(n, new THREE.Matrix4());
    if (!I.length) throw new Error("no triangles");
    // colours in GLB are linear; the game draws vertex colours as they are
    return { V, I, C: C.map((c) => Math.pow(c, 1 / 2.2)) };
  }

  // ---------------------------------------------------------------- theme and performance (like the ◐ menu)
  const thPop = $("#gs-theme-pop");
  function renderThemePop() {
    const T = app.themePref || "system", P = app.perfPref || "auto", cb = !!(app.chatBuilder && app.chatBuilder.enabled);
    const b = (attr, v, label, on, title = "") => `<button ${attr}="${v}" role="menuitemradio" aria-checked="${on}" title="${esc(title)}">${on ? "● " : "○ "}${esc(label)}</button>`;
    thPop.innerHTML = `<div class="gs-ph">Theme</div>${b("data-gth", "system", "Match my device", T === "system")}${b("data-gth", "light", "Light", T === "light")}${b("data-gth", "dark", "Dark", T === "dark")}${b("data-gth", "contrast", "High contrast", T === "contrast")}
      <hr><div class="gs-ph">Performance</div>${b("data-gpf", "auto", "Auto", P === "auto", "Picks a mode for this computer")}${b("data-gpf", "normal", "Normal (slower computers)", P === "normal")}${b("data-gpf", "high", "High (most laptops)", P === "high")}${b("data-gpf", "ultra", "Ultra (powerful computers)", P === "ultra")}
      <hr><button data-gcb="1" role="menuitemcheckbox" aria-checked="${cb}" title="Type what you want made and it is built for you. Works offline. Off unless you turn it on.">${cb ? "☑" : "☐"} Chat Builder</button>
      <div class="gs-pnote">Performance changes only how the view is drawn; every tool works the same.</div>`;
  }
  $("#gs-theme").addEventListener("click", (e) => { e.stopPropagation(); renderThemePop(); thPop.hidden = !thPop.hidden; });
  thPop.addEventListener("click", (e) => {
    const t = e.target.closest("button"); if (!t) return;
    if (t.dataset.gth) app.setTheme && app.setTheme(t.dataset.gth);
    if (t.dataset.gpf) app.setPerf && app.setPerf(t.dataset.gpf);
    if (t.dataset.gcb && app.chatBuilder) app.chatBuilder.setEnabled(!app.chatBuilder.enabled);
    renderThemePop();
  });
  document.addEventListener("click", (e) => { if (!thPop.hidden && !e.target.closest("#gs-theme-pop") && !e.target.closest("#gs-theme")) thPop.hidden = true; });

  // ---------------------------------------------------------------- open / close
  function toast(m, kind) { app.toast ? app.toast(m, kind) : console.log(m); }
  function openStudio(quiet) {
    if (open) return;
    open = true; root.hidden = false; document.body.classList.add("gs-open");
    ensureRenderer();
    if (!game) {
      const g = store.doc && store.doc.game;
      if (g && Array.isArray(g.entities)) { game = cleanGame(clone(g)); // jumpstart-3d: clean games stored in designs
        game.settings = { ...blankGame(game.mode).settings, ...game.settings }; game.assets = game.assets || {}; game.rules = game.rules || []; afterLoad(true); }
      else { game = quiet ? blankGame("3d") : TEMPLATES[0].make(); afterLoad(true); if (!quiet) setTimeout(() => welcome(), 50); }
    } else afterLoad(false);
    $("#gs-undo").disabled = !undoS.length; $("#gs-redo").disabled = !redoS.length;
    draw();
  }
  function welcome() {
    showDlg(`<h2>🎮 Welcome to Game Studio</h2><p>Make 2D and 3D games by dragging things into a world. Everything here works with a keyboard, game controllers and touch screens, and exports as a web game (or a desktop app for Steam).</p>
      <div class="gs-cards"><button class="gs-card" data-w="play"><b>▶ Play Treasure Island</b><span>The open game is a finished adventure. Play it, then change it.</span></button><button class="gs-card" data-w="new"><b>＋ Pick a template</b><span>RPG, action, adventure, sports, racing and puzzle games, in 2D and 3D.</span></button><button class="gs-card" data-w="tut"><b>🎓 Learn step by step</b><span>${TUTORIALS.length} tutorials, from your first game to Steam.</span></button></div>`);
    dlg.querySelectorAll("[data-w]").forEach((b) => b.onclick = () => { dlg.hidden = true; if (b.dataset.w === "play") play(); if (b.dataset.w === "new") newDialog(); if (b.dataset.w === "tut") tutDialog(); });
  }
  function close() {
    if (playing) stopPlay();
    dirty = true; keep();
    open = false; root.hidden = true; document.body.classList.remove("gs-open"); dlg.hidden = true;
  }
  // a new design was opened: its game (or none) comes next time
  store.on && store.on((kind) => { if (!open && game && store.doc && store.doc.game !== undefined && JSON.stringify(store.doc.game) !== JSON.stringify(game)) { game = null; } if (!open && game && store.doc && store.doc.game === undefined) game = null; });

  // the top bar button
  const btn = document.createElement("button");
  btn.className = "tb-btn gs-tb"; btn.id = "btn-game"; btn.title = "Game Studio: make 2D and 3D games with your designs, houses and characters"; btn.setAttribute("aria-label", "Game Studio"); // jumpstart-3d: named when its label is hidden on narrower screens
  btn.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="7" width="20" height="11" rx="5"/><path d="M7 11v3M5.5 12.5h3"/><circle cx="15.5" cy="12" r="1"/><circle cx="18" cy="13.5" r="1"/></svg><span class="gs-tbl">Game Studio</span>`;
  btn.onclick = () => (open ? close() : openStudio(false));
  const ms = document.querySelector(".modeswitch");
  if (ms) ms.after(btn); else document.body.append(btn);

  return {
    open: () => openStudio(false), openQuiet: () => openStudio(true), close, receive, play, stopPlay, get isOpen() { return open; },
    // a change made from outside the studio (Chat Builder): one undo step, then everything redrawn
    edit(fn) { if (!game) return; pushUndo(); fn(game); game.settings = { ...blankGame(game.mode).settings, ...game.settings }; afterLoad(false); changed(); },
    setPerf(level) { if (renderer) { renderer.setPixelRatio(level === "normal" ? 1 : level === "high" ? Math.min(1.5, window.devicePixelRatio || 1) : Math.min(2, window.devicePixelRatio || 1)); draw(); } },
    saveNow() { dirty = true; keep(); },
    closeDialog() { const d = document.getElementById("gs-dlg"); if (d) d.hidden = true; },
    // several changes as one undo step
    batch(fn) { if (!game) return; pushUndo(); quietUndo++; try { fn(game); } finally { quietUndo--; } afterLoad(false); changed(); },
    get game() { return game; }, load: (g) => load(g), addEntity: (id, at) => addEntity(id, null, at ? new THREE.Vector3(...at) : null),
    select, startTut, get tut() { return tut; }, ST, templates: TEMPLATES, tutorials: TUTORIALS, captureView, doImport,
    _exportHTML: async () => { await loadPlayer(); return gameHTML(game); }, // jumpstart-3d: the player is an on-use helper file
    _steam: () => steamZip(game), get playing() { return playing; },
  };
}
