// Beginner mode: Tinkercad-style shapes, drag on the workplane, handles, groups.
import * as THREE from "three";
import { store, findBody, IDENTITY, primName, nextSeq } from "./store.js";
import { clipAssets, pasteAssets } from "./meshstore.js"; // jumpstart-3d
import { el, fmt, round, PALETTE, clone, parseLength, uid } from "./util.js";
import { showLen, parseLen, getUnit, isInch } from "./units.js"; // jumpstart-3d: move step. getUnit. isInch: the Ruler's scale
import { IS_MAC } from "./util.js"; // jumpstart-3d: move step. the status line says ⌥ on a Mac
import { ICON, shapeTile } from "./icons.js";
import { LIB, textureThumb } from "./texture.js";
import { FACEPAT } from "./facepat.js";
import { fillReportFor } from "./fillpick.js"; // jumpstart-3d: fill openings
import { FONT_NAMES, fontSelect } from "./fonts.js";
import { setExpr, exprOf } from "./params.js"; // jumpstart-3d: parameters
import { fullMeshSummary } from "./fullmeshdialog.js"; // jumpstart-3d: show the input detail before applying
import { commitCombine } from "./combinesplit.js"; // jumpstart-3d: separate Group pieces
import { onEscape } from "./pivot.js"; // jumpstart-3d: pivot
import { dragAngle, turnAbout, arcPoints, nearestArc, snapSwitch, fine, turnFeedback } from "./rotationui.js"; // jumpstart-3d: rotation access
import { faceBox, faceDrag } from "./facedrag.js"; // jumpstart-3d: face snap
import { besideSpot } from "./placebeside.js"; // jumpstart-3d: grok move. place clicked shapes beside existing ones
import { plateDims, getPlatePref } from "./printerpresets.js"; // jumpstart-3d: grok move. keep clicked shapes on the plate
import {
  M4, arr, makePrimBody, frameOnFace, deleteBodies, duplicateBodies, groupBodiesInDoc, ungroupBody, transformBodies, setBodyProps, PRIM_DEFAULTS, nextName, copyMakerSets,
} from "./ops.js";
import { MORE_SHAPES, MORE_HOLES, MORE, KIT_CATS, KITS, makeKitBody } from "./kits.js";
import { thumbHtml, thumbReady, loadThumbs } from "./kitthumbsload.js"; // jumpstart-3d: the tile pictures (kitthumbs.js, ~195 KB gzipped) load the first time the library shows them, not at startup

const SHAPES = [
  ["box", "#e4572e"], ["cylinder", "#f3a712"], ["sphere", "#2b7bb9"], ["cone", "#29a35a"], ["pyramid", "#d9a400"],
  ["wedge", "#1aa6a6"], ["torus", "#d14d8b"], ["tube", "#7b4fa8"], ["hemisphere", "#e47a2e"], ["prism", "#5a6b7c"], ["text", "#c0392b"],
  ["star", "#f2b705"], ["heart", "#e0475b"], ["roof", "#a0522d"], ["roundroof", "#3d8fd1"], ["paraboloid", "#8e5bd0"], ["gem", "#17a2b8"], ["spring", "#7d8a96"], ["capsule", "#2bb673"], ["arrow", "#ef7d22"],
];

// jumpstart-3d: while the Ruler waits for its spot, Esc puts it down, unless something in front should have that Esc first:
// a dialog, an open menu or Simple panel, or a field being typed in (Tab's size box #dim-input, the ruler's own boxes)
export function escapeIsElsewhere(e, doc = document) {
  const t = e && e.target;
  if (t && (t.isContentEditable || (t.closest && t.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"])')))) return true;
  const shown = (n) => !n.hidden && n.getClientRects().length > 0;
  return [...doc.querySelectorAll(".modal-back, .bb-menu, #menu-theme, #menu-export, #snap-menu, #simple-more, #simple-shapes")].some(shown);
}
// jumpstart-3d: the Ruler's scale in the display unit, for an arm of L mm. mm: a tick every 5 mm, numbers every 50 mm;
// inches: a tick every quarter inch, numbers every inch. The first number on each arm carries the unit. ticks: [at (mm), length]
export function rulerMarks(L, inch) {
  const step = inch ? 25.4 / 4 : 5, major = inch ? 4 : 10, every = inch ? 25.4 : 50;
  const ticks = [], labels = [];
  for (let i = 0; i * step <= L + 1e-6; i++) ticks.push([i * step, i % major === 0 ? 6 : i % 2 === 0 ? 4 : 2]);
  for (let j = 1; j * every <= L + 1e-6; j++) labels.push([j * every, String(inch ? j : j * 50) + (j === 1 ? (inch ? " in" : " mm") : "")]);
  return { ticks, labels };
}
// jumpstart-3d: per-part colours (Multicolor) come from the OpenCascade build only. A group with an imported mesh anywhere in it
// builds on Manifold, and a full-detail (indexed) body draws with one material: either way it shows one colour. data: the body's
// built mesh, when there is one (the kernel marks such a build mesh.noMulticolor)
export function multiColorable(node, data) {
  if (!node || node.t !== "group" || (data && (data.indexed || data.noMulticolor))) return false;
  const meshy = (n) => !!n && typeof n === "object" && (n.t === "mesh" || meshy(n.src) || (n.children || []).some((c) => meshy(c.node)) || (n.mods || []).some((m) => meshy(m.tool)));
  return !meshy(node);
}

export function initBeginner(app) {
  const vp = app.vp;
  const $ = (id) => document.getElementById(id);
  const ribbon = $("ribbon");
  const shapesEl = $("shapes");
  // the tab on the panel's edge pushes the shapes panel away (like Tinkercad) and brings it back
  {
    const tab = $("shapes-tab"), KEY = "jumpstart.shapesTucked";
    tab.classList.add("bottom");
    const sync = () => { const open = !shapesEl.classList.contains("tucked"); tab.classList.toggle("closed", !open); tab.title = open ? "Hide the objects panel" : "Show the objects panel"; tab.setAttribute("aria-label", tab.title); tab.setAttribute("aria-expanded", String(open)); };
    try { if (localStorage.getItem(KEY) === "1") shapesEl.classList.add("tucked"); } catch (e) {}
    tab.addEventListener("click", () => { const tuck = !shapesEl.classList.contains("tucked"); shapesEl.classList.toggle("tucked", tuck); try { localStorage.setItem(KEY, tuck ? "1" : "0"); } catch (e) {} sync(); });
    sync();
  }
  const vpEl = $("viewport");
  const inspector = el("div", { class: "float inspector", hidden: true, id: "inspector" });
  vpEl.append(inspector);
  const rubber = el("div", { class: "rubber", hidden: true });
  vpEl.append(rubber);

  // ---------------------------------------------------------------- objects dock
  // Along the bottom, like a carousel: pick Objects or Holes, then slide through the tiles
  // (arrows page through and wrap around, the mouse wheel and a sideways drag or swipe scroll,
  // the tiles near the middle are a little bigger). Drag a tile up onto the workplane to add it;
  // click it to drop one in the middle.
  const HOLE_KINDS = ["box", "cylinder", "sphere", "cone", "pyramid", "prism", "wedge", "tube", "hemisphere", "roof", "roundroof", "star", "heart", "capsule", "arrow"];
  let dockKind = "objects";
  // the strip's categories: basic shapes, more shapes, and the ready-made objects
  const CATS = {
    objects: [["basic", "Basic shapes"], ["more", "More shapes"], ...KIT_CATS.map(([id, name]) => [id, name])],
    holes: [["basic", "Basic holes"], ["more", "More holes"]],
  };
  let dockCat = { objects: "basic", holes: "basic" };
  try { dockCat = { ...dockCat, ...JSON.parse(localStorage.getItem("jumpstart.dockCat") || "{}") }; } catch (e) {}
  // a tile's item: a basic shape is just its kind; presets and ready-made objects make their own body
  function presetItem(id, hole) {
    const it = MORE.get(id);
    return { key: id, name: it.name, html: thumbHtml(id) || shapeTile(it.kind, it.color, hole), tip: it.name,
      make: (doc, m, h) => { const b = makePrimBody(doc, it.kind, m, { hole: h, color: it.color, p: it.p }); b.name = nextName(doc, it.name + (h ? " hole" : "")); return b; } };
  }
  function kitItem(id) {
    const k = KITS.get(id);
    return { key: id, name: k.name, html: thumbHtml(id) || shapeTile("box", (k.parts.find((x) => !x[5]) || [0, 0, 0, 0, "#aaa"])[4], false), tip: k.name + " (a group of shapes: Ungroup it to change the parts)", kit: true,
      make: (doc, m, h) => makeKitBody(doc, k, m, { hole: h }) };
  }
  const nameOf = (kind) => (typeof kind === "string" ? primName(kind) : kind.name);
  const makeBody = (doc, kind, m, hole, color) => (typeof kind === "string" ? makePrimBody(doc, kind, m, { hole, color: color || undefined }) : kind.make(doc, m, hole));
  shapesEl.classList.remove("side", "right"); shapesEl.classList.add("dock");
  const help = el("div", { class: "dock-help float", id: "dock-help", hidden: true });
  vpEl.append(help);
  function renderShapes() {
    shapesEl.innerHTML = "";
    const segBtn = (k, label) => el("button", { "aria-pressed": String(dockKind === k), id: "dock-" + k, onclick: () => { if (dockKind !== k) { dockKind = k; renderShapes(); } } }, label);
    const cats = CATS[dockKind];
    if (!cats.some(([id]) => id === dockCat[dockKind])) dockCat[dockKind] = "basic";
    const cat = dockCat[dockKind];
    const catSel = el("select", { class: "dock-cat", id: "dock-cat", title: "Pick a category", "aria-label": "Category", onchange: (e) => { dockCat[dockKind] = e.target.value; try { localStorage.setItem("jumpstart.dockCat", JSON.stringify(dockCat)); } catch (er) {} renderShapes(); } },
      ...cats.map(([id, name]) => el("option", { value: id, selected: id === cat }, name)));
    const side = el("div", { class: "dock-side" },
      el("div", { class: "dock-seg", role: "group", "aria-label": "Objects or holes" }, segBtn("objects", "Objects"), segBtn("holes", "Holes")),
      el("div", { class: "dock-catrow" }, catSel,
        el("button", { class: "dock-q", id: "dock-help-btn", title: "How it works", "aria-label": "How it works", onclick: () => { help.hidden = !help.hidden; } }, "?")));
    const track = el("div", { class: "dock-track", id: "dock-track", role: "list", "data-cat": cat });
    if (dockKind === "objects") {
      if (cat === "basic") for (const [kind, color] of SHAPES) track.append(makeTile(kind, color, false, track));
      else if (cat === "more") for (const [id] of MORE_SHAPES) track.append(makeTile(presetItem(id, false), null, false, track));
      else for (const [cid, , list] of KIT_CATS) if (cid === cat) for (const [id] of list) track.append(makeTile(kitItem(id), null, false, track));
    } else if (cat === "more") for (const id of MORE_HOLES) track.append(makeTile(presetItem(id, true), null, true, track));
    else for (const kind of HOLE_KINDS) track.append(makeTile(kind, null, true, track));
    // jumpstart-3d: a preset or ready-made tile shows its drawn picture until the picture sheet arrives (loaded once, on first use)
    if (!thumbReady() && track.querySelector(".tile.kit, .tile.preset")) loadThumbs().then((ok) => { if (ok) refreshThumbs(); });
    const arrow = (dir) => el("button", { class: "dock-arrow " + (dir < 0 ? "prev" : "next"), id: dir < 0 ? "dock-prev" : "dock-next", title: dir < 0 ? "Previous" : "Next", "aria-label": dir < 0 ? "Previous" : "Next",
      html: `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="${dir < 0 ? "m10 3-5 5 5 5" : "m6 3 5 5-5 5"}"/></svg>`,
      onclick: () => page(track, dir) });
    shapesEl.append(side, arrow(-1), track, arrow(1));
    // the mouse wheel slides the strip
    track.addEventListener("wheel", (e) => { if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) { e.preventDefault(); track.scrollBy({ left: e.deltaY * 1.2 }); } }, { passive: false });
    track.addEventListener("scroll", () => carousel(track), { passive: true });
    requestAnimationFrame(() => carousel(track));
    help.innerHTML = "";
    help.append(el("div", { class: "hint", html:
      `Drag a shape onto the workplane or onto another shape (or click it to drop one in the middle). Slide the strip with the arrows, the mouse wheel, or a sideways drag. Or press <b>Sketch</b>, draw a closed shape, and press <b>E</b> to extrude it. Set shapes to <b>Hole</b>, select them together and press <b>Group</b> to cut. <br><br>
      <span class="kbd">Arrows</span> nudge by the snap step (<span class="kbd">Shift</span> ×10, <span class="kbd">Alt</span> finer) · <span class="kbd">Ctrl</span>+<span class="kbd">↑</span> lift · <span class="kbd">D</span> drop to workplane ·
      <span class="kbd">H</span> hole · <span class="kbd">S</span> solid · <span class="kbd">Ctrl+G</span> group · <span class="kbd">Ctrl+D</span> duplicate · <span class="kbd">A</span> align · <span class="kbd">M</span> mirror · <span class="kbd">L</span> <span class="kbd">R</span> <span class="kbd">C</span> sketch · <span class="kbd">Ctrl+L</span> lock · <span class="kbd">T</span> texture · <span class="kbd">?</span> all shortcuts` }),
      el("button", { class: "btn", style: { marginTop: "8px" }, onclick: () => { help.hidden = true; } }, "Got it"));
  }
  // tutorials: show the Objects or Holes strip and bring one tile into view
  function showTile(kind, hole) {
    const want = hole ? "holes" : "objects";
    // (a tutorial's tile: basic shapes, or the category of a preset or ready-made object)
    const wantCat = KITS.has(kind) ? KITS.get(kind).cat : MORE.has(kind) ? "more" : "basic";
    if (dockKind !== want || dockCat[want] !== wantCat) { dockKind = want; dockCat[want] = wantCat; renderShapes(); }
    shapesEl.classList.remove("collapsed");
    const t = shapesEl.querySelector(`.tile[data-kind="${kind}"]`);
    if (t) t.scrollIntoView({ block: "nearest", inline: "center", behavior: "auto" });
    return t;
  }
  // a page left or right; past either end it wraps around to the other
  function page(track, dir) {
    const max = track.scrollWidth - track.clientWidth;
    if (max <= 1) return;
    const step = Math.max(90, track.clientWidth * 0.75);
    let to = track.scrollLeft + dir * step;
    if (dir > 0 && track.scrollLeft >= max - 8) to = 0;
    else if (dir < 0 && track.scrollLeft <= 8) to = max;
    track.scrollTo({ left: to, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }
  // the carousel look: tiles near the middle a little bigger, those at the edges a little smaller
  let carT = 0;
  function carousel(track) {
    if (carT) return;
    carT = requestAnimationFrame(() => {
      carT = 0;
      const r = track.getBoundingClientRect(), mid = r.left + r.width / 2, half = Math.max(1, r.width / 2);
      for (const tile of track.children) {
        const b = tile.getBoundingClientRect(), d = Math.min(1, Math.abs(b.left + b.width / 2 - mid) / half);
        tile.style.setProperty("--k", (1.06 - 0.16 * d * d).toFixed(3));
      }
      const max = track.scrollWidth - track.clientWidth;
      shapesEl.classList.toggle("at-start", track.scrollLeft <= 8);
      shapesEl.classList.toggle("at-end", track.scrollLeft >= max - 8);
    });
  }
  function makeTile(kind, color, hole, track) {
    const item = typeof kind === "string" ? null : kind;
    const t = item
      ? el("div", { class: "tile" + (hole ? " hole" : "") + (item.kit ? " kit" : " preset"), "data-kind": item.key, role: "listitem button", tabindex: "0", title: `Drag to add: ${item.tip}${hole ? " (as a hole)" : ""}`, html: item.html })
      : el("div", { class: "tile" + (hole ? " hole" : ""), "data-kind": kind, role: "listitem button", tabindex: "0", title: `Drag to add a ${primName(kind).toLowerCase()}${hole ? " hole" : ""}`, html: shapeTile(kind, color || "#ccc", hole) });
    t.append(el("span", {}, nameOf(kind)));
    // jumpstart-3d: More can click the solid tile by id, even after the strip has been redrawn (presets and ready-made objects by their library id).
    if (!hole) t.id = "dock-shape-" + (item ? item.key : kind);
    t.addEventListener("click", (e) => { if (!e.isTrusted || e.detail === 0) placeAt(kind, color, hole, null); }); // a script's click() (More's search) places; a real tap already placed on pointerup
    t.addEventListener("pointerdown", (e) => tileDown(e, t, track, kind, color, hole));
    t.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); placeAt(kind, color, hole, null); } });
    t.addEventListener("focus", () => t.scrollIntoView({ block: "nearest", inline: "nearest", behavior: "smooth" }));
    return t;
  }
  // jumpstart-3d: the picture sheet arrived. Swap the drawn pictures in place (the strip keeps its scroll and focus)
  function refreshThumbs() {
    const track = shapesEl.querySelector(".dock-track");
    if (!track) return;
    for (const t of track.querySelectorAll(".tile.kit, .tile.preset")) {
      if (t.querySelector(".kthumb")) continue;
      const h = thumbHtml(t.dataset.kind);
      if (!h) continue;
      const label = t.querySelector(":scope > span");
      for (const n of [...t.childNodes]) if (n !== label) n.remove();
      t.insertAdjacentHTML("afterbegin", h);
    }
  }
  // a press on a tile: sideways slides the strip (with a fling), up drags the shape out, a click adds it
  function tileDown(e, t, track, kind, color, hole) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    try { t.setPointerCapture(e.pointerId); } catch (err) {}
    const x0 = e.clientX, y0 = e.clientY, s0 = track.scrollLeft;
    let mode = null, lastX = x0, lastT = performance.now(), vel = 0;
    const off = () => { t.removeEventListener("pointermove", mv); t.removeEventListener("pointerup", up); t.removeEventListener("pointercancel", up); };
    // dragging the shape out: grab it from the strip and drop it on the workplane
    const dragOut = (ev) => {
      off();
      if (mode === "slide") { track.classList.remove("sliding"); track.scrollLeft = s0; }
      mode = "drag";
      startPaletteDrag({ preventDefault() {}, currentTarget: t, pointerId: e.pointerId, clientX: ev ? ev.clientX : x0, clientY: ev ? ev.clientY : y0 }, kind, color, hole);
    };
    const mv = (ev) => {
      const dx = ev.clientX - x0, dy = ev.clientY - y0;
      if (!mode) {
        if (Math.hypot(dx, dy) < 6) return;
        // sideways slides the strip only when there's more of it to see; otherwise (and in any
        // direction but sideways) the shape comes with the pointer
        const scrolls = track.scrollWidth > track.clientWidth + 4;
        mode = scrolls && Math.abs(dx) > Math.abs(dy) * 1.2 ? "slide" : "drag";
        if (mode === "drag") { mode = null; dragOut(null); return; }
        track.classList.add("sliding");
      }
      // sliding, then pulled off the strip (up onto the workplane): the shape comes along
      const tr = track.getBoundingClientRect();
      if (ev.clientY < tr.top - 12 || ev.clientY > tr.bottom + 12) { dragOut(ev); return; }
      track.scrollLeft = s0 - dx;
      const now = performance.now();
      vel = 0.7 * vel + 0.3 * ((ev.clientX - lastX) / Math.max(1, now - lastT));
      lastX = ev.clientX; lastT = now;
    };
    const up = () => {
      off();
      if (!mode) { placeAt(kind, color, hole, null); return; }
      if (mode === "slide") { track.classList.remove("sliding"); if (Math.abs(vel) > 0.15) track.scrollBy({ left: -vel * 320, behavior: "smooth" }); }
    };
    t.addEventListener("pointermove", mv);
    t.addEventListener("pointerup", up);
    t.addEventListener("pointercancel", up);
  }

  // ---------------------------------------------------------------- toolbar
  function closeMenus() { document.querySelectorAll(".bb-menu").forEach((m) => { m.hidden = true; }); document.querySelectorAll(".bb-dd").forEach((t) => t.setAttribute("aria-expanded", "false")); }
  addEventListener("pointerdown", (e) => { if (!e.target.closest(".bb-menu, .bb-dd")) closeMenus(); }, true);
  // jumpstart-3d: an open toolbar menu takes Escape and nothing else happens: it closes (the focus goes back to its button), and the key goes no further,
  // so it neither deselects nor puts a waiting Ruler down (the Ruler's own Esc listener is added later, when it is armed, so this runs first).
  // A dialog in front (escapekey.js closes it), or a field being typed in (tool search, Tab's size box), keeps the Escape; the menu waits for the next one
  addEventListener("keydown", (e) => {
    const shown = (n) => !n.hidden && n.getClientRects().length > 0;
    if (e.key !== "Escape" || ![...document.querySelectorAll(".bb-menu")].some(shown) || [...document.querySelectorAll(".modal-back")].some(shown)) return;
    if (e.target && e.target.closest && e.target.closest("input, textarea, select, [contenteditable]")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    const opener = document.querySelector('.bb-dd[aria-expanded="true"]');
    closeMenus();
    if (opener) opener.focus();
  }, true);
  function renderRibbon() {
    ribbon.innerHTML = "";
    const bar = el("div", { class: "bbar" });
    // the toolbar is grouped: the everyday buttons stay out, similar tools share a dropdown
    let into = bar;
    const btn = (icon, label, title, fn, id, showLabel = false) => {
      const inMenu = into !== bar;
      const b = el("button", { class: inMenu ? "ibtn bb-mi" : "ibtn", title, id, "aria-label": label, "data-icon": icon, html: ICON[icon] || ICON.box, ...(inMenu ? { role: "menuitem" } : {}) });
      if (showLabel || inMenu) b.append(el("span", { class: "lbl" }, label));
      if (inMenu) {
        // the line under the name: what it does (the title after "Name:", short)
        let d = String(title); const ci = d.indexOf(": "); if (ci >= 0 && ci < 40) d = d.slice(ci + 2);
        d = d.replace(/\s*\([^)]*\)\s*$/, ""); d = d.charAt(0).toUpperCase() + d.slice(1);
        if (d.length > 74) d = d.slice(0, d.lastIndexOf(" ", 72)) + "…";
        b.append(el("small", { class: "bb-mi-t" }, d));
      }
      b.onclick = (e) => { if (inMenu) closeMenus(); fn(e); };
      into.append(b);
      return b;
    };
    const dd = (icon, label, id, title, build) => {
      const wrap = el("div", { class: "bb-dd-wrap" });
      const t = el("button", { class: "ibtn bb-dd", id, title, "aria-label": label, "aria-haspopup": "menu", "aria-expanded": "false", html: ICON[icon] || ICON.box });
      t.append(el("span", { class: "lbl" }, label), el("span", { class: "bb-caret", "aria-hidden": "true" }, "▾"));
      const menu = el("div", { class: "bb-menu", role: "menu", "aria-label": label, id: id + "-menu" });
      menu.hidden = true;
      t.onclick = (e) => { e.stopPropagation(); const open = menu.hidden; closeMenus(); if (open) { menu.hidden = false; t.setAttribute("aria-expanded", "true"); const r = t.getBoundingClientRect(); const w = menu.offsetWidth || 300; menu.style.left = Math.max(4, Math.min(innerWidth - w - 4, r.left)) + "px"; menu.style.top = r.bottom + 4 + "px"; menu.style.maxHeight = Math.max(200, innerHeight - r.bottom - 12) + "px"; menu.style.overflowY = "auto"; } };
      wrap.append(t);
      document.body.append(menu);
      into = menu; build(); into = bar;
      // a menu with headings (Makers) lies in two columns when there's room
      if (menu.querySelector(".rm-head")) menu.classList.add("grouped");
      bar.append(wrap);
      return t;
    };
    document.querySelectorAll(".bb-menu").forEach((m) => m.remove());
    btn("copy", "Copy", "Copy (Ctrl+C)", () => copy(), "bb-copy");
    btn("paste", "Paste", "Paste (Ctrl+V)", () => paste(), "bb-paste");
    btn("duplicate", "Duplicate", "Duplicate (Ctrl+D)", () => dup(), "bb-dup");
    btn("del", "Delete", "Delete (Del)", () => del(), "bb-del");
    bar.append(el("span", { class: "sep" }));
    // Sketch: start drawing on the workplane at once (or on the flat face picked first)
    btn("freehand", "Sketch", "Sketch: draw your own shape on the workplane (or on a flat face you clicked first) with lines, curves, freehand or ready-made shapes, then press Extrude (E) to make it 3D", () => app.advanced.createSketch({ plane: "XY", tool: "line" }), "bb-sketchnow", true);
    dd("sketch", "Draw", "bb-dd-draw", "Sketch, freehand drawing, shapes, 3D Sketch, Extrude and Views to 3D", () => {
      btn("freehand", "Freehand drawing", "Draw with your finger, pen or mouse: a rough box, circle or line becomes a clean one; anything else a smooth curve. Then Extrude (E)", () => app.advanced.createSketch({ plane: "XY", tool: "freehand" }), "bb-freehand", true);
      btn("shapes", "Sketch shapes", "Over 200 ready-made outlines (hearts, stars, animals, planes, cars, holidays…) to place and extrude", () => app.advanced.createSketch({ plane: "XY", tool: "shape" }), "bb-shapes", true);
      btn("sketch", "Sketch on…", "Draw a 2D sketch: pick the workplane, a flat face or a plane", () => app.advanced.createSketch(), "bb-sketch", true);
      btn("spline", "3D Sketch", "Draw lines in 3D on a shape, a virtual sphere or cube, or in the air", () => app.sketch3d.open(), "bb-sketch3d", true);
      btn("extrude", "Extrude", "Extrude a sketch into a shape (E)", () => app.quickExtrude(), "bb-extrude", true);
      btn("rect", "Box on face", "Draw a box right on a flat face: click a face, drag a rectangle, then set the height", () => app.advanced.faceBox(), "bb-facebox", true); // jumpstart-3d: box on face
      btn("views3d", "Views to 3D", "Views to 3D: pictures or drawings of the front, sides and top become a 3D object (type the sizes you know)", () => app.advanced.views3d(), "bb-views3d", true);
    });
    btn("import", "Import", "Import a 3D model (STL, OBJ, 3MF, GLB or STEP, or a Layerscape 3D print kit), an SVG or DXF drawing (to extrude), or a picture to trace", () => app.insertFile("any"), "bb-import", true); // jumpstart-3d: OBJ import
    bar.append(el("span", { class: "sep" }));
    btn("group", "Group", "Group (Ctrl+G): merges solids, cuts holes", () => group(), "bb-group", true);
    btn("ungroup", "Ungroup", "Ungroup (Ctrl+Shift+G)", () => ungroup(), "bb-ungroup", true);
    btn("align", "Align", "Align (A)", () => app.advanced.align(), "bb-align", true);
    btn("thread", "Fasteners", "Parts library: bolts, screws, nuts, washers, heat-set inserts, pins and tap cutters (metric and inch), with optional modeled threads", () => app.advanced.fastener(), "bb-fastener", true); // jumpstart-3d: fasteners (the JumpStart original's library in our Beginner toolbar)
    btn("gear", "Gear", "Spur gears, bevel gears and racks by module and tooth count", () => app.advanced.gear(), "bb-gear", true); // jumpstart-3d: gears
    btn("tag", "Name plate", "A tag or name plate sized to its text, with raised or cut-in letters", () => app.advanced.namePlate(), "bb-nameplate", true); // jumpstart-3d: name plates
    btn("knurl", "Knurled knob", "A knob or grip with straight V grooves all round and an optional round, hex or D bore", () => app.advanced.knurl(), "bb-knurl", true); // jumpstart-3d: knurl
    btn("spring", "Coil spring", "A compression spring of round wire, with open ends or ends cut flat", () => app.advanced.spring(), "bb-spring", true); // jumpstart-3d: spring
    dd("mirror", "Arrange", "bb-dd-arrange", "Mirror, Drop, Pattern", () => {
      btn("mirror", "Mirror", "Mirror (M): flip the selection", (e) => mirrorPopover(document.getElementById("bb-dd-arrange")), "bb-mirror", true);
      btn("drop", "Drop", "Drop to workplane (D)", () => drop(), "bb-drop", true);
      btn("pattern", "Pattern", "Make rows or circles of copies", () => app.advanced.pattern(), "bb-pattern", true);
    });
    dd("fillet", "Shape it", "bb-dd-shape", "Fillet, Router, Shell, Texture, Face pattern, Hinge, Paper honeycomb", () => {
      btn("fillet", "Fillet", "Round the edges of a shape: click edges or a face, or round all of its edges", () => app.advanced.fillet(), "bb-fillet", true);
      btn("router", "Router", "Freehand Router: draw on a shape with your finger, pen or mouse to carve a groove (ball, flat or V bit, any depth; SMART tidies your lines)", () => app.advanced.router(), "bb-router", true);
      btn("shell", "Shell", "Make a shape hollow inside with a wall you choose, or open it up like a cup or box", () => app.advanced.shell(), "bb-shell", true);
      btn("texture", "Texture", "Add a surface texture (T)", () => app.advanced.texture(), "bb-texture", true);
      btn("facePattern", "Face pattern", "Raise or cut a hexagon, diamond plate or screen mesh pattern on a face, flat or curved", () => app.advanced.facePattern(), "bb-facepat", true);
      btn("hinge", "Hinge", "Quick hinges: print-in-place, pin or living hinges, ready to put on your parts", () => app.advanced.hinge(), "bb-hinge", true);
      btn("honeycomb", "Paper honeycomb", "Paper honeycomb: make a shape look like folded tissue-paper honeycomb (a honeycomb ball, a lantern), with the cell size, paper thickness and stretch you choose", () => app.advanced.honeycomb(), "bb-honeycomb", true);
      btn("facePattern", "Lattice", "Lattice: turn a shape into honeycomb, triangles, circles or screen mesh right through it, inside a solid frame (flat or curved faces)", () => app.advanced.lattice(), "bb-lattice", true);
      btn("fillOpen", "Fill openings", "Make the openings in a flat face solid: vents, slots, holes, logos", () => app.advanced.fillOpenings(), "bb-fillopen", true); // jumpstart-3d: fill openings
      btn("shell", "Expandable", "Expandable: make a shape into rings that slide, twist or spin out, like a fidget toy, printed in one piece", () => app.openExpandable && app.openExpandable(), "bb-expand", true);
    });
    bar.append(el("span", { class: "sep" }));
    btn("holeToggle", "Hole", "Make hole (H)", () => setHole(true), "bb-hole", true);
    btn("box", "Solid", "Make solid (S)", () => setHole(false), "bb-solid", true);
    btn("lock", "Lock", "Lock or unlock (Ctrl+L)", () => toggleLock(), "bb-lock");
    const mb = btn("select", "Multi-select", "Multi-select: tap shapes to add them to the selection (same as Shift+click)", () => { multi = !multi; mb.setAttribute("aria-pressed", multi); }, "bb-multi");
    mb.setAttribute("aria-pressed", multi);
    bar.append(el("span", { class: "sep" }));
    btn("emboss", "Emboss Text", "Emboss Text: raise words on a shape, or cut them in, on a flat or curved face (pick the face, type the words, choose the font and size)", () => app.advanced.emboss(), "bb-emboss", true);
    btn("bender", "Bender", "Bender: fold a shape like sheet metal, curve it into an arc or a ring, or vacuum form a sheet over shapes (Autoform)", () => app.advanced.bender(), "bb-bender", true);
    const rb = btn("ruler", "Ruler", "Ruler: lay a ruler on the workplane; the selected shape shows how far it is from it and its sizes, and you can type new ones (click again to move the ruler)", () => rulerTool(), "bb-ruler", true);
    rb.setAttribute("aria-pressed", String(!!(ruler && ruler.on)));
    btn("measure", "Measure", "Measure sizes, distances and angles (I)", () => app.advanced.measure(), "bb-measure", true);
    // the 3D Print Sim right on the toolbar: see how it prints before printing it
    btn("printsim", "3D Print Sim", "3D Print Sim: simulate printing your design: supports, layers, strength, print time, and G-code for your printer", () => app.advanced.openPrintSim(), "bb-printsim", true);
    dd("cosforge", "Makers", "bb-dd-makers", "Apps that make whole projects, in groups: storage and cases, home and lights, toys and games, costumes, photos", () => {
      into.append(el("div", { class: "rm-head", role: "presentation" }, "Storage & cases"));
      btn("box", "Box Maker", "Bin & Box Maker: open bins with compartments, cases with drawers, tilt-out bins or doors, carousels, round drawer stacks, swivel trays and honeycomb, stacked and interlocking", () => app.advanced.openBins(), "bb-bins", true);
      btn("box", "Fitted Case", "Fitted Case Maker: a case with snug pockets shaped like the things that go in it, compartments, finger holes and a lid", () => app.advanced.fitCase(), "bb-fitcase", true);
      btn("box", "Shape Storage", "Storage from Shape: turn the selected shape into stacked bins that lock together, or a case with drawers", () => app.advanced.openStorage(), "bb-storage", true);
      into.append(el("div", { class: "rm-head", role: "presentation" }, "Home & lights"));
      btn("bulb", "Lamp Maker", "Lamp Maker: desk, table, night, floor, hanging, ceiling and clamp lamps made of parts that screw together, with shades and a Light it up view", () => app.advanced.lamp(), "bb-lamp", true);
      btn("neon", "Neon Sign", "Neon Sign Builder: glowing words, shapes and traced pictures as 3D-printed shells for LED strips, with a backing they snap into (opens in its own window)", () => app.neon.open(), "bb-neon", true);
      btn("flower", "Flower Studio", "Flower Studio: build flowers, arrangements, wreaths and miniature trees for tabletop scenery, lifelike or robotic, whole or as snap-together kits (opens in its own window)", () => app.flowers && app.flowers.open(), "bb-flowers", true);
      into.append(el("div", { class: "rm-head", role: "presentation" }, "Toys & games"));
      btn("gameboard", "Gameboard Maker", "Gameboard Maker: board games to print, with coloured tiles, words, levels, folding panels and pieces (pawns, chess, dice, a spinner, cards, pegs…)", () => app.advanced.gameboard(), "bb-gameboard", true);
      btn("puzzle", "Puzzlefier", "Puzzlefier: turn the selected object into a 3D puzzle with locking pieces, then export it as 3MF or STL", () => app.advanced.puzzle(), "bb-puzzle", true);
      btn("trophy", "Trophy Maker", "Trophy Maker: pick a topper (sports, school, science, music, stars and more), a base and a riser, write the words, add a light or a spinning topper, then add it to your design", () => app.advanced.trophy(), "bb-trophy", true);
      btn("dowel", "Dowel Forge", "Dowel Connector Forge: print connectors for dowels, rods and pipes, and build whole frames (domes, cubbies, dollhouses, towers) with a cut list, then bring the design in to edit it (opens in its own window)", () => app.dowelForge && app.dowelForge.open(), "bb-dowel", true);
      into.append(el("div", { class: "rm-head", role: "presentation" }, "Costumes"));
      btn("cosforge", "CosForge", "Design a cosplay costume on a body built from your measurements, then cut it into printable pieces (opens in its own window)", () => app.cosforge.open(), "bb-cosforge", true);
      into.append(el("div", { class: "rm-head", role: "presentation" }, "Photos")); // jumpstart-3d: Marble Run and Scan Studio stay behind More, below
      btn("layerscape", "Layerscape", "Layerscape: turn a photo into a layered, slot-together diorama or a puzzle to laser cut or 3D print (opens in its own window)", () => app.layerscape.open(), "bb-layerscape", true);
    });
    // jumpstart-3d: keep Marble Run Maker behind More.
    dd("marble", "More", "bb-dd-more", "More maker tools", () => {
      btn("marble", "Marble Run Maker", "Marble Run Maker: snap together a marble run with curves, hills, jumps, spirals and gates, race up to six marbles down it, then print it (opens in its own window)", () => app.openMarble(), "bb-marble", true);
      // jumpstart-3d: Scan Studio (the JumpStart original 3.0.8.6) is a big extra too: behind More, loaded on its first open (app.scanStudio.open())
      btn("scan", "Scan Studio", "Scan Studio: 3D scan real objects with a webcam or phone photos and the printed scan mat, or open scans from Kinect, RealSense, LiDAR apps and 3D scanners, fix them and print them (opens in its own window)", () => app.scanStudio && app.scanStudio.open(), "bb-scan", true);
    });
    bar.append(el("button", { class: "ibtn panel-toggle", onclick: () => $("shapes-tab").click() }, el("span", { class: "lbl" }, "Objects")));
    ribbon.append(bar);
    updateRibbon();
  }
  function updateRibbon() {
    const n = app.sel.length;
    const sel = app.selected();
    const set = (id, on) => { const b = $(id); if (b) b.disabled = !on; };
    set("bb-copy", n); set("bb-dup", n); set("bb-del", n); set("bb-paste", !!app.clipboard);
    set("bb-group", true); const gb = $("bb-group"); if (gb) gb.classList.toggle("dim", n < 2); set("bb-ungroup", sel.some((b) => b.node.t === "group"));
    set("bb-align", n >= 1); set("bb-lock", n);
    const lk = $("bb-lock");
    if (lk) { const all = n && app.sel.every((id) => app.isLocked(id)); lk.innerHTML = ICON[all ? "unlock" : "lock"]; lk.append(el("span", { class: "lbl" }, all ? "Unlock" : "Lock")); } set("bb-pattern", n); set("bb-fillet", true); set("bb-shell", true); set("bb-drop", n); set("bb-hole", n); set("bb-solid", n);
    renderMirror();
    if (app.face === "simple") app.simple?.sync(); // jumpstart-3d: Simple mode mirrors the ribbon's enabled states
  }

  // ---------------------------------------------------------------- operations
  function copy() { const s = app.selected(); if (s.length) { app.clipboard = clone(s); app.clipAssets = clipAssets(s, store.doc); /* jumpstart-3d */ app.toast(`Copied ${s.length} shape${s.length > 1 ? "s" : ""}`); updateRibbon(); } }
  function paste() {
    if (!app.clipboard) return;
    const g = Math.max(app.gridStep(), 1) * 5;
    const ids = [], pairs = [];
    store.update((doc) => {
      pasteAssets(doc, app.clipAssets); // jumpstart-3d
      for (const b of app.clipboard) {
        const c = clone(b);
        c.id = "b" + Math.random().toString(36).slice(2, 10);
        c.seq = ++doc.seq;
        c.m = arr(M4(c.m).premultiply(new THREE.Matrix4().makeTranslation(g, g, 0)));
        doc.bodies.push(c);
        ids.push(c.id);
        pairs.push([b.id, c.id]);
      }
      copyMakerSets(doc, pairs); // jumpstart-3d
    }, "Paste");
    app.clipboard = app.clipboard.map((b) => ({ ...b, m: arr(M4(b.m).premultiply(new THREE.Matrix4().makeTranslation(g, g, 0))) }));
    app.select(ids);
  }
  // selected shapes that aren't locked (tells the user when some are)
  function free() {
    const ids = app.sel.filter((id) => !app.isLocked(id));
    if (ids.length < app.sel.length) app.toast(ids.length ? "Locked shapes were left alone." : "That shape is locked. Unlock it first (Ctrl+L).");
    return ids;
  }
  function toggleLock() {
    if (!app.sel.length) return;
    const lock = !app.sel.every((id) => app.isLocked(id));
    setBodyProps(app.sel, { locked: lock }, lock ? "Lock" : "Unlock");
    app.toast(lock ? "Locked: it can't be moved, resized or deleted." : "Unlocked");
  }
  function dup() { if (app.sel.length) app.select(duplicateBodies(app.sel)); }
  function del() { const ids = free(); if (ids.length) { deleteBodies(ids); app.select(app.sel.filter((id) => !ids.includes(id))); } }
  async function group() {
    if (app.sel.length < 2) { app.toast(app.sel.length ? "Select one more shape to group with: Shift+click (or Ctrl+click) it, or drag a box around the shapes." : "Select the shapes to group first: drag a box around them, press Ctrl+A for all, or Shift+click (Ctrl+click) each one."); return; }
    if (app.sel.some((id) => app.isLocked(id))) { app.toast("Unlock the shapes before grouping them."); return; }
    // jumpstart-3d: stage and split the result before the single Group commit.
    const selected = app.sel.slice();
    const detail = fullMeshSummary(app, selected);
    if (detail && !window.confirm(detail + "\nGroup these shapes?")) return;
    try {
      const ids = await commitCombine(app, doc => groupBodiesInDoc(doc, selected), "Group");
      if (ids.length) app.select(ids);
    } catch (err) { app.toast(err.message, "err"); }
  }
  function ungroup() {
    const ids = [];
    for (const b of app.selected()) if (b.node.t === "group") {
      const mods = (b.node.mods || []).filter(m => !(m.t === "keeppiece" && m.sole)); // jumpstart-3d: a sole keep-piece (films dropped by Group) does not block Ungroup
      if (mods.length && !(mods.length === 1 && mods[0].t === "scale")) { app.toast(mods.some(m => m.t === "keeppiece") ? "This body keeps one piece of a group. Undo Group to restore the original shapes." : "This group has features (fillets, holes) from Advanced mode. Remove them first to ungroup.", "err"); continue; } // jumpstart-3d: split groups
      const got = ungroupBody(b.id);
      if (!got.length && mods.length) { app.toast("This group was stretched at an angle, so it can't be split back into shapes.", "err"); continue; }
      ids.push(...got);
    }
    if (ids.length) app.select(ids);
  }
  function setHole(h) { const ids = free(); if (ids.length) setBodyProps(ids, { hole: h }, h ? "Make hole" : "Make solid"); }
  function drop() {
    const ids = free();
    if (!ids.length) return;
    const before = store.doc, drops = new Set(); // jumpstart-3d: grok move. a chosen pivot goes along when every body drops the same distance
    store.update((doc) => {
      for (const id of ids) {
        const box = app.scene.bodyTightBox(id);
        if (!box) continue;
        const b = findBody(doc, id);
        drops.add(-box.min.z); // jumpstart-3d: grok move
        b.m = arr(M4(b.m).premultiply(new THREE.Matrix4().makeTranslation(0, 0, -box.min.z)));
      }
    }, "Drop to workplane");
    if (drops.size === 1 && store.doc !== before) pv.moved(before, new THREE.Vector3(0, 0, [...drops][0])); // jumpstart-3d: grok move
  }
  function selBox() {
    const box = new THREE.Box3();
    for (const id of app.sel) { const b = app.scene.bodyTightBox(id); if (b) box.union(b); }
    return box;
  }
  function closePopovers() { vpEl.querySelectorAll(".popover").forEach((p) => p.remove()); }
  function popover(anchor, title, body) {
    closePopovers();
    const r = anchor.getBoundingClientRect(), vr = vpEl.getBoundingClientRect();
    const p = el("div", { class: "float popover", style: { left: Math.max(8, Math.min(r.left - vr.left, vr.width - 240)) + "px", top: "8px", width: "230px" } },
      el("header", {}, el("h4", {}, title), el("button", { class: "xbtn", "aria-label": "Close", html: ICON.close, onclick: closePopovers })),
      el("div", { class: "body" }, body));
    vpEl.append(p);
  }
  function alignPopover(anchor) {
    if (app.sel.length < 2) return;
    const rows = ["x", "y", "z"].map((ax, i) => {
      const names = i === 2 ? ["Bottom", "Middle", "Top"] : i === 0 ? ["Left", "Center", "Right"] : ["Front", "Center", "Back"];
      return el("div", { class: "row" }, el("span", { class: "lab" }, ax.toUpperCase() + " axis"),
        el("div", { class: "seg" }, ...names.map((n, j) => el("button", { onclick: () => align(i, j) }, n))));
    });
    popover(anchor, "Align", rows);
  }
  function align(axis, mode) {
    const all = selBox();
    const target = mode === 0 ? all.min.getComponent(axis) : mode === 2 ? all.max.getComponent(axis) : (all.min.getComponent(axis) + all.max.getComponent(axis)) / 2;
    store.update((doc) => {
      for (const id of app.sel) {
        const box = app.scene.bodyTightBox(id);
        if (!box) continue;
        const cur = mode === 0 ? box.min.getComponent(axis) : mode === 2 ? box.max.getComponent(axis) : (box.min.getComponent(axis) + box.max.getComponent(axis)) / 2;
        const d = [0, 0, 0];
        d[axis] = target - cur;
        const b = findBody(doc, id);
        b.m = arr(M4(b.m).premultiply(new THREE.Matrix4().makeTranslation(...d)));
      }
    }, "Align");
  }
  // Mirror stays open as a small tool: pick shapes before or after opening it, then flip.
  var mirrorPop = null; // (var: the ribbon can refresh before this line runs)
  var mirrorState = { copy: false };
  function mirrorPopover(anchor) {
    popover(anchor || $("bb-mirror"), "Mirror", []);
    mirrorPop = vpEl.querySelector(".popover:last-child");
    mirrorPop.classList.add("mirror-pop");
    renderMirror();
  }
  function renderMirror() {
    if (!mirrorPop || !mirrorPop.isConnected) { mirrorPop = null; return; }
    const body = mirrorPop.querySelector(".body");
    body.innerHTML = "";
    const n = free().length;
    const AX = ["X  (left ↔ right)", "Y  (front ↔ back)", "Z  (top ↔ bottom)"];
    body.append(el("div", { class: "hint", style: { padding: 0, marginBottom: "6px" } }, n ? `${n} shape${n > 1 ? "s" : ""} selected. Click another to change (Shift+click adds).` : "Click a shape to mirror it (Shift+click to pick more)."));
    body.append(el("div", { class: "mirror-axes" }, ...[0, 1, 2].map((i) => el("button", { class: "btn", id: "bm-flip" + "xyz"[i], disabled: !n, onclick: () => mirror(i, mirrorState.copy) }, "Flip " + AX[i]))));
    body.append(el("label", { class: "check", style: { marginTop: "6px" } }, el("input", { type: "checkbox", id: "bm-copy", checked: mirrorState.copy, onchange: (e) => { mirrorState.copy = e.target.checked; } }), "Mirror a copy (keep the original)"));
    body.append(el("div", { class: "hint", style: { padding: 0 } }, mirrorState.copy ? "The copy is placed right next to the original, like a reflection." : "Flips the selection in place across its own center."));
  }
  function mirror(axis, copy) {
    const ids = free();
    if (!ids.length) { app.toast("Click a shape first, then pick a direction."); return; }
    const box = selBox(), c = box.getCenter(new THREE.Vector3());
    const s = [1, 1, 1];
    s[axis] = -1;
    // in place: across the selection's center; a copy: across its far side, so it sits next to it
    const at = copy ? box.max.clone() : c;
    const p = [c.x, c.y, c.z];
    p[axis] = at.getComponent(axis);
    const mat = new THREE.Matrix4().makeTranslation(...p).multiply(new THREE.Matrix4().makeScale(...s)).multiply(new THREE.Matrix4().makeTranslation(-p[0], -p[1], -p[2]));
    const name = ["left ↔ right", "front ↔ back", "top ↔ bottom"][axis];
    if (!copy) {
      transformBodies(ids, mat, "Mirror");
      app.toast(`Mirrored ${name}.` + (ids.length === 1 && looksSymmetric(ids[0], axis) ? " This shape looks the same both ways: try “Mirror a copy”." : ""));
      return;
    }
    const newIds = [], pairs = [];
    store.update((doc) => {
      for (const id of ids) {
        const b = findBody(doc, id);
        if (!b) continue;
        const cpy = clone(b);
        cpy.id = uid("b");
        cpy.seq = nextSeq(doc);
        cpy.name = nextName(doc, b.name.replace(/\s\d+$/, ""));
        cpy.m = arr(M4(b.m).premultiply(mat));
        doc.bodies.push(cpy);
        newIds.push(cpy.id);
        pairs.push([id, cpy.id]);
      }
      copyMakerSets(doc, pairs); // jumpstart-3d
    }, "Mirror copy");
    app.select(newIds);
    app.toast(`Made a mirrored copy (${name}).`);
  }
  // a plain box, cylinder, sphere… looks unchanged when flipped across its own center
  function looksSymmetric(id, axis) {
    const b = findBody(store.doc, id);
    if (!b || b.node.t !== "prim") return false;
    const k = b.node.kind;
    return ["box", "cylinder", "sphere", "torus", "tube", "capsule", "prism", "gem", "paraboloid"].includes(k) || (axis !== 2 && ["cone", "pyramid", "hemisphere"].includes(k));
  }
  function nudge(dx, dy, dz) {
    const ids = free();
    if (!ids.length) return;
    const before = store.doc; // jumpstart-3d: grok move. a chosen pivot goes with the nudged bodies
    // jumpstart-3d: move step. each moved coordinate lands on a clean number (0.01 mm for mm steps), not 0.30000000000000004
    const clean = (v, step) => { const q = Math.abs(step * 100 - Math.round(step * 100)) < 1e-6 ? 0.01 : 1e-6; return Math.round(v / q) * q; };
    const step = Math.max(Math.abs(dx), Math.abs(dy), Math.abs(dz));
    store.update((doc) => { for (const id of ids) { const b = findBody(doc, id); if (!b) continue; const m = b.m.slice(); [dx, dy, dz].forEach((d, i) => { if (d) m[12 + i] = +clean(m[12 + i] + d, step).toFixed(6) || 0; }); b.m = m; } }, "Nudge");
    pv.moved(before, new THREE.Vector3(dx, dy, dz)); // jumpstart-3d: grok move
  }

  // ---------------------------------------------------------------- placing shapes
  function placement(e, kind, ignoreId) {
    const g = app.gridStep() || 0;
    const hit = e && app.faceSnap && !e.altKey ? app.scene.pickFace(e, (b) => b.id !== ignoreId && !b.hole) : null; // jumpstart-3d: face snap. the Faces switch and Alt skip the face
    if (hit) {
      const n = hit.normal;
      if (n.z > 0.999) {
        return new THREE.Matrix4().makeTranslation(round(hit.point.x, g), round(hit.point.y, g), hit.point.z);
      }
      return frameOnFace(hit.point, n);
    }
    const p = e ? vp.rayPlane(e, new THREE.Plane(new THREE.Vector3(0, 0, 1), 0)) : null;
    if (!p) return null;
    return new THREE.Matrix4().makeTranslation(round(p.x, g), round(p.y, g), 0);
  }
  function placeAt(kind, color, hole, mat) {
    let id;
    const clicked = !mat; // jumpstart-3d: grok move. only reposition clicks on a shape tile
    store.update((doc) => {
      if (!mat) {
        // find a free spot near the view center
        const t = vp.view.target;
        mat = new THREE.Matrix4().makeTranslation(round(t.x, 10), round(t.y, 10), 0);
      }
      const b = makeBody(doc, kind, arr(mat), hole, color); // jumpstart-3d: a basic shape (makePrimBody), a preset or a ready-made object (the JumpStart original 3.0.8.5's makeBody)
      // jumpstart-3d: grok move. put a clicked solid beside visible bodies when its default spot is occupied
      if (clicked && !hole && !(app.tutorials && app.tutorials.current)) {
        // jumpstart-3d: a shape's box in its own frame: a plain shape stands on z = 0 around its middle; a ready-made object
        // (the JumpStart original 3.0.8.5, a multicolor group) is the box of its parts. null when it cannot be told yet.
        const localBox = (node, depth = 0) => {
          if (node.t === "prim" && node.p) {
            const [w, d, h] = node.kind === "text" ? [0.9 * node.p.size * String(node.p.text || "").length, node.p.size, node.p.h] : [node.p.w, node.p.d, node.p.h];
            if (![w, d, h].every((v) => isFinite(v) && v > 0)) return null;
            return new THREE.Box3(new THREE.Vector3(-w / 2, -d / 2, 0), new THREE.Vector3(w / 2, d / 2, h));
          }
          if (node.t !== "group" || depth > 4 || !Array.isArray(node.children)) return null;
          const box = new THREE.Box3();
          for (const c of node.children) {
            if (c.hole) continue;
            const cb = localBox(c.node || {}, depth + 1);
            if (cb) box.union(cb.applyMatrix4(M4(c.m)));
          }
          return box.isEmpty() ? null : box;
        };
        // (besideSpot wants a size about the origin: the widest reach either side)
        const sizeOf = (node) => { const bx = localBox(node); return bx && [2 * Math.max(-bx.min.x, bx.max.x), 2 * Math.max(-bx.min.y, bx.max.y), bx.max.z]; };
        const boxes = [];
        for (const other of doc.bodies) {
          if (other.hidden) continue;
          let box = app.scene.bodyTightBox(other.id);
          if (!box && (other.node.t === "prim" || other.kit)) { // jumpstart-3d: a ready-made object placed a moment ago may not be built yet
            const lb = localBox(other.node);
            box = lb ? lb.applyMatrix4(M4(other.m)) : null;
          }
          if (box && !box.isEmpty()) boxes.push({ min: box.min.toArray(), max: box.max.toArray() });
        }
        const size = sizeOf(b.node);
        const spot = size && besideSpot(size, [mat.elements[12], mat.elements[13]], boxes, plateDims(getPlatePref().printer));
        if (spot) b.m = arr(new THREE.Matrix4().makeTranslation(spot[0], spot[1], 0));
      }
      doc.bodies.push(b);
      id = b.id;
    }, "Add " + nameOf(kind).toLowerCase());
    app.select([id]);
    tuckPanel();
  }
  function tuckPanel() { if (window.matchMedia("(max-width: 860px)").matches) shapesEl.classList.add("collapsed"); }
  function startPaletteDrag(e, kind, color, hole) {
    e.preventDefault();
    const tileEl = e.currentTarget;
    tileEl.setPointerCapture(e.pointerId);
    let body = null;
    let over = false;
    const start = [e.clientX, e.clientY];
    const onMove = (ev) => {
      const r = vp.canvas.getBoundingClientRect();
      over = ev.clientX >= r.left && ev.clientX <= r.right && ev.clientY >= r.top && ev.clientY <= r.bottom;
      if (!over) { if (body) store.setPreview(null); return; }
      const mat = placement(ev, kind, body && body.id);
      if (!mat) return;
      if (!body) body = makeBody(store.doc, kind, arr(mat), hole, color);
      body.m = arr(mat);
      store.setPreview((doc) => { doc.seq = Math.max(doc.seq, body.seq); doc.bodies.push(clone(body)); });
      app.sel = [body.id];
      app.scene.setSelected(app.sel);
    };
    const onUp = (ev) => {
      tileEl.removeEventListener("pointermove", onMove);
      tileEl.removeEventListener("pointerup", onUp);
      tileEl.removeEventListener("pointercancel", onUp);
      const moved = Math.hypot(ev.clientX - start[0], ev.clientY - start[1]) > 4;
      if (!moved) { store.setPreview(null); placeAt(kind, color, hole, null); return; }
      if (over && body) {
        store.commitPreview("Add " + nameOf(kind).toLowerCase());
        app.select([body.id]);
        tuckPanel();
      } else {
        store.setPreview(null);
        app.select([]);
      }
    };
    tileEl.addEventListener("pointermove", onMove);
    tileEl.addEventListener("pointerup", onUp);
    tileEl.addEventListener("pointercancel", onUp);
  }

  // ---------------------------------------------------------------- handles
  const H = new THREE.Group();
  vp.overlay.add(H);
  const whiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x18202a });
  const hotMat = new THREE.MeshBasicMaterial({ color: 0xe8a317 });
  const handleGeo = new THREE.BoxGeometry(1, 1, 1);
  const handleEdge = new THREE.EdgesGeometry(handleGeo);
  function mkHandle(type, data = {}) {
    const m = new THREE.Mesh(handleGeo, type === "lift" ? darkMat : whiteMat);
    if (type === "lift") m.geometry = new THREE.ConeGeometry(0.5, 1.2, 20).rotateX(Math.PI / 2);
    const outline = new THREE.LineSegments(type === "lift" ? new THREE.EdgesGeometry(m.geometry) : handleEdge, new THREE.LineBasicMaterial({ color: 0x18202a }));
    m.add(outline);
    m.userData.handle = { type, ...data };
    H.add(m);
    return m;
  }
  const footprint = [];
  for (const sx of [-1, 0, 1]) for (const sy of [-1, 0, 1]) if (sx || sy) footprint.push(mkHandle("size", { sx, sy }));
  const topHandle = mkHandle("height");
  const lift = mkHandle("lift");
  // rotation arcs
  const rotHandles = ["z", "x", "y"].map((ax) => {
    const geo = new THREE.TorusGeometry(1, 0.022, 6, 32, Math.PI / 2.6);
    const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: ax === "z" ? 0x1f4fa8 : ax === "x" ? 0xb8352a : 0x2f8a4c }));
    m.userData.handle = { type: "rot", axis: ax };
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 10), m.material);
    tip.position.set(Math.cos(Math.PI / 2.6), Math.sin(Math.PI / 2.6), 0);
    tip.rotation.z = Math.PI / 2.6;
    m.add(tip);
    H.add(m);
    return m;
  });
  const fb = turnFeedback(vp); // jumpstart-3d: pivot. the dashed ring and the angle pill while turning (they replace the solid ring and the readout in the middle)
  const pv = app.pivot; // jumpstart-3d: pivot
  let pivFields = null; // the Pivot X/Y/Z boxes in the inspector, kept in step with the dot every frame
  const dimLabels = { w: vp.addLabel(), d: vp.addLabel(), h: vp.addLabel(), z: vp.addLabel() };
  // ---------------------------------------------------------------- Tab: type sizes on the shape (like Tinkercad)
  const DIMS = ["w", "d", "h", "z"], DIM_NAME = { w: "Width", d: "Depth", h: "Height", z: "Lift" };
  let dimEdit = null; // { id, i, input }
  function dimValue(f, k) {
    if (k === "z") { const box = app.scene.bodyTightBox(f.body.id); return box ? box.min.z : 0; }
    const i = { w: "x", d: "y", h: "z" }[k];
    return f.max[i] - f.min[i];
  }
  function dimKeys(f) { return f.prim === "torus" ? ["w", "z"] : DIMS; }
  function startDimEdit(back) {
    const f = selFrame();
    if (!f) return false;
    const keys = dimKeys(f);
    if (!dimEdit || dimEdit.id !== f.body.id) {
      closeDimEdit();
      const input = el("input", { class: "dim-input", id: "dim-input", inputmode: "decimal", "aria-label": "Size" });
      vp.labels.append(input);
      dimEdit = { id: f.body.id, i: back ? keys.length - 1 : 0, input, keys };
      input.addEventListener("keydown", (e) => {
        e.stopPropagation();
        if (e.key === "Tab") { e.preventDefault(); commitDim(); moveDim(e.shiftKey ? -1 : 1); }
        else if (e.key === "Enter") { e.preventDefault(); commitDim(); closeDimEdit(); }
        else if (e.key === "Escape") { e.preventDefault(); closeDimEdit(); }
      });
      // (only for this box: an old box's late blur must not close a newly opened one)
      input.addEventListener("blur", () => setTimeout(() => { if (dimEdit && dimEdit.input === input && document.activeElement !== input) { commitDim(); closeDimEdit(); } }, 0));
    } else moveDim(back ? -1 : 1);
    showDim();
    return true;
  }
  function moveDim(step) {
    if (!dimEdit) return;
    const n = dimEdit.keys.length;
    dimEdit.i = (dimEdit.i + step + n) % n;
    showDim();
  }
  function showDim() {
    const f = selFrame();
    if (!f || !dimEdit) return closeDimEdit();
    const k = dimEdit.keys[dimEdit.i];
    dimEdit.input.value = showLen(dimValue(f, k), 3);
    dimEdit.input.title = DIM_NAME[k] + " (Tab: next, Shift+Tab: back, Enter: done, Esc: cancel)";
    dimEdit.input.dataset.dim = DIM_NAME[k];
    dimEdit.orig = dimEdit.input.value;
    vp.request();
    setTimeout(() => { if (dimEdit) { dimEdit.input.focus(); dimEdit.input.select(); } }, 0);
  }
  function commitDim() {
    if (!dimEdit) return;
    const raw = dimEdit.input.value;
    if (raw === dimEdit.orig) return;
    const v = parseLen(raw);
    const f = selFrame();
    if (!f || !isFinite(v)) return;
    setDimTo(f, dimEdit.keys[dimEdit.i], v);
    dimEdit.orig = showLen(v, 3);
  }
  // one size (w, d, h) or the lift (z) of the selected shape, typed (the JumpStart original 3.0.8.5: Tab's boxes and the Ruler share it)
  function setDimTo(f, k, v) {
    const cur = dimValue(f, k);
    if (!isFinite(v) || Math.abs(v - cur) < 1e-9) return;
    if (k === "z") { const before = store.doc; transformBodies([f.body.id], new THREE.Matrix4().makeTranslation(0, 0, v - cur), "Lift"); pv.moved(before, new THREE.Vector3(0, 0, v - cur)); return; } // jumpstart-3d: grok move. a chosen pivot goes along
    if (v <= 0) return;
    if (f.prim === true && f.body.node.kind !== "text" && f.body.node.p[k] !== undefined) updatePrim(f.body.id, { [k]: v }, "Resize");
    else if (f.prim === "torus") updatePrim(f.body.id, { w: v }, "Resize");
    else {
      const v0 = app.scene.views.get(f.body.id);
      const bb = v0 && v0.data && (v0.data.kbbox || v0.data.bbox);
      if (!bb) return;
      const kk = [1, 1, 1]; kk[{ w: 0, d: 1, h: 2 }[k]] = v / (cur || 1);
      scaleBody(f.body.id, kk, bb);
    }
  }
  function closeDimEdit() {
    if (!dimEdit) return;
    const inp = dimEdit.input;
    dimEdit = null;
    inp.remove();
    vp.request();
    vp.canvas.focus();
  }
  Object.values(dimLabels).forEach((l) => (l.hidden = true));
  const errLabels = new Map();

  function selFrame() {
    // frame for handles: the body's own frame when it has one, else world
    if (app.sel.length !== 1) return null;
    const b = findBody(store.view, app.sel[0]);
    const v = app.scene.views.get(app.sel[0]);
    if (!b || !v || !v.data || b.locked) return null;
    const m = M4(b.m);
    const s = new THREE.Vector3();
    m.decompose(new THREE.Vector3(), new THREE.Quaternion(), s);
    if (Math.abs(Math.abs(s.x) - 1) > 1e-6 || Math.abs(Math.abs(s.y) - 1) > 1e-6 || Math.abs(Math.abs(s.z) - 1) > 1e-6) return null;
    const bb = v.data.kbbox || v.data.bbox;
    let min = new THREE.Vector3(...bb.min), max = new THREE.Vector3(...bb.max);
    // during a resize drag, show handles on the live box
    if (drag && (drag.kind === "size" || drag.kind === "height") && drag.live) { min = drag.live.min; max = drag.live.max; }
    // plain primitives resize through their parameters; everything else gets a Scale feature
    const plain = b.node.t === "prim" && !(b.node.mods && b.node.mods.length);
    const prim = plain ? (b.node.kind === "torus" ? "torus" : true) : "scale";
    return { body: b, m, min, max, prim };
  }
  function updateHandles() {
    const adv = app.mode === "advanced";
    const f = !app.command && !app.sketcher.active ? selFrame() : null;
    H.visible = !!f;
    for (const l of Object.values(dimLabels)) l.hidden = true;
    if (dimEdit && (!f || f.body.id !== dimEdit.id)) setTimeout(closeDimEdit, 0);
    if (!f) { pv.dot.show(null, "beginner"); return; } // jumpstart-3d: pivot
    const { m, min, max } = f;
    const hs = vp.touchMode ? 1.8 : 1; // bigger handles for fingers
    const cx = (min.x + max.x) / 2, cy = (min.y + max.y) / 2;
    const W = (p) => p.applyMatrix4(m);
    for (const h of footprint) {
      const { sx, sy } = h.userData.handle;
      const local = new THREE.Vector3(sx < 0 ? min.x : sx > 0 ? max.x : cx, sy < 0 ? min.y : sy > 0 ? max.y : cy, min.z);
      h.position.copy(W(local));
      const ps = vp.pixelSize(h.position);
      h.scale.setScalar(ps * (sx && sy ? 9 : 7) * hs);
      h.quaternion.setFromRotationMatrix(m);
      h.visible = !!f.prim && (f.prim !== "torus" || (sx && sy));
      h.material = hot === h ? hotMat : whiteMat;
    }
    topHandle.position.copy(W(new THREE.Vector3(cx, cy, max.z)));
    topHandle.scale.setScalar(vp.pixelSize(topHandle.position) * 8 * hs);
    topHandle.quaternion.setFromRotationMatrix(m);
    topHandle.visible = !!f.prim && f.prim !== "torus";
    topHandle.material = hot === topHandle ? hotMat : whiteMat;
    // the lift cone always sits above the object's highest point and points straight up (it lifts
    // straight up, even when the object is turned on its side)
    const up = new THREE.Vector3(0, 0, 1);
    const lb = new THREE.Box3();
    for (const x of [min.x, max.x]) for (const y of [min.y, max.y]) for (const z of [min.z, max.z]) lb.expandByPoint(W(new THREE.Vector3(x, y, z)));
    const topW = new THREE.Vector3((lb.min.x + lb.max.x) / 2, (lb.min.y + lb.max.y) / 2, lb.max.z);
    const ps = vp.pixelSize(topW);
    lift.position.copy(topW).addScaledVector(up, ps * 28);
    lift.scale.setScalar(ps * 12 * hs);
    lift.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), up);
    lift.material = hot === lift ? hotMat : darkMat;
    lift.visible = !adv; // Advanced has its own Move tool
    // rotation arcs around the world-space box
    const wb = app.scene.bodyTightBox(f.body.id) || new THREE.Box3(min, max);
    const c = pv.get([f.body.id]) || wb.getCenter(new THREE.Vector3()); // jumpstart-3d: pivot. the arcs are drawn round the pivot (the middle unless it was moved)
    pv.dot.show(app.mode === "beginner" ? c : null, "beginner");
    if (pivFields && pivFields.root.isConnected) pivFields.sync();
    const size = wb.getSize(new THREE.Vector3());
    const R = Math.max(size.x, size.y) / 2 + ps * 26;
    const cam = vp.camera.position;
    rotHandles.forEach((h) => {
      const ax = h.userData.handle.axis;
      const r = ax === "z" ? R : Math.max(size.z, ax === "x" ? size.y : size.x) / 2 + ps * 26;
      h.scale.setScalar(r);
      h.position.copy(c);
      // orient arc toward the camera side
      const toCam = new THREE.Vector3().subVectors(cam, c);
      if (ax === "z") { h.rotation.set(0, 0, Math.atan2(toCam.y, toCam.x) - Math.PI / 4.8); } // jumpstart-3d: pivot. no longer down at the bottom plane
      else if (ax === "x") { h.rotation.set(0, Math.PI / 2, 0); h.rotateZ(Math.atan2(toCam.z, -toCam.y) - Math.PI / 4.8 + Math.PI); }
      else { h.rotation.set(Math.PI / 2, 0, 0); h.rotateZ(Math.atan2(toCam.z, toCam.x) - Math.PI / 4.8); }
      h.material.opacity = 1;
      h.visible = !adv && (!drag || (drag.kind === "rot" && drag.axis === ax));
      h.scale.multiplyScalar(hot === h ? 1.02 : 1);
    });
    // dimension labels while hovering or dragging a size handle
    const editing = dimEdit && dimEdit.id === f.body.id;
    if (editing || (drag ? drag.kind === "size" || drag.kind === "height" : hot && /size|height/.test(hot.userData.handle.type))) {
      const cur = editing ? dimEdit.keys[dimEdit.i] : null;
      const lab = (k, l, v, pos) => {
        const s = vp.project(W(pos));
        if (cur === k) { const inp = dimEdit.input; inp.style.transform = `translate(${s[0]}px, ${s[1]}px) translate(-50%,-50%)`; return; }
        l.hidden = false; l.textContent = showLen(v, 2); l.style.transform = `translate(${s[0]}px, ${s[1]}px) translate(-50%,-50%)`;
      };
      lab("w", dimLabels.w, max.x - min.x, new THREE.Vector3(cx, min.y - ps * 18, min.z));
      if (f.prim !== "torus") lab("d", dimLabels.d, max.y - min.y, new THREE.Vector3(max.x + ps * 18, cy, min.z));
      if (f.prim !== "torus") lab("h", dimLabels.h, max.z - min.z, new THREE.Vector3(max.x, min.y, (min.z + max.z) / 2));
      if (editing) {
        const wz = W(new THREE.Vector3(min.x, min.y, min.z)).z;
        const pz = W(new THREE.Vector3(min.x - ps * 22, min.y - ps * 22, min.z));
        lab("z", dimLabels.z, dimValue(f, "z"), pz.clone().applyMatrix4(m.clone().invert()));
        dimLabels.z.textContent = "↑ " + showLen(wz, 2);
      }
    }
  }
  vp.afterRender.add(updateHandles);
  vp.labelFns.add(() => {
    // error badges on bodies that failed to rebuild
    const seen = new Set();
    if (app.mode === "beginner") for (const [id, msg] of app.scene.errors) {
      const box = app.scene.bodyTightBox(id);
      if (!box || !findBody(store.view, id)) continue;
      let l = errLabels.get(id);
      if (!l) { l = vp.addLabel("err"); errLabels.set(id, l); }
      const s = vp.project(box.getCenter(new THREE.Vector3()));
      l.textContent = msg;
      l.style.transform = `translate(${s[0]}px, ${s[1]}px) translate(-50%,-50%)`;
      seen.add(id);
    }
    for (const [id, l] of errLabels) if (!seen.has(id)) { l.remove(); errLabels.delete(id); }
  });

  function pickHandle(e) {
    if (!H.visible || vp.tapping) return null; // jumpstart-3d: rotation access. a finger's tap (replayed by the viewport) is a click on what is under it, not on a handle
    vp.ray(e);
    const objs = [...footprint, topHandle, lift, ...rotHandles].filter((o) => o.visible);
    const hits = vp.raycaster.intersectObjects(objs, true);
    let o = hits.length ? hits[0].object : null;
    while (o && !o.userData.handle) o = o.parent;
    // jumpstart-3d: rotation access. A finger is wider than a thin arc: pick the arc drawn nearest the touch (44 px zone)
    if (vp.touchMode && !(o && o.userData.handle.type !== "rot")) {
      const arc = nearestArc(vp, e, rotHandles.filter((h) => h.visible).map((h) => ({ key: h, pts: arcPoints(h, 1, Math.PI / 2.6, 16) })));
      if (arc) return arc;
    }
    return o;
  }

  // ---------------------------------------------------------------- pointer interaction
  let drag = null;
  // jumpstart-3d: grok move. keep Move armed and report pivot drags
  let armed = false, pivotDragging = false, dotTooltip = false;
  function startPivot(e) {
    const pg = pv.dotDown(e, "beginner");
    if (!pg) { drag = null; return false; }
    pivotDragging = true;
    vp.canvas.style.cursor = "grabbing";
    const stopEsc = onEscape(() => handler.cancel());
    const end = (cancel) => { stopEsc(); pivotDragging = false; cancel ? pg.cancel() : pg.finish(); vp.canvas.style.cursor = ""; app.status(); };
    drag = { kind: "pivot", moved: pg.moved, move: pg.move, up: () => end(false), restore: () => end(true) };
    app.status();
    return true;
  }
  // Escape during one of our presses or moves: shapes back, selection kept; when Move is armed it also stops Move
  function escMove() { if (drag && drag.armed) api.armMove(false); else handler.cancel(); }
  function makeMove(e, ids, z, isArmed = false) {
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -z), start = vp.rayPlane(e, plane);
    if (!ids.length || !start) return null;
    const stopEsc = onEscape(escMove); // Escape puts the shapes back and keeps the selection
    return { kind: "move", plane, start, ids, moved: false, base: new Map(ids.map((id) => [id, findBody(store.doc, id).m])), boxes: new Map(ids.map((id) => [id, app.scene.boxWithMatrix(id, M4(findBody(store.doc, id).m))])), box0: faceBox(app, ids, store.doc), stopEsc, restore: stopEsc, ...(isArmed ? { armed: true } : {}) };
  }
  function dotTitle(on) {
    if (on === dotTooltip) return;
    dotTooltip = on;
    if (on) vp.canvas.title = "Alt-drag to move the pivot (on a touch screen: press and hold)"; else vp.canvas.removeAttribute("title");
  }
  // a Bin & Box Maker set (its cases, drawers, bins, doors and lid) is picked and moved together
  function setOf(id) {
    const b = findBody(store.doc, id); if (!b) return [id];
    const main = b.bin ? b : findBody(store.doc, b.binPart || b.binLid);
    if (!main || !main.bin) return [id];
    const ids = [main.id, ...Object.values(main.bin.ids || {}), ...(main.bin.lidId ? [main.bin.lidId] : [])];
    return [...new Set(ids)].filter((x) => findBody(store.doc, x));
  }
  // jumpstart-3d: move step. while a shape or the lift handle is moving, say by how much and with which snap step
  function moveHint() {
    if (!drag || !((drag.kind === "move" && drag.moved && (drag.delta || drag.turned)) || (drag.kind === "lift" && drag.dz != null))) return "";
    const alt = IS_MAC ? "⌥" : "Alt", u = getUnit() === "in" ? " in" : " mm", sg = (v) => (v > 0 ? "+" : "") + showLen(v) + u;
    const opt = [...$("snap").options].find((o) => o.value === app.snapSize());
    const snap = drag.free ? "Snap off (" + alt + " held)" : app.gridStep() ? "Snap " + (opt ? opt.textContent : showLen(app.gridStep()) + u) : "Snap off (free)";
    const tail = drag.kind === "lift" || drag.free ? "" : " · hold " + alt + " for free movement";
    if (drag.kind === "move" && drag.turned) return "Standing on a face · hold " + alt + " to ignore faces"; // jumpstart-3d: face snap
    return (drag.kind === "lift" ? "Lifting Z " + sg(drag.dz) : "Moving X " + sg(drag.delta.x) + ", Y " + sg(drag.delta.y) + (drag.delta.z ? ", Z " + sg(drag.delta.z) : "")) + " · " + snap + tail;
  }
  let hot = null;
  let multi = false;

  // ---------------------------------------------------------------- Ruler (like Tinkercad's)
  // Click Ruler, then the workplane: an L-shaped ruler lies there. The selected shape then shows
  // how far it is from the ruler (to its edges, or to its middle: the ⇄ button at the ruler's
  // corner switches) and its width, depth and height; type in any of them to move or resize it.
  // Click Ruler again to move the ruler; × at its corner takes it away.
  var ruler = { on: false, // (var: the toolbar can be drawn before this line runs)
    placing: false, o: new THREE.Vector3(), mid: false, g: new THREE.Group(), lines: new THREE.Group(), sig: "", nums: [], inputs: {}, corner: null };
  ruler.g.renderOrder = 9;
  vp.overlay.add(ruler.g, ruler.lines);
  function rulerTool() {
    if (ruler.placing) { stopPlacing(); return; }
    ruler.placing = true;
    // jumpstart-3d: Esc puts the Ruler down without placing it, but a dialog, menu or field opened meanwhile gets its Esc first
    const esc = (ev) => { if (ev.key === "Escape" && !escapeIsElsewhere(ev)) { ev.stopPropagation(); ev.preventDefault(); stopPlacing(); } };
    window.addEventListener("keydown", esc, true);
    ruler.stopEsc = () => window.removeEventListener("keydown", esc, true);
    vp.canvas.style.cursor = "crosshair";
    app.toast(ruler.on ? "Click the workplane where the ruler should move to." : "Click the workplane where the ruler's corner goes.");
    const b = $("bb-ruler"); if (b) b.setAttribute("aria-pressed", "true");
  }
  function placeRuler(e) {
    const g = app.gridStep() || 0;
    const p = vp.rayPlane(e, new THREE.Plane(new THREE.Vector3(0, 0, 1), 0));
    if (!p) return false;
    ruler.o.set(round(p.x, g), round(p.y, g), 0);
    ruler.on = true; ruler.sig = "";
    stopPlacing(); // jumpstart-3d: also releases Esc
    vp.request();
    return true;
  }
  // jumpstart-3d: stop waiting for the ruler's spot (a second Ruler click, Esc, another tool opening, or leaving Beginner); the button shows whether a ruler is down
  function stopPlacing() {
    if (ruler.stopEsc) { ruler.stopEsc(); ruler.stopEsc = null; }
    if (!ruler.placing) return;
    ruler.placing = false;
    if (vp.canvas.style.cursor === "crosshair") vp.canvas.style.cursor = "default";
    const b = $("bb-ruler"); if (b) b.setAttribute("aria-pressed", String(ruler.on));
  }
  function removeRuler() {
    stopPlacing(); // jumpstart-3d
    ruler.on = false; ruler.sig = "";
    clearRuler();
    const b = $("bb-ruler"); if (b) b.setAttribute("aria-pressed", "false");
    vp.request();
  }
  function clearRuler() {
    for (const grp of [ruler.g, ruler.lines]) for (const c of [...grp.children]) { grp.remove(c); c.geometry && c.geometry.dispose(); }
    ruler.nums.forEach((l) => (l.hidden = true));
    Object.values(ruler.inputs).forEach((i) => (i.hidden = true));
    if (ruler.corner) ruler.corner.hidden = true;
  }
  const RMAT = { band: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.72, depthWrite: false, side: THREE.DoubleSide }), edge: new THREE.LineBasicMaterial({ color: 0x1f4fa8, transparent: true, depthTest: false }), tick: new THREE.LineBasicMaterial({ color: 0x18202a, transparent: true, opacity: 0.8, depthTest: false }), dim: new THREE.LineBasicMaterial({ color: 0x1f4fa8, transparent: true, depthTest: false }) };
  function segs(pts, mat, into) { const g = new THREE.BufferGeometry().setFromPoints(pts); const l = new THREE.LineSegments(g, mat); l.renderOrder = 10; into.add(l); }
  function rulerInput(key, title) {
    let inp = ruler.inputs[key];
    if (inp) return inp;
    inp = el("input", { class: "dim-input ruler-in", id: "ruler-" + key, inputmode: "decimal", title, "aria-label": title });
    inp.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") { e.preventDefault(); inp.blur(); } else if (e.key === "Escape") { inp.dataset.cancel = "1"; inp.blur(); } });
    inp.addEventListener("focus", () => { inp.dataset.orig = inp.value; setTimeout(() => inp.select(), 0); });
    inp.addEventListener("blur", () => { if (inp.dataset.cancel) { delete inp.dataset.cancel; inp.value = inp.dataset.orig; return; } if (inp.value !== inp.dataset.orig) rulerCommit(key, parseLen(inp.value)); });
    vp.labels.append(inp);
    ruler.inputs[key] = inp;
    return inp;
  }
  function rulerCommit(key, v) {
    if (!isFinite(v) || app.sel.length !== 1) return;
    const id = app.sel[0];
    if (app.isLocked(id)) { app.toast("That shape is locked. Unlock it first (Ctrl+L)."); return; }
    const wb = app.scene.bodyTightBox(id);
    if (!wb) return;
    const c = wb.getCenter(new THREE.Vector3());
    // jumpstart-3d: grok move. a chosen pivot goes along with a typed move; an unchanged number adds no undo step
    const moveBy = (d, label) => { if (Math.hypot(...d) < 1e-9) return; const before = store.doc; transformBodies([id], new THREE.Matrix4().makeTranslation(...d), label); pv.moved(before, new THREE.Vector3(...d)); };
    if (key === "x" || key === "y") {
      const i = key === "x" ? 0 : 1, at = ruler.mid ? c.getComponent(i) : wb.min.getComponent(i);
      const d = [0, 0, 0]; d[i] = v - (at - ruler.o.getComponent(i));
      moveBy(d, "Move"); // jumpstart-3d
    } else if (key === "z") moveBy([0, 0, v - wb.min.z], "Lift"); // jumpstart-3d
    else { const f = selFrame(); if (f) setDimTo(f, key, v); }
  }
  function updateRuler() {
    if (ruler.placing && (app.mode !== "beginner" || app.command || app.sketcher.active)) stopPlacing(); // jumpstart-3d: another tool took the view: do not keep Esc or the crosshair
    if (!ruler.on || app.mode !== "beginner") { if (ruler.sig) { ruler.sig = ""; clearRuler(); } return; }
    const o = ruler.o, one = app.sel.length === 1 ? app.sel[0] : null;
    const wb = one ? app.scene.bodyTightBox(one) : null;
    // the ruler reaches a little past the selected shape (at least 100 mm)
    const len = (a) => Math.max(100, Math.ceil(((a || 0) + 20) / 10) * 10);
    const Lx = len(wb ? wb.max.x - o.x : 0), Ly = len(wb ? wb.max.y - o.y : 0);
    const inch = isInch(), marks = { x: rulerMarks(Lx, inch), y: rulerMarks(Ly, inch) }; // jumpstart-3d: the scale in the display unit
    const sig = [o.x, o.y, Lx, Ly, getUnit()].join(); // jumpstart-3d: a unit change redraws it
    if (sig !== ruler.sig) {
      ruler.sig = sig;
      clearRuler();
      const B = 8; // the ruler's width
      const band = new THREE.Shape([new THREE.Vector2(-B, -B), new THREE.Vector2(Lx, -B), new THREE.Vector2(Lx, 0), new THREE.Vector2(0, 0), new THREE.Vector2(0, Ly), new THREE.Vector2(-B, Ly)]);
      const m = new THREE.Mesh(new THREE.ShapeGeometry(band), RMAT.band);
      m.position.set(o.x, o.y, 0.05); m.renderOrder = 9; ruler.g.add(m);
      const P = (x, y) => new THREE.Vector3(o.x + x, o.y + y, 0.06);
      const e = [P(-B, -B), P(Lx, -B), P(Lx, -B), P(Lx, 0), P(Lx, 0), P(0, 0), P(0, 0), P(0, Ly), P(0, Ly), P(-B, Ly), P(-B, Ly), P(-B, -B)];
      segs(e, RMAT.edge, ruler.g);
      const t = [];
      for (const [x, k] of marks.x.ticks) t.push(P(x, 0), P(x, -k)); // jumpstart-3d: quarter inches when the unit is inches
      for (const [y, k] of marks.y.ticks) t.push(P(0, y), P(-k, y));
      segs(t, RMAT.tick, ruler.g);
    }
    // numbers every 50 mm (every inch) along both arms; jumpstart-3d: the first one says the unit
    let ni = 0;
    const num = (txt, p) => { let l = ruler.nums[ni++]; if (!l) { l = vp.addLabel("ruler-num"); ruler.nums.push(l); } l.hidden = false; l.textContent = txt; const s = vp.project(p); l.style.transform = `translate(${s[0]}px, ${s[1]}px) translate(-50%,-50%)`; };
    for (const [x, txt] of marks.x.labels) num(txt, new THREE.Vector3(o.x + x, o.y - 12, 0)); // jumpstart-3d
    for (const [y, txt] of marks.y.labels) num(txt, new THREE.Vector3(o.x - 12, o.y + y, 0));
    for (let i = ni; i < ruler.nums.length; i++) ruler.nums[i].hidden = true;
    // the corner: edges or middles, and take the ruler away
    if (!ruler.corner) {
      ruler.corner = el("div", { class: "ruler-corner" },
        el("button", { id: "ruler-mid", title: "Measure to the shape's edges or to its middle", onclick: () => { ruler.mid = !ruler.mid; ruler.corner.querySelector("#ruler-mid").textContent = ruler.mid ? "◎ Middle" : "⇤ Edges"; vp.request(); } }, "⇤ Edges"),
        el("button", { id: "ruler-close", title: "Take the ruler away", onclick: () => removeRuler() }, "×"));
      vp.labels.append(ruler.corner);
    }
    ruler.corner.hidden = false;
    { const s = vp.project(new THREE.Vector3(o.x - 14, o.y - 14, 0)); ruler.corner.style.transform = `translate(${s[0]}px, ${s[1]}px) translate(-100%,0)`; }
    // the selected shape: distances from the ruler, and its sizes
    for (const c of [...ruler.lines.children]) { ruler.lines.remove(c); c.geometry.dispose(); }
    const keys = ["x", "y", "z", "w", "d", "h"];
    if (!wb) { keys.forEach((k) => { if (ruler.inputs[k]) ruler.inputs[k].hidden = true; }); return; }
    const c = wb.getCenter(new THREE.Vector3()), f = selFrame();
    const tx = ruler.mid ? c.x : wb.min.x, ty = ruler.mid ? c.y : wb.min.y;
    const ps = vp.pixelSize(c);
    const L = [];
    L.push(new THREE.Vector3(o.x, c.y, 0.1), new THREE.Vector3(tx, c.y, 0.1));
    L.push(new THREE.Vector3(c.x, o.y, 0.1), new THREE.Vector3(c.x, ty, 0.1));
    if (Math.abs(wb.min.z) > 0.01) L.push(new THREE.Vector3(wb.max.x, wb.min.y, 0), new THREE.Vector3(wb.max.x, wb.min.y, wb.min.z));
    segs(L, RMAT.dim, ruler.lines);
    const put = (k, title, value, p, editable = true) => {
      const inp = rulerInput(k, title);
      inp.hidden = false;
      inp.readOnly = !editable;
      if (document.activeElement !== inp) inp.value = showLen(value, 2);
      const s = vp.project(p);
      inp.style.transform = `translate(${s[0]}px, ${s[1]}px) translate(-50%,-50%)`;
    };
    put("x", "Distance from the ruler (X)", tx - o.x, new THREE.Vector3((o.x + tx) / 2, c.y, 0));
    put("y", "Distance from the ruler (Y)", ty - o.y, new THREE.Vector3(c.x, (o.y + ty) / 2, 0));
    // the sizes: the shape's own width, depth and height (typed sizes resize it, like Tab)
    const lx = f ? f.max.x - f.min.x : wb.max.x - wb.min.x, ly = f ? f.max.y - f.min.y : wb.max.y - wb.min.y, lz = f ? f.max.z - f.min.z : wb.max.z - wb.min.z;
    // (on the sides away from the ruler, so they don't sit on its distance lines)
    const fx = o.x <= c.x ? 1 : -1, fy = o.y <= c.y ? 1 : -1;
    const ex = fx > 0 ? wb.max.x : wb.min.x, ey = fy > 0 ? wb.max.y : wb.min.y;
    put("w", "Width", lx, new THREE.Vector3(c.x, ey + fy * ps * 24, wb.min.z), !!f);
    put("d", "Depth", ly, new THREE.Vector3(ex + fx * ps * 34, c.y, wb.min.z), !!f && !(f.prim === "torus"));
    put("h", "Height", lz, new THREE.Vector3(ex + fx * ps * 34, ey, (wb.min.z + wb.max.z) / 2), !!f && !(f.prim === "torus"));
    if (Math.abs(wb.min.z) > 0.01 || document.activeElement === ruler.inputs.z) put("z", "Lift (above the workplane)", wb.min.z, new THREE.Vector3(wb.max.x + ps * 34, wb.min.y, wb.min.z / 2));
    else if (ruler.inputs.z) ruler.inputs.z.hidden = true;
  }
  vp.afterRender.add(updateRuler);

  const handler = {
    hover(e) {
      // (the JumpStart original 3.0.8.5: while the Ruler waits for its spot, the view shows a crosshair and nothing else lights up)
      if (ruler.placing) { dotTitle(false); app.scene.setHovered(null); app.directEdit.leave(); vp.canvas.style.cursor = "crosshair"; return; } // jumpstart-3d: and no dot tooltip or sketch highlight under it
      // jumpstart-3d: grok move. explain the dot and distinguish moving the shape from moving its pivot
      const onDot = pv.dot.at(e, "beginner");
      dotTitle(onDot);
      if (onDot && !armed) { app.scene.setHovered(null); app.directEdit.leave(); vp.canvas.style.cursor = e.altKey ? "grab" : "move"; return; }
      const h = pickHandle(e);
      if (h !== hot) { hot = h; vp.request(); }
      if (h) { app.scene.setHovered(null); app.directEdit.leave(); vp.canvas.style.cursor = h.userData.handle.type === "rot" ? "grab" : h.userData.handle.type === "lift" ? "ns-resize" : "pointer"; return; }
      if (armed && app.sel.length) { app.scene.setHovered(null); app.directEdit.leave(); vp.canvas.style.cursor = "move"; return; } // jumpstart-3d: grok move. an armed drag moves the selection anywhere
      if (multi) app.directEdit.leave();
      else if (app.directEdit.hover(e)) { app.scene.setHovered(null); return; } // jumpstart-3d: direct edit. a finished sketch's shape lights up
      const f = app.scene.pickFace(e);
      app.scene.setHovered(f ? f.body : null);
      vp.canvas.style.cursor = f ? "move" : "default";
    },
    leave() { dotTitle(false); app.scene.setHovered(null); hot = null; app.directEdit.leave(); vp.request(); }, // jumpstart-3d: grok move. remove the dot tooltip when the pointer leaves
    // touch: dragging a handle or a shape moves it; dragging empty space orbits
    dblclick(e) {
      // double-click a sketch shape to edit the sketch
      const hits = vp.pick(e, app.scene.regionMeshes());
      if (hits.length) { app.enterSketch(hits[0].object.userData.region.sketch); return; }
      // double-click a bin or case set to change it in the Box Maker
      const f = app.scene.pickFace(e), b = f && findBody(store.doc, f.body);
      if (b && (b.bin || b.binPart || b.binLid) && !app.isLocked(b.id)) { drag = null; app.advanced.openBins(b.bin ? b.id : b.binPart || b.binLid); }
    },
    wantsAlt(e) { return !!(pv.dot.at(e, "beginner") && !e.shiftKey && !e.ctrlKey && !e.metaKey && !multi); }, // jumpstart-3d: grok move. reserve Alt on the dot for its pivot
    wantsTouch(e) { return !!((armed && app.sel.length) || pv.dot.at(e, "beginner") || pickHandle(e) || app.scene.pickFace(e) || (!multi && app.directEdit.regionAt(e))); }, // jumpstart-3d: grok move. let an armed touch move the selection
    down(e) {
      if (ruler.placing) { if (placeRuler(e)) { const b = $("bb-ruler"); if (b) b.setAttribute("aria-pressed", "true"); drag = { kind: "none" }; return true; } }
      vpEl.querySelectorAll(".popover:not(.mirror-pop)").forEach((p) => p.remove());
      // jumpstart-3d: grok move. Alt (or a touch or pen hold) moves the pivot; an ordinary dot drag moves bodies
      const onDot = pv.dot.at(e, "beginner");
      if (onDot && e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey && !multi && !vp.tapping && startPivot(e)) return true;
      if (armed && !e.ctrlKey && !e.metaKey && !multi && !vp.tapping && !(onDot && !e.shiftKey)) { // (a plain press on the dot keeps its touch and pen press-and-hold, below)
        const h = pickHandle(e);
        if (h) { rotKeys = null; return startHandle(e, h); }
        const f = onDot ? null : app.scene.pickFace(e);
        if (f && !app.sel.includes(f.body)) app.select(setOf(f.body)); // a press on another shape picks that one and drags it
        const ids = app.sel.filter((id) => !app.isLocked(id));
        const next = makeMove(e, ids, onDot ? pv.dot.position.z : f ? f.point.z : 0, true);
        if (next) { drag = next; return true; }
      }
      if (onDot && !e.shiftKey && !e.ctrlKey && !e.metaKey && !multi && !vp.tapping) {
        const d = { kind: "dotpress", event: e, start: vp.local(e), ids: app.sel.filter((id) => !app.isLocked(id)), armed };
        const stopEsc = onEscape(escMove);
        if (e.pointerType !== "mouse") d.timer = setTimeout(() => { if (drag === d) { stopEsc(); startPivot(d.event); } }, 450); // jumpstart-3d: grok hold. only a finger or pen held still moves the pivot; a mouse uses Alt, so a slow mouse drag still moves the shape
        d.restore = () => { clearTimeout(d.timer); stopEsc(); };
        d.up = d.restore;
        drag = d;
        return true;
      }
      const h = pickHandle(e);
      rotKeys = null; // a click ends arrow-key turning (a rotation arc starts it again)
      if (h) return startHandle(e, h);
      // jumpstart-3d: direct edit. A press on a finished sketch's shape: a click opens Extrude on it, a drag pulls it (Shift, Ctrl, Cmd or Multi-select pass through)
      if (!multi && app.directEdit.down(e)) { drag = { kind: "direct", move: (ev) => { if (app.directEdit.move(ev)) drag = null; }, up: (ev) => app.directEdit.up(ev) }; return true; }
      const f = app.scene.pickFace(e);
      if (f) {
        let sel = app.sel.slice();
        const set = setOf(f.body);
        if (e.shiftKey || e.ctrlKey || e.metaKey || multi) {
          sel = sel.includes(f.body) ? sel.filter((x) => !set.includes(x)) : [...sel, ...set.filter((x) => !sel.includes(x))];
          app.select(sel);
          drag = { kind: "none" };
          return true;
        }
        if (!sel.includes(f.body)) { sel = set; app.select(sel); }
        const movable = sel.filter((id) => !app.isLocked(id));
        if (!movable.length) { drag = { kind: "locked", start: vp.local(e) }; return true; }
        const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -f.point.z);
        drag = { kind: "move", plane, start: f.point.clone(), ids: movable, moved: false, base: new Map(movable.map((id) => [id, findBody(store.doc, id).m])), boxes: new Map(movable.map((id) => [id, app.scene.boxWithMatrix(id, M4(findBody(store.doc, id).m))])), box0: faceBox(app, movable, store.doc) }; // jumpstart-3d: face snap
        return true;
      }
      drag = { kind: "rubber", start: vp.local(e), add: e.shiftKey || e.ctrlKey || e.metaKey || multi, base: app.sel.slice() };
      return true;
    },
    move(e) {
      if (!drag) return;
      // jumpstart-3d: grok move. wait for movement beyond the dot press slop before moving bodies
      if (drag.kind === "dotpress") {
        const d = drag, pt = vp.local(e);
        if (Math.hypot(pt[0] - d.start[0], pt[1] - d.start[1]) <= (vp.touchMode ? 8 : 4)) return;
        d.restore();
        drag = makeMove(d.event, d.ids, pv.dot.position.z, d.armed);
        if (drag) handler.move(e);
        return;
      }
      if (drag.kind === "move") {
        const p = vp.rayPlane(e, drag.plane);
        if (!p) return;
        const free = !!e.altKey, g = free ? 0.01 : app.moveStep(); // jumpstart-3d: move step. Alt held after the press: free for a moment (0.01 mm, no object snapping)
        let dx = round(p.x - drag.start.x, g), dy = round(p.y - drag.start.y, g);
        if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; }
        if (!drag.moved && Math.hypot(...vp.local(e).map((v, i) => v - vp.project(drag.start)[i])) < 3) return;
        drag.moved = true;
        const fs = faceDrag(app, drag, e), dz = fs && fs.dz || 0; // jumpstart-3d: face snap
        if (dz) { const q = vp.rayPlane(e, new THREE.Plane(new THREE.Vector3(0, 0, 1), -(drag.start.z + dz))); if (q) { dx = round(q.x - drag.start.x, g); dy = round(q.y - drag.start.y, g); if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dy)) dy = 0; else dx = 0; } } } // jumpstart-3d: face snap. read the pointer at the lifted grab height, so the shape stays under it
        drag.turned = !!(fs && fs.mats);
        if (drag.turned) { app.clearSnapGuides(); drag.delta = null; store.setPreview((doc) => { for (const id of drag.ids) findBody(doc, id).m = fs.mats.get(id); }); app.status(); return; }
        // snap edges and centers to other shapes
        const sn = free ? { delta: new THREE.Vector3(dx, dy, 0) } : app.snapToObjects(drag.ids, drag.boxes, new THREE.Vector3(dx, dy, 0), ["x", "y"]);
        dx = sn.delta.x; dy = sn.delta.y;
        drag.delta = new THREE.Vector3(dx, dy, dz); // jumpstart-3d: grok move. carry a chosen pivot with the bodies
        drag.free = free; // jumpstart-3d: move step. the status line says so
        const T = new THREE.Matrix4().makeTranslation(dx, dy, dz);
        store.setPreview((doc) => { for (const id of drag.ids) { const b = findBody(doc, id); b.m = arr(M4(drag.base.get(id)).premultiply(T)); } });
        app.status();
      } else if (drag.kind === "locked") {
        const [x, y] = vp.local(e);
        if (!drag.told && Math.hypot(x - drag.start[0], y - drag.start[1]) > 6) { drag.told = true; app.toast("That shape is locked. Unlock it first (Ctrl+L)."); }
      } else if (drag.kind === "rubber") {
        const [x, y] = vp.local(e);
        const [x0, y0] = drag.start;
        drag.rect = [Math.min(x, x0), Math.min(y, y0), Math.abs(x - x0), Math.abs(y - y0)];
        if (drag.rect[2] + drag.rect[3] < 4) return;
        rubber.hidden = false;
        drag.crossing = !!drag.fusion && x < x0;
        rubber.classList.toggle("crossing", drag.crossing);
        Object.assign(rubber.style, { left: drag.rect[0] + "px", top: drag.rect[1] + "px", width: drag.rect[2] + "px", height: drag.rect[3] + "px" });
        // show which bodies the window will catch, as it's drawn
        app.scene.setPreselected(rubberHits(drag));
      } else if (drag.move) drag.move(e);
    },
    up(e) {
      if (!drag) return;
      if (e && e.type === "pointercancel" && (drag.kind === "rot" || drag.kind === "pivot" || drag.kind === "move" || drag.kind === "dotpress")) return handler.cancel(); // jumpstart-3d: rotation access, grok move. an interrupted touch turns or moves nothing
      const d = drag;
      drag = null;
      app.status(); // jumpstart-3d: move step. the drag's hint goes away
      if (d.kind === "move") {
        if (d.stopEsc) d.stopEsc(); // jumpstart-3d: grok move
        app.clearSnapGuides();
        if (d.moved) { const before = store.doc; store.commitPreview("Move"); if (d.turned) pv.reset(d.ids); else if (d.delta) pv.moved(before, d.delta); } // jumpstart-3d: grok move. keep a chosen pivot with the selection
        else store.setPreview(null);
      } else if (d.kind === "rubber") {
        rubber.hidden = true;
        app.scene.setPreselected([]);
        if (!d.rect || d.rect[2] + d.rect[3] < 4) { if (!d.add && !d.onPick) app.select([]); return; }
        const hits = rubberHits(d);
        if (d.onPick) d.onPick(hits);
        else app.select(d.add ? [...d.base, ...hits] : hits);
      } else if (d.up) d.up(e);
      vp.request();
      if (vp.touchMode && (d.kind === "dotpress" || (d.kind === "move" && d.armed && !d.moved))) return "tap"; // jumpstart-3d: grok move. let an unmoved finger press select underneath
      if (d.kind === "pivot" && vp.touchMode && !d.moved()) return "tap"; // a finger on the dot that did not move: the viewport treats it as a tap on what is under it
      if (d.kind === "rot" && vp.touchMode && !d.moved) return "tap"; // jumpstart-3d: rotation access. a finger on an arc that did not move: the viewport treats it as a tap on what is under it
    },
    cancel() { app.directEdit.cancel(); if (drag && drag.restore) drag.restore(); fb.hide(); app.clearSnapGuides(); if (drag && drag.kind !== "none" && drag.kind !== "rubber") store.setPreview(null); drag = null; rubber.hidden = true; app.scene.setPreselected([]); vp.request(); app.status(); }, // jumpstart-3d: rotation access, grok move. redraw: the other arcs come back; a cancelled move leaves no snap guides
  };

  // bodies a selection window catches: drag right = whole body inside, drag left = touching
  function rubberHits(d) {
    if (!d.rect) return [];
    if (!d.rects) { d.rects = new Map(); for (const b of store.view.bodies) if (!b.hidden) { const r = screenRect(b.id); if (r) d.rects.set(b.id, r); } }
    const [rx, ry, rw, rh] = d.rect;
    const hits = [];
    for (const [id, [minX, minY, maxX, maxY]] of d.rects) {
      const touches = maxX >= rx && minX <= rx + rw && maxY >= ry && minY <= ry + rh;
      const inside = minX >= rx && maxX <= rx + rw && minY >= ry && maxY <= ry + rh;
      if (d.fusion && !d.crossing ? inside : touches) hits.push(id);
    }
    return hits;
  }
  // a body's on-screen bounds, from (up to a few thousand of) its mesh points
  function screenRect(id) {
    const v = app.scene.views.get(id);
    if (!v || !v.data || !v.group.visible) return null;
    const P = v.data.vertices, n = P.length / 3, step = Math.max(1, Math.floor(n / 4000));
    const m = v.group.matrix, t = new THREE.Vector3();
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let i = 0; i < n; i += step) {
      t.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(m);
      const s = vp.project(t);
      if (s[2] > 1) continue; // behind the camera
      if (s[0] < minX) minX = s[0]; if (s[0] > maxX) maxX = s[0]; if (s[1] < minY) minY = s[1]; if (s[1] > maxY) maxY = s[1];
    }
    return minX === Infinity ? null : [minX, minY, maxX, maxY];
  }
  function startHandle(e, h) {
    if (app.sel.some((id) => app.isLocked(id))) return false;
    const f = selFrame();
    if (!f) return false;
    const info = h.userData.handle;
    const body = f.body;
    const m0 = f.m.clone();
    const inv = m0.clone().invert();
    if (info.type === "size" || info.type === "height") {
      const min0 = f.min.clone(), max0 = f.max.clone();
      const p0 = { ...body.node.p };
      const mods0 = clone(body.node.mods || []);
      let plane;
      if (info.type === "size") {
        plane = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(0, 0, 1).transformDirection(m0), new THREE.Vector3(0, 0, min0.z).applyMatrix4(m0));
      } else {
        const axis = new THREE.Vector3(0, 0, 1).transformDirection(m0);
        const toCam = new THREE.Vector3().subVectors(vp.camera.position, h.position);
        const n = toCam.sub(axis.clone().multiplyScalar(toCam.dot(axis))).normalize();
        plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, h.position);
      }
      drag = {
        kind: info.type,
        live: { min: min0.clone(), max: max0.clone() },
        move(ev) {
          const p = vp.rayPlane(ev, plane);
          if (!p) return;
          const q = p.applyMatrix4(inv);
          const g = app.gridStep() || 0.01;
          const min = min0.clone(), max = max0.clone();
          if (info.type === "size") {
            if (info.sx > 0) max.x = Math.max(min0.x + g, min0.x + round(q.x - min0.x, g));
            if (info.sx < 0) min.x = Math.min(max0.x - g, max0.x - round(max0.x - q.x, g));
            if (info.sy > 0) max.y = Math.max(min0.y + g, min0.y + round(q.y - min0.y, g));
            if (info.sy < 0) min.y = Math.min(max0.y - g, max0.y - round(max0.y - q.y, g));
            if ((ev.shiftKey || f.prim === "torus") && info.sx && info.sy) {
              // uniform footprint
              const kx = (max.x - min.x) / (max0.x - min0.x), ky = (max.y - min.y) / (max0.y - min0.y);
              const k = Math.max(kx, ky);
              const w = (max0.x - min0.x) * k, d = (max0.y - min0.y) * k;
              if (info.sx > 0) max.x = min0.x + w; else min.x = max0.x - w;
              if (info.sy > 0) max.y = min0.y + d; else min.y = max0.y - d;
              if (ev.shiftKey && f.prim !== "torus") max.z = min0.z + (max0.z - min0.z) * k;
            }
          } else {
            max.z = Math.max(min0.z + g, min0.z + round(q.z - min0.z, g));
          }
          drag.live = { min, max };
          const kx = (max.x - min.x) / (max0.x - min0.x), ky = (max.y - min.y) / (max0.y - min0.y), kz = (max.z - min.z) / (max0.z - min0.z);
          const off = new THREE.Vector3((min.x + max.x - min0.x - max0.x) / 2, (min.y + max.y - min0.y - max0.y) / 2, 0);
          if (f.prim === "scale") {
            // any body: append (or fold into) a Scale feature, x' = k*x + o in its own frame
            const k = [kx, ky, kz];
            const o = [min.x - kx * min0.x, min.y - ky * min0.y, min.z - kz * min0.z];
            store.setPreview((doc) => {
              const b = findBody(doc, body.id);
              const mods = clone(mods0);
              const last = mods[mods.length - 1];
              if (last && last.t === "scale") {
                last.k = last.k.map((v, i) => +(v * k[i]).toPrecision(10));
                last.o = last.o.map((v, i) => +(v * k[i] + o[i]).toPrecision(10));
                if (last.k.every((v) => Math.abs(v - 1) < 1e-9) && last.o.every((v) => Math.abs(v) < 1e-9)) mods.pop();
              } else mods.push({ id: "f" + Math.random().toString(36).slice(2, 9), seq: nextSeq(doc), t: "scale", k: k.map((v) => +v.toPrecision(10)), o: o.map((v) => +v.toPrecision(10)) });
              b.node.mods = mods;
            });
            return;
          }
          store.setPreview((doc) => {
            const b = findBody(doc, body.id);
            const p = b.node.p;
            if (b.node.kind === "text") {
              // text keeps its proportions: footprint handles scale the letter size
              const k = Math.abs(kx - 1) > 1e-9 ? kx : ky;
              p.size = +(p0.size * k).toFixed(4); p.h = +(p0.h * kz).toFixed(4);
            } else {
              p.w = +(p0.w * kx).toFixed(4); p.d = +(p0.d * ky).toFixed(4); p.h = +(p0.h * kz).toFixed(4);
            }
            if (b.node.kind === "torus") { p.d = p.w; p.tube = p0.tube; }
            for (const k of ["w", "d", "h"]) if (Math.abs(p[k] - p0[k]) > 1e-4) setExpr(b.node, k, null); // jumpstart-3d: parameters. a dragged size stops following its parameter
            b.m = arr(m0.clone().multiply(new THREE.Matrix4().makeTranslation(off.x, off.y, off.z)));
          });
        },
        up() { drag = null; if (store.preview) store.commitPreview(f.prim === "scale" ? "Scale" : "Resize"); },
      };
      return true;
    }
    if (info.type === "lift") {
      const axis = new THREE.Vector3(0, 0, 1);
      const toCam = new THREE.Vector3().subVectors(vp.camera.position, h.position);
      const n = toCam.sub(axis.clone().multiplyScalar(toCam.dot(axis))).normalize();
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n.lengthSq() ? n : new THREE.Vector3(0, -1, 0), h.position);
      const start = vp.rayPlane(e, plane);
      const ids = app.sel.slice();
      const base = new Map(ids.map((id) => [id, findBody(store.doc, id).m]));
      let lz = 0; // jumpstart-3d: grok move. how far it was lifted, so a chosen pivot goes along
      drag = {
        kind: "lift",
        move(ev) {
          const p = vp.rayPlane(ev, plane);
          if (!p || !start) return;
          const dz = round(p.z - start.z, app.moveStep()); // jumpstart-3d: move step
          lz = dz; // jumpstart-3d: grok move
          drag.dz = dz; app.status(); // jumpstart-3d: move step
          const T = new THREE.Matrix4().makeTranslation(0, 0, dz);
          store.setPreview((doc) => { for (const id of ids) { const b = findBody(doc, id); b.m = arr(M4(base.get(id)).premultiply(T)); } });
        },
        up() { drag = null; const before = store.doc; store.commitPreview("Lift"); if (lz) pv.moved(before, new THREE.Vector3(0, 0, lz)); }, // jumpstart-3d: grok move. a chosen pivot goes along
      };
      return true;
    }
    if (info.type === "rot") {
      rotKeys = { id: body.id, axis: info.axis };
      const center = pv.get([body.id]); // jumpstart-3d: pivot. the body's own middle unless the pivot was moved
      if (!center) return false;
      const axisV = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }[info.axis];
      const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(axisV, center);
      const u = info.axis === "z" ? new THREE.Vector3(1, 0, 0) : info.axis === "x" ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
      const v = new THREE.Vector3().crossVectors(axisV, u);
      const angOf = (p) => Math.atan2(p.clone().sub(center).dot(v), p.clone().sub(center).dot(u));
      const p0 = vp.rayPlane(e, plane);
      if (!p0) return false;
      const a0 = angOf(p0);
      const base = body.m;
      // (the shared up() clears drag before calling this one's up, so keep our own handle)
      const orbit = app.scene.bodyTightBox(body.id), stopEsc = onEscape(() => handler.cancel()); // jumpstart-3d: pivot
      fb.show(center, axisV, orbit ? orbit.getCenter(new THREE.Vector3()) : center); // jumpstart-3d: pivot. the dashed ring
      const s0 = vp.local(e);
      const rd = drag = {
        kind: "rot", axis: info.axis, center, axisV, angle: 0, radius: h.scale.x, restore: stopEsc, moved: false,
        move(ev) {
          if (!rd.moved) { const [x, y] = vp.local(ev); if (Math.hypot(x - s0[0], y - s0[1]) < 3) return; rd.moved = true; } // jumpstart-3d: rotation access. a finger's jitter is not a turn
          const p = vp.rayPlane(ev, plane);
          if (!p) return;
          let a = ((angOf(p) - a0) * 180) / Math.PI;
          a = ((a + 540) % 360) - 180;
          a = dragAngle(a, ev.shiftKey); // jumpstart-3d: rotation access. 15° steps; Shift or Free: the pointer's own angle
          rd.angle = a;
          fb.angle(a, ev); // jumpstart-3d: pivot. the pill beside the pointer
          const R = turnAbout(center, axisV, a);
          store.setPreview((doc) => { const b = findBody(doc, body.id); b.m = arr(M4(base).premultiply(R)); });
        },
        up() { const a = rd.angle; drag = null; stopEsc(); fb.hide(); if (a) store.commitPreview(`Rotate ${a}°`); else store.setPreview(null); if (!rotKeys.told && !(vp.touchMode && !rd.moved)) { rotKeys.told = true; app.toast(`Fine-tune: the , and . keys turn it ${fine.step}° around ${info.axis.toUpperCase()} (Shift: 15°). Arrow keys still move it. Hold Shift while dragging to turn by any angle.`); } }, // jumpstart-3d: rotation access
      };
      return true;
    }
    return false;
  }

  // ---------------------------------------------------------------- inspector
  let inspKey = "";
  // Tab / Shift+Tab between the number boxes (Width → Depth → Height → X → Y → Z): the value
  // is applied first, and the next box stays focused even though the panel redraws
  let tabTo = null;
  inspector.addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || !(e.target instanceof HTMLInputElement) || !e.target.classList.contains("num") || e.target.id === "insp-name") return;
    const boxes = [...inspector.querySelectorAll("input.num")].filter((x) => x.id && x.id !== "insp-name" && !x.disabled && x.offsetParent);
    const i = boxes.indexOf(e.target);
    if (i < 0) return;
    e.preventDefault();
    const next = boxes[(i + (e.shiftKey ? -1 : 1) + boxes.length) % boxes.length];
    tabTo = { id: next.id, t: performance.now() };
    e.target.dispatchEvent(new Event("change"));
    const now = document.getElementById(tabTo.id);
    if (now) { now.focus(); now.select(); }
  }, true);
  // a click anywhere means the student moved on
  window.addEventListener("pointerdown", () => { tabTo = null; }, true);
  inspector.addEventListener("input", (e) => { if (e.target instanceof HTMLInputElement) e.target.dataset.dirty = "1"; });
  function renderInspector(force) {
    const sel = app.selected();
    if (!sel.length || app.mode !== "beginner") { inspector.hidden = true; inspKey = ""; return; }
    const key = JSON.stringify(sel.map((b) => [b.id, b.node.t === "prim" ? [b.node.p, b.node.exprs || null] : null, b.hole, b.color, b.name, b.m, !!b.locked, b.textures || null, b.node.mods || null, !!b.node.multi, app.scene.views.get(b.id)?.key, app.advanced.canFitBody(b)])) + JSON.stringify(store.doc.params) + (store.view === store.doc); // jumpstart-3d: parameters // jumpstart-3d: fix // jumpstart-3d: make editable // (the JumpStart original 3.0.8.5: Multicolor redraws the panel)
    if (!force && key === inspKey && !inspector.hidden) return;
    const ae = document.activeElement && inspector.contains(document.activeElement) ? document.activeElement : null;
    let focusId = ae ? ae.id : null;
    // whatever is half-typed in the focused box survives the redraw
    const typing = ae && ae.dataset && ae.dataset.dirty ? { id: ae.id, value: ae.value, a: ae.selectionStart, b: ae.selectionEnd } : null;
    // just tabbed to another box: keep going there even if this redraw happens later
    if (tabTo && performance.now() - tabTo.t < 4000) focusId = tabTo.id;
    inspKey = key;
    inspector.hidden = false;
    inspector.innerHTML = "";
    // a whole Bin & Box Maker set selected: it shows as one thing, changed in the Box Maker
    const setMain = sel.length && (() => { const ids = setOf(sel[0].id); return ids.length > 1 && ids.length === sel.length && sel.every((b) => ids.includes(b.id)) ? findBody(store.doc, ids[0]) : null; })();
    if (setMain) {
      inspector.append(el("header", {}, el("h4", {}, setMain.name), el("button", { class: "xbtn", "aria-label": "Deselect", title: "Deselect", html: ICON.close, onclick: () => app.select([]) })));
      const bb = el("div", { class: "body" });
      inspector.append(bb);
      bb.append(el("p", { class: "hint", style: { padding: 0 } }, `A Box Maker set: ${sel.length} parts that move together. Drag it to move it.`));
      bb.append(el("button", { class: "btn primary", id: "insp-bins", onclick: () => app.advanced.openBins(setMain.id) }, "Edit in Box Maker"));
      bb.append(el("p", { class: "hint", style: { padding: 0 } }, "Or double-click it. Delete removes the whole set."));
      return;
    }
    const one = sel.length === 1 ? sel[0] : null;
    const title = one ? el("input", { class: "num", id: "insp-name", value: one.name, style: { fontFamily: "var(--f-ui)", fontWeight: 600 }, "aria-label": "Shape name" }) : el("h4", {}, `${sel.length} shapes`);
    if (one) {
      title.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") title.blur(); });
      title.addEventListener("change", () => setBodyProps([one.id], { name: title.value.trim() || one.name }, "Rename"));
    }
    inspector.append(el("header", {}, title, el("button", { class: "xbtn", "aria-label": "Deselect", title: "Deselect", html: ICON.close, onclick: () => app.select([]) })));
    const body = el("div", { class: "body" });
    inspector.append(body);
    // jumpstart-3d: Replace is shared with Advanced and uses the same checks.
    if (one) body.append(el("button", { class: "btn", id: "insp-replace", onclick: () => app.advanced.replaceBody(one.id) }, "Replace…"));
    if (sel.some((b) => b.locked)) {
      body.append(el("div", { class: "lockbar" }, el("span", { html: ICON.lock }), el("span", {}, sel.length > 1 ? "Some of these shapes are locked." : "Locked: it can't be moved, resized or deleted."),
        el("button", { class: "btn", id: "insp-unlock", onclick: () => toggleLock() }, "Unlock")));
      if (sel.every((b) => b.locked)) return;
    }
    const allHole = sel.every((b) => b.hole), noHole = sel.every((b) => !b.hole);
    const shColor = (sel.find((b) => !b.hole) || sel[0]).color;
    body.append(el("div", { class: "solidhole" },
      el("button", { "aria-pressed": noHole, onclick: () => setHole(false) }, el("span", { class: "chip", style: { backgroundColor: shColor } }), "Solid"),
      el("button", { "aria-pressed": allHole, onclick: () => setHole(true) }, el("span", { class: "chip hole" }), "Hole")));
    if (!allHole) {
      const colors = el("div", { class: "colors" });
      // one color for a multicolor group turns Multicolor off (like Tinkercad)
      const paint = (c) => store.update((doc) => { for (const id of app.sel) { const b = findBody(doc, id); if (!b) continue; b.color = c; b.hole = false; if (b.node.t === "group" && b.node.multi) b.node.multi = false; } }, "Color");
      for (const c of PALETTE) colors.append(el("button", { style: { background: c }, "aria-label": "Color " + c, "aria-pressed": sel.every((b) => b.color === c && !(b.node.t === "group" && b.node.multi)), onclick: () => paint(c) }));
      body.append(colors);
      const canMulti = one && one.node.t === "group" && multiColorable(one.node, app.scene.views.get(one.id)?.data); // jumpstart-3d
      if (one && one.node.t === "group" && (canMulti || one.node.multi)) { // jumpstart-3d: not for a group that can only show one colour (kept while ticked, so it can be unticked)
        body.append(el("label", { class: "check", id: "insp-multi-row", title: canMulti ? "Multicolor: every part of the group keeps its own color" : "This group shows one color: a group with an imported mesh, or a full-detail mesh, can't color each part. Untick to use the group's color." }, // jumpstart-3d
          el("input", { type: "checkbox", id: "insp-multi", checked: !!one.node.multi, onchange: (e) => { const on = e.target.checked; store.update((doc) => { const b = findBody(doc, one.id); if (b) b.node.multi = on; }, on ? "Multicolor" : "One color"); } }),
          canMulti ? "Multicolor (each part keeps its color)" : "Multicolor (this group shows one color)")); // jumpstart-3d
      }
    }
    const plainPrim = one && one.node.t === "prim" && !(one.node.mods || []).some((m) => m.t === "scale");
    if (plainPrim) primControls(body, one);
    else if (one) sizeControls(body, one);
    if (one) transformControls(body, one);
    if (one && !one.hole) textureControls(body, one);
    if (one && !one.hole) facePatControls(body, one);
    if (one && !one.hole) fillOpenControls(body, one); // jumpstart-3d: fill openings
    makeEditableControls(body, sel); // jumpstart-3d: make editable
    if (one && !one.hole) shapeFeatControls(body, one);
    if (one && one.node.t === "group") body.append(el("button", { class: "btn", onclick: () => ungroup() }, "Ungroup"));
    if (sel.length > 1) body.append(el("button", { class: "btn primary", onclick: () => group() }, `Group ${sel.length} shapes`));
    const feats = one ? (one.node.mods || []).filter((m) => !["scale", "facepat", "shell", "fillet", "chamfer", "fillopen"].includes(m.t)).length : 0;
    if (feats) body.append(el("div", { class: "hint", style: { padding: 0 } }, `Has ${feats} more feature${feats > 1 ? "s" : ""} from Advanced mode (holes, cuts…).`));
    const pbox = el("div", { class: "tree", id: "insp-params" }); // jumpstart-3d: parameters
    app.advanced.paramRows(pbox);
    body.append(pbox);
    if (focusId) {
      const f = document.getElementById(focusId);
      if (f) {
        f.focus();
        if (typing && typing.id === focusId) {
          f.value = typing.value; f.dataset.dirty = "1";
          try { f.setSelectionRange(typing.a, typing.b); } catch (e) {}
          // a value put back by script doesn't fire "change" on blur by itself
          f.addEventListener("blur", () => f.dispatchEvent(new Event("change")), { once: true });
        }
        else if (tabTo && tabTo.id === focusId && f.select) f.select();
      }
    }
  }
  // typed size for any body: scales it about its bottom center
  function sizeControls(body, b) {
    const v = app.scene.views.get(b.id);
    if (!v || !v.data) return;
    const bb = v.data.kbbox || v.data.bbox;
    const size = [0, 1, 2].map((i) => bb.max[i] - bb.min[i]);
    const r3 = el("div", { class: "row3" });
    ["Width", "Depth", "Height"].forEach((lab, i) => {
      r3.append(el("label", {}, lab, app.numField({ value: +size[i].toFixed(3), id: "insp-s" + i, min: 0.01, step: 1, onCommit: (val) => {
        const k = [1, 1, 1]; k[i] = val / (size[i] || 1);
        scaleBody(b.id, k, bb);
      } })));
    });
    body.append(el("div", { class: "subhead" }, "Size"), r3);
  }
  function scaleBody(id, k, bb) {
    const a = [(bb.min[0] + bb.max[0]) / 2, (bb.min[1] + bb.max[1]) / 2, bb.min[2]];
    const o = a.map((x, i) => x - k[i] * x);
    store.update((doc) => {
      const b = findBody(doc, id);
      b.node.mods = b.node.mods || [];
      const last = b.node.mods[b.node.mods.length - 1];
      if (last && last.t === "scale") { last.k = last.k.map((v, i) => +(v * k[i]).toPrecision(10)); last.o = last.o.map((v, i) => +(v * k[i] + o[i]).toPrecision(10)); }
      else b.node.mods.push({ id: "f" + Math.random().toString(36).slice(2, 9), seq: nextSeq(doc), t: "scale", k: k.map((v) => +v.toPrecision(10)), o: o.map((v) => +v.toPrecision(10)) });
    }, "Resize");
  }
  function textureControls(body, b) {
    const list = b.textures || [];
    body.append(el("div", { class: "subhead" }, "Texture"));
    for (const t of list) {
      const name = (LIB.find((x) => x.key === t.tex) || { name: t.tex }).name;
      body.append(el("div", { class: "texrow" },
        el("img", { src: textureThumb(t.tex, 48), alt: "", width: 24, height: 24 }),
        el("span", {}, `${name} · ${t.faces === "all" ? "whole shape" : t.faces.length + " face" + (t.faces.length > 1 ? "s" : "")}`),
        el("button", { class: "btn", onclick: () => app.advanced.texture({ body: b.id, tex: t.id }) }, "Edit"),
        el("button", { class: "xbtn", "aria-label": "Remove texture", title: "Remove texture", html: ICON.close, onclick: () => store.update((doc) => { const x = findBody(doc, b.id); x.textures = (x.textures || []).filter((y) => y.id !== t.id); }, "Remove texture") })));
    }
    body.append(el("button", { class: "btn", id: "insp-texture", onclick: () => app.advanced.texture() }, list.length ? "Add another texture" : "Add texture…"));
  }
  // patterns raised on or cut into a face (hexagons, diamond plate, screen mesh...): edit or remove
  function facePatControls(body, b) {
    const list = (b.node.mods || []).filter((m) => m.t === "facepat");
    body.append(el("div", { class: "subhead" }, "Face patterns"));
    for (const m of list) {
      body.append(el("div", { class: "texrow" },
        el("span", {}, `${(FACEPAT[m.kind] || { name: "Pattern" }).name} · ${m.mode === "cut" ? "cut in" : "raised"} ${m.depth} mm`),
        el("button", { class: "btn", onclick: () => app.advanced.facePattern({ body: b.id, mod: m.id }) }, "Edit"),
        el("button", { class: "xbtn", "aria-label": "Remove pattern", title: "Remove pattern", html: ICON.close, onclick: () => store.update((doc) => { const x = findBody(doc, b.id); x.node.mods = (x.node.mods || []).filter((y) => y.id !== m.id); }, "Remove pattern") })));
    }
    body.append(el("button", { class: "btn", id: "insp-facepat", onclick: () => app.advanced.facePattern() }, list.length ? "Add another pattern" : "Add a face pattern…"));
  }
  // jumpstart-3d: fill openings. "Openings filled: N" for each Fill openings feature on this shape: edit or remove
  function fillOpenControls(body, b) {
    (b.node.mods || []).filter((x) => x.t === "fillopen").forEach((m, i) => {
      body.append(el("div", { class: "texrow insp-fillopen", ...(i === 0 && { id: "insp-fillopen" }) },
        el("span", {}, "Openings filled: ", el("b", { class: "insp-fillopen-n" }, String(fillCount(b, m)))),
        el("button", { class: "btn", onclick: () => app.advanced.editFeature(b.id, m.id) }, "Edit"),
        el("button", { class: "xbtn", "aria-label": "Remove filled openings", title: "Remove filled openings", html: ICON.close, onclick: () => store.update((doc) => { const x = findBody(doc, b.id); x.node.mods = (x.node.mods || []).filter((y) => y.id !== m.id); }, "Remove filled openings") })));
    });
  }
  // how many openings a Fill openings feature filled: the kernel's report on the built body
  function fillCount(b, m) {
    const res = b._key && app.kernel.get(b._key), r = res && res.ok && fillReportFor(res.mesh, b.node, m.id);
    return r ? r.filled : "…";
  }
  function makeEditableControls(body, sel) {
    const single = sel.length === 1;
    const fit = single ? app.advanced.previewFitBody(sel[0]) : null;
    const checking = fit === undefined;
    if (single ? fit === null : !sel.some(app.advanced.canFitBody)) return;
    const button = el("button", { class: "btn", id: "insp-makeeditable", disabled: checking, onclick: () => app.advanced.makeEditable(sel.map(b => b.id)) }, checking ? "Checking…" : "Make editable");
    body.append(fit ? el("div", { class: "texrow" }, el("span", {}, app.advanced.fitLabel(fit)), button) : button);
  }
  // fillets, chamfers and shells (hollow) on this shape: edit or remove
  function shapeFeatControls(body, b) {
    const list = (b.node.mods || []).filter((m) => m.t === "shell" || m.t === "fillet" || m.t === "chamfer");
    body.append(el("div", { class: "subhead" }, "Rounding and hollow"));
    for (const m of list) {
      const sets = m.sets && m.sets.length ? m.sets : [{ edges: m.edges || [], r: m.t === "fillet" ? m.r : m.d }];
      const nE = sets.reduce((a, x) => a + (x.edges || []).length, 0);
      const label = m.t === "shell" ? ((m.faces || []).length ? `Shell · ${m.th} mm wall, ${(m.faces || []).length} opening${m.faces.length > 1 ? "s" : ""}` : `Hollow · ${m.th} mm wall`)
        : `${m.t === "fillet" ? "Fillet" : "Chamfer"} · ${sets[0].r} mm, ${nE} edge${nE === 1 ? "" : "s"}`;
      body.append(el("div", { class: "texrow" },
        el("span", {}, label),
        el("button", { class: "btn", onclick: () => app.advanced.editFeature(b.id, m.id) }, "Edit"),
        el("button", { class: "xbtn", "aria-label": "Remove", title: "Remove", html: ICON.close, onclick: () => store.update((doc) => { const x = findBody(doc, b.id); x.node.mods = (x.node.mods || []).filter((y) => y.id !== m.id); }, "Remove " + (m.t === "shell" ? "shell" : m.t)) })));
    }
    body.append(el("div", { style: { display: "flex", gap: "6px" } },
      el("button", { class: "btn", id: "insp-fillet", onclick: () => app.advanced.fillet() }, "Round edges…"),
      el("button", { class: "btn", id: "insp-shell", onclick: () => app.advanced.shell({ type: "hollow" }) }, "Make hollow…")));
  }
  // exprs: { w: "w/2" } for a size typed as a parameter expression; any other key in the patch loses its binding
  function updatePrim(id, patch, label = "Edit shape", exprs = {}) {
    store.update((doc) => { const b = findBody(doc, id); Object.assign(b.node.p, patch); if (b.node.kind === "torus") b.node.p.d = b.node.p.w; for (const k of Object.keys(patch)) setExpr(b.node, k, exprs[k]); }, label); // jumpstart-3d: parameters
  }
  function primControls(body, b) {
    const p = b.node.p, kind = b.node.kind;
    const slider = (label, key, min, max, step, scale = 1, id) => {
      const val = (p[key] ?? 0) * scale;
      const range = el("input", { type: "range", min, max, step, value: val, id: id + "-r", "aria-label": label });
      const num = app.numField({ value: val, id, min: -Infinity, max: Infinity, step, onCommit: (v) => updatePrim(b.id, { [key]: v / scale }, label) });
      range.addEventListener("input", () => { num.value = fmt(+range.value, 3); });
      range.addEventListener("change", () => updatePrim(b.id, { [key]: +range.value / scale }, label));
      body.append(el("div", { class: "row" }, el("label", { for: id }, label), el("div", { class: "slider" }, range, num)));
    };
    if (kind === "text") {
      // Tinkercad-style text shape
      const txt = el("input", { class: "num", id: "insp-text", value: p.text || "", style: { fontFamily: "var(--f-ui)" }, "aria-label": "Text" });
      txt.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.key === "Enter") txt.blur(); });
      txt.addEventListener("change", () => { if (txt.value.trim()) updatePrim(b.id, { text: txt.value }, "Edit text"); });
      body.append(el("div", { class: "subhead" }, "Text"), txt);
      const fs = fontSelect("insp-font", p.font || "sans");
      fs.onchange = () => updatePrim(b.id, { font: fs.value }, "Font");
      body.append(fs);
      const r3 = el("div", { class: "row3" });
      r3.append(el("label", {}, "Letter size", app.numField({ value: p.size, id: "insp-size", min: 0.5, step: 1, onCommit: (v) => updatePrim(b.id, { size: v }, "Resize") })));
      r3.append(el("label", {}, "Height", app.numField({ value: p.h, id: "insp-h", min: 0.1, step: 1, onCommit: (v) => updatePrim(b.id, { h: v }, "Resize") })));
      r3.append(el("span"));
      body.append(r3);
      // bend the text along an arc (circular text)
      slider("Curve °", "curve", -340, 340, 5, 1, "insp-curve");
      body.append(el("div", { class: "hint", style: { padding: 0 } }, "Curve bends the letters along an arc. Use a negative number to bend the other way."));
      // put the text onto another shape's surface (flat, round or ball-shaped)
      body.append(el("button", { class: "btn primary", id: "insp-wrap", style: { width: "100%", marginTop: "6px" }, title: "Click a face of another shape: the letters follow its surface, even round ones",
        onclick: () => app.advanced.emboss({ str: p.text || "TEXT", font: p.font || "sans", size: p.size || 10, depth: Math.max(0.4, Math.min(p.h || 1, 2)), mode: "emboss", removeId: b.id }) }, "Wrap onto a shape…"));
      return;
    }
    const minDim = Math.min(p.w, p.d, p.h);
    if (["box", "wedge", "cylinder", "prism"].includes(kind)) {
      slider("Radius", "r", 0, +(minDim / 2 * 0.96).toFixed(2), 0.1, 1, "insp-r");
      slider("Bevel", "c", 0, +(minDim / 2 * 0.96).toFixed(2), 0.1, 1, "insp-c");
    }
    if (kind === "cone") slider("Top", "top", 0, p.w, 0.5, p.w, "insp-top");
    if (kind === "pyramid" || kind === "prism") slider("Sides", "sides", 3, kind === "prism" ? 24 : 12, 1, 1, "insp-sides");
    if (kind === "tube") slider("Wall", "wall", 0.2, +(Math.min(p.w, p.d) / 2 - 0.1).toFixed(2), 0.1, 1, "insp-wall");
    if (kind === "torus") slider("Tube", "tube", 0.5, +(p.w / 2 - 0.1).toFixed(2), 0.5, 1, "insp-tube");
    if (kind === "star") { slider("Points", "points", 3, 16, 1, 1, "insp-points"); slider("Inner %", "inner", 15, 90, 1, 100, "insp-inner"); }
    if (kind === "spring") { slider("Turns", "turns", 1, 30, 0.5, 1, "insp-turns"); slider("Wire", "wire", 0.4, +(Math.min(p.w, p.d) / 4).toFixed(2), 0.1, 1, "insp-wire"); }
    body.append(el("div", { class: "subhead" }, "Size"));
    const sizeRow = el("div", { class: "row3" });
    const dims = kind === "torus" ? [["Diameter", "w"]] : [["Width", "w"], ["Depth", "d"], ["Height", "h"]];
    for (const [lab, key] of dims) {
      const f = app.numField({ value: p[key], id: "insp-" + key, min: 0.01, step: Math.max(app.gridStep(), 0.1), expr: exprOf(b.node, key), onCommit: (v, t) => updatePrim(b.id, { [key]: v }, "Resize", { [key]: t }) }); // jumpstart-3d: parameters
      sizeRow.append(el("label", {}, lab, f));
    }
    body.append(sizeRow);
  }
  function transformControls(body, b) {
    const box = app.scene.bodyTightBox(b.id);
    if (!box) return;
    body.append(el("div", { class: "subhead" }, "Position"));
    const row = el("div", { class: "row3" });
    const c = box.getCenter(new THREE.Vector3());
    const vals = [c.x, c.y, box.min.z];
    ["X", "Y", "Z (bottom)"].forEach((lab, i) => {
      const f = app.numField({ value: vals[i], id: "insp-pos" + i, step: Math.max(app.gridStep(), 0.1), onCommit: (v) => {
        const d = [0, 0, 0]; d[i] = v - vals[i];
        const before = store.doc; // jumpstart-3d: grok move. a chosen pivot goes with the typed move
        transformBodies([b.id], new THREE.Matrix4().makeTranslation(...d), "Move");
        pv.moved(before, new THREE.Vector3(...d)); // jumpstart-3d: grok move
      } });
      row.append(el("label", {}, lab, f));
    });
    body.append(row);
    body.append(el("div", { class: "subhead" }, "Rotate 90°"));
    const rr = el("div", { class: "seg" });
    for (const ax of ["x", "y", "z"]) rr.append(el("button", { onclick: () => rotate90(b.id, ax) }, "↻ " + ax.toUpperCase()));
    rr.classList.add("rot-btn"); // jumpstart-3d: rotation access
    body.append(rr);
    // jumpstart-3d: rotation access. Typed turns: a change of angle (not the shape's current angle) around the middle of its box
    body.append(el("div", { class: "subhead" }, "Turn by (°)"));
    const tr = el("div", { class: "row3" });
    ["X", "Y", "Z"].forEach((lab, i) => tr.append(el("label", {}, lab, app.numField({ value: 0, id: "insp-turn" + i, angle: true, step: 15, onCommit: (v) => turnBy(b.id, "xyz"[i], v) }))));
    // jumpstart-3d: pivot. Pivot X/Y/Z: where turns happen (the white dot), in world coordinates
    body.append(tr, el("div", { class: "subhead" }, "Pivot (where turns happen)"));
    const pf = pivFields = pv.fields("insp-piv", () => [b.id]);
    pf.sync();
    body.append(pf.root, el("div", { class: "subhead" }, "Dragging an arc"), snapSwitch());
  }
  function turnBy(id, ax, deg) {
    const c = pv.get([id]); // jumpstart-3d: pivot
    if (!c || !deg || app.isLocked(id)) return;
    const axisV = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }[ax];
    transformBodies([id], turnAbout(c, axisV, deg), `Turn ${ax.toUpperCase()} ${deg}°`);
  }
  function rotate90(id, ax) {
    const box = app.scene.bodyTightBox(id);
    const cur = findBody(store.doc, id);
    const c = pv.get([id]); // jumpstart-3d: pivot. the body's own middle (not the world box's) unless the pivot was moved
    if (!c) return;
    const axisV = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }[ax];
    const R = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(axisV, -Math.PI / 2)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    const next = M4(cur.m).premultiply(R);
    const nb = app.scene.boxWithMatrix(id, next);
    if (nb && !pv.isCustom([id])) next.premultiply(new THREE.Matrix4().makeTranslation(0, 0, box.min.z - nb.min.z));
    store.update((doc) => { findBody(doc, id).m = arr(next); }, "Rotate");
  }

  // ---------------------------------------------------------------- keys
  // arrow keys after a rotation arc: turn the shape 1° (Shift: 15°) around that arc's axis
  let rotKeys = null;
  function rotateByKey(e) {
    if (!rotKeys || app.sel.length !== 1 || app.sel[0] !== rotKeys.id || !findBody(store.doc, rotKeys.id) || app.isLocked(rotKeys.id)) { rotKeys = null; return false; }
    const s = (e.code === "Period" ? 1 : -1) * (e.shiftKey ? 15 : fine.step);
    const c = pv.get([rotKeys.id]); if (!c) return false; // jumpstart-3d: pivot. the body's own middle unless the pivot was moved
    const axisV = { x: new THREE.Vector3(1, 0, 0), y: new THREE.Vector3(0, 1, 0), z: new THREE.Vector3(0, 0, 1) }[rotKeys.axis];
    const R = new THREE.Matrix4().makeTranslation(c.x, c.y, c.z).multiply(new THREE.Matrix4().makeRotationAxis(axisV, (s * Math.PI) / 180)).multiply(new THREE.Matrix4().makeTranslation(-c.x, -c.y, -c.z));
    transformBodies([rotKeys.id], R, `Rotate ${s > 0 ? "+" : ""}${s}°`);
    return true;
  }
  function key(e) {
    const mod = e.ctrlKey || e.metaKey;
    if ((e.code === "Comma" || e.code === "Period") && !mod && !e.altKey && rotKeys && rotateByKey(e)) return true;
    if (e.key === "Escape") rotKeys = null;
    if (e.key === "Tab" && !mod && !e.altKey && app.sel.length === 1) return startDimEdit(e.shiftKey);
    const k = e.key.toLowerCase();
    // jumpstart-3d: move step. the snap step (0.1 mm when snapping is off); Shift x10, Alt /10 (floor 0.01 mm), Alt+Shift x1
    const base = app.gridStep() || 0.1, g = e.altKey && e.shiftKey ? base : e.shiftKey ? base * 10 : e.altKey ? Math.max(base / 10, 0.01) : base;
    if (mod && k === "c") { copy(); return true; }
    if (mod && k === "v") { paste(); return true; }
    if (mod && k === "d") { dup(); return true; }
    if (mod && k === "g") { e.shiftKey ? ungroup() : group(); return true; }
    if (mod && k === "a") { app.select(store.doc.bodies.map((b) => b.id)); return true; }
    if (mod && k === "l") { toggleLock(); return true; }
    if (e.key === "Delete" || e.key === "Backspace") { del(); return true; }
    if (/^Arrow/.test(e.key)) { const d = app.arrowDelta(e, g); nudge(d.x, d.y, d.z); return true; }
    if (mod) return false;
    if (k === "h") { setHole(true); return true; }
    if (k === "s") { setHole(false); return true; }
    if (k === "d") { drop(); return true; }
    if (k === "f") { app.fit(); return true; }
    if (k === "a") { app.advanced.align(); return true; }
    if (k === "p") { app.advanced.pattern(); return true; }
    if (k === "t") { app.advanced.texture(); return true; }
    if (k === "i") { app.advanced.measure(); return true; }
    if (k === "l" || k === "r" || k === "c") { app.startSketchTool({ l: "line", r: "rect*", c: "circle" }[k]); return true; }
    if (k === "m") { mirrorPopover($("bb-mirror")); return true; }
    return false;
  }

  renderShapes();
  // jumpstart-3d: grok move. Simple can arm Move and show its current instructions
  const api = {
    armMove(on) {
      on = !!on && app.mode === "beginner" && app.sel.some((id) => !app.isLocked(id));
      if (on !== armed) {
        armed = on;
        if (!on && drag && drag.armed) handler.cancel();
        app.status();
        if (typeof api.onArm === "function") api.onArm(armed);
      }
      return armed;
    },
    get moveArmed() { return armed; },
    get busy() { return !!drag && !drag.armed; }, // a pivot, handle or other drag is under way: its own Escape comes first
    onArm: null,
    hint() { return pivotDragging ? "Moving the pivot (the point it turns around). The shape stays put." : moveHint() || (armed && app.sel.length ? "Drag anywhere on the plate to move the selected shape. Esc or Move again to stop." : ""); },
    handler,
    key,
    showTile,
    basicShapes: SHAPES.map(([kind]) => kind), // jumpstart-3d: Simple's More > Shapes lists these whatever category the strip shows
    // the shape library (tool search adds from it): a preset or ready-made object in the middle
    addFromLibrary(id, hole = false) { const item = KITS.has(id) ? kitItem(id) : MORE.has(id) ? presetItem(id, hole) : null; if (item) placeAt(item, null, hole, null); return !!item; },
    ruler: { place: (x, y) => { ruler.o.set(x, y, 0); ruler.on = true; ruler.sig = ""; stopPlacing(); const b = $("bb-ruler"); if (b) b.setAttribute("aria-pressed", "true"); vp.request(); }, remove: removeRuler, get on() { return ruler.on; }, set mid(v) { ruler.mid = !!v; vp.request(); } }, // jumpstart-3d: place() goes through stopPlacing, which also releases Esc
    pickHandle,
    hoverHandle(e) {
      const h = pickHandle(e);
      if (h !== hot) { hot = h; vp.request(); }
      if (h) vp.canvas.style.cursor = "pointer";
      return !!h;
    },
    handleDown(e) { const h = pickHandle(e); return h ? startHandle(e, h) : false; },
    // Fusion-style: drag right = window (whole body inside), drag left = crossing
    screenRect,
    rubberDown(e, add, start, base, onPick) { drag = { kind: "rubber", start: start || vp.local(e), add, base: base || app.sel.slice(), fusion: true, onPick }; },
    refresh(kind) {
      if (kind === "mode" || !ribbon.querySelector(".bbar")) renderRibbon();
      updateRibbon();
      renderInspector(kind === "mode" || kind === "units" || kind === "shape-fit");
      closePopovers && kind === "mode" && closePopovers();
      vp.request();
    },
  };
  return api; // jumpstart-3d: grok move. expose the Move arming API
}
