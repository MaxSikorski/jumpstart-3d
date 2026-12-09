// Scan Studio (Makers): turn real objects into 3D models to print or change in JumpStart.
//  - Capture: this computer's camera or a phone's photos, with the printed scan mat (size-coded QR
//    codes: the pictures say where the camera was and how big everything is); or scans from depth
//    cameras and 3D scanners (Kinect, RealSense, iPhone/iPad LiDAR apps, Revopoint, Creality,
//    EinScan…), imported from the files their own software saves.
//  - Scans: line them up (automatically, or by three matching points) and merge them.
//  - Fix: brushes (inflate, deflate, smooth, flatten, pinch, pull, erase, paint) and repairs (fill
//    holes, smooth, remove crumbs, make solid, hollow, flat base, cut below, simplify).
//  - Finish: real size or a size you pick, then into the design, straight to the 3D Print Sim, or
//    saved as STL / OBJ / PLY (colors kept in OBJ and PLY).
// Basic / Normal / High: how much is shown, for different skills. Quick print does the lot.
// Everything runs on this computer: no internet, nothing uploaded.
import * as THREE from "three";
import { el, uid } from "./util.js";
import { store, nextSeq, IDENTITY } from "./store.js";
import { nextName } from "./ops.js";
import { packMesh, toB64, contentId, MESH_LIMIT } from "./meshimport.js";
import { detectCodes, solveView, matKnown, placeTags, parseMarker, MAT, camCenter, sharpness, grayOf, homography, poseFromH, refinePose, tagCorners, project } from "./scanvision.js";
import { backgroundMask, carve, biggestPiece, voxMesh, colorStart, colorAddView, colorFinish, remesh, fusePoints, vertexNormals, boundsOf } from "./scanrecon.js";
import { readScanFile, writePLY, writeOBJ, writeSTL } from "./scanio.js";
import { autoAlign, alignByPoints, applyM, applyR, pointNormals, dropStrays, thin } from "./scanalign.js";
import { dab, eraseAt, fillHoles, smoothAll, keepBiggest, simplifyColored, transferColors, meshInfo, openEdges, neighbours, pointBins, compact } from "./scanedit.js";
import { printSheets } from "./scanprint.js";
import { angDiff, adoptStream, cleanMesh, cleanParams, parseScanProject, trimUndo, voxelSize, unsavedWork, projectState, leaveLoss, workSnapshot, sameWork, savableScan, closeTurn, mayCloseAfterSave, PROJECT_LIMITS } from "./scanguard.js"; // jumpstart-3d: Scan Studio guard; asking before closing; project limits

const PREF = "jumpstart3d.scanstudio";
const MAX_PICS = 100; // pictures for one model (they are read one at a time, so memory stays small)
const MAX_SCANS = PROJECT_LIMITS.scans; // jumpstart-3d: the most scans in one project, held when adding and saving (a 33rd reopened as 32)
const LEVELS = [["basic", "Basic", "Step by step, with the fewest choices"], ["normal", "Normal", "Merge scans, more repair tools, quality choices"], ["high", "High", "Every setting: voxel size, carving, lens, alignment by points"]];
const QUALITY = { fast: { h: 1.4, tris: 60000, label: "Fast" }, good: { h: 0.9, tris: 150000, label: "Good" }, fine: { h: 0.6, tris: 300000, label: "Fine" } };
const DEVICES = [
  ["webcam", "📷 This computer's camera", "A webcam or a tablet's camera, live: put the object on the scan mat and turn it slowly while Scan Studio takes the pictures."],
  ["photos", "🖼️ Photos from a phone or camera", "Take 20 to 40 photos all the way round the object on the scan mat (some low, some higher), then choose them all here."],
  ["kinect", "🎮 Kinect (v1 or v2)", "Browsers can't read a Kinect's depth directly. Scan with a Kinect app on Windows (for example 3D Scan, Skanect, ReconstructMe or KScan3D), save the scan as PLY, OBJ or STL, then open the file here."],
  ["realsense", "🔷 Intel RealSense", "Record with the RealSense Viewer (or Dot3D, RecFusion and the like) and export a PLY point cloud or mesh, then open it here. Several PLYs from different sides can be lined up and merged."],
  ["lidar", "📱 iPhone / iPad LiDAR", "Use a scanning app (for example Polycam, Scaniverse, 3D Scanner App or KIRI Engine), export as GLB, OBJ, PLY or STL, and open it here. Colors come along."],
  ["scanner", "🛠️ A 3D scanner", "Revopoint, Creality, Shining 3D EinScan, Matter and Form, 3D Systems Sense, Artec and others: export from the scanner's own software as PLY, OBJ or STL (PLY and OBJ keep colors) and open it here."],
  ["file", "📂 Any scan file", "PLY, OBJ, STL, 3MF, GLB, XYZ, PTS, ASC, CSV, TXT or PCD."],
];
const TOOLS = [["view", "👆", "Turn view", "Drag to turn the view (right-drag also works with any tool)"], ["inflate", "⬆", "Inflate", "Push the surface out"], ["deflate", "⬇", "Deflate", "Push the surface in (dig out hollows the camera couldn't see)"], ["smooth", "〰", "Smooth", "Smooth bumps and noise"], ["flatten", "▭", "Flatten", "Flatten to the average surface"], ["pinch", "✣", "Pinch", "Draw the surface together: crisp edges and creases"], ["pull", "✋", "Pull", "Drag a patch of surface along"], ["erase", "⌫", "Erase", "Cut away triangles: stray bits, the table"], ["paint", "🖌", "Paint", "Paint color onto the scan"]];
const BASIC_TOOLS = ["view", "smooth", "inflate", "deflate", "pull", "erase"];

export function initScanStudio(app) {
  let ui = null;
  const prefs = (() => { try { return { level: "basic", quality: "good", color: true, ...JSON.parse(localStorage.getItem(PREF) || "{}") }; } catch (e) { return { level: "basic", quality: "good", color: true }; } })();
  const savePrefs = () => { try { localStorage.setItem(PREF, JSON.stringify(prefs)); } catch (e) {} };
  const lvl = () => prefs.level;
  const atLeast = (l) => ["basic", "normal", "high"].indexOf(prefs.level) >= ["basic", "normal", "high"].indexOf(l);

  // ------------------------------------------------------------------ opening and closing
  function open() {
    if (ui) return;
    if (app.command && app.advanced && app.advanced.cancel) { try { app.advanced.cancel(); } catch (e) {} }
    const root = el("div", { class: "s3d scan", id: "scanstudio", role: "dialog", "aria-label": "Scan Studio" });
    const bar = el("div", { class: "s3d-bar" });
    const canvas = el("canvas", { class: "s3d-canvas", id: "scan-canvas" });
    const live = el("div", { class: "sc-live", id: "sc-live", hidden: true });
    const lab = el("div", { class: "s3d-lab l", id: "sc-lab" }, el("b", {}, "Scan Studio"), el("span", {}, "Drag to turn · scroll or pinch to zoom · right-drag to slide"));
    const view3 = el("div", { class: "bk-view" }, canvas, live, lab);
    const side = el("aside", { class: "bk-side sc-side", id: "scan-side" });
    const panes = el("div", { class: "s3d-panes bk-panes" }, view3, side);
    root.append(bar, panes);
    document.body.append(root);
    document.body.classList.add("s3d-on");
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: false });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(getComputedStyle(document.body).getPropertyValue("--vp-bg").trim() || "#e9edf3");
    scene.add(new THREE.HemisphereLight(0xffffff, 0x8899aa, 1.25));
    const sun = new THREE.DirectionalLight(0xffffff, 1.3); sun.position.set(-1, -1.4, 2.6); scene.add(sun);
    const grid = new THREE.GridHelper(400, 40, 0xb7c3d3, 0xd5dde8); grid.rotation.x = Math.PI / 2; scene.add(grid);
    const cam = new THREE.PerspectiveCamera(36, 1, 0.5, 20000); cam.up.set(0, 0, 1);
    const world = new THREE.Group(), marks = new THREE.Group();
    scene.add(world, marks);
    ui = { root, bar, side, canvas, live, lab, view3, renderer, scene, cam, world, marks, grid, view: { az: -Math.PI * 0.6, el: 0.55, dist: 260, target: new THREE.Vector3(0, 0, 25) }, dirty: true, raf: 0, pointers: new Map(),
      tab: "capture", device: "webcam", scans: [], sel: null, tool: "view", brush: { size: 6, strength: 0.5, color: "#e4572e" }, undo: [], redo: [], frames: [], capture: null, picks: null, params: { votes: 2, tol: 0.5, focal: 0, cells: 0 }, saved: null }; // jumpstart-3d: saved: the snapshot last saved or opened (rf3-scan)
    const ro = new ResizeObserver(() => resize()); ro.observe(view3); ui.ro = ro;
    ui.onKey = (e) => {
      if (!ui) return;
      const typing = e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName); // jumpstart-3d
      if (typing && e.key !== "Escape") return;
      const mod = e.ctrlKey || e.metaKey;
      // jumpstart-3d: Escape in a field only leaves the field; Escape while working does nothing (it took the progress box
      // away); closing asks first when there are scans or pictures not saved (they live only in memory)
      if (e.key === "Escape" && typing) { e.target.blur(); }
      else if (e.key === "Escape" && ui.root.querySelector("#sc-busy")) { /* working: wait for it */ }
      else if (e.key === "Escape") { const m = ui.root.querySelector(".s3d-modal-back"); if (m) { if (m.id === "sc-leave") closeTurn(ui); m.remove(); } else if (ui.capture) stopCapture(); else requestClose(); }
      else if (mod && (e.key === "z" || e.key === "Z")) { e.shiftKey ? redoEdit() : undoEdit(); }
      else if (mod && e.key === "y") redoEdit();
      else if (e.key === "f" || e.key === "F") frame();
      else return;
      e.preventDefault(); e.stopPropagation();
    };
    addEventListener("keydown", ui.onKey, true);
    bindPointers();
    resize();
    renderBar(); renderSide();
    loop();
  }
  // jumpstart-3d: Close and Escape come here: scans and pictures not saved since the last Save project or Open project
  // are only in memory, so they get a choice first (save, keep working, or close and lose them)
  // jumpstart-3d: rf2-scan: `added` is the scan Add to my design just put in the design (it isn't lost, so it alone
  // doesn't ask), and `then` runs once the studio has closed (select the new body, open the 3D Print Sim)
  function requestClose(added = null, then = null) { // jumpstart-3d
    if (!ui) return;
    closeTurn(ui); // jumpstart-3d: rf5-scan: a later close request wins over an earlier Save-then-close still saving
    const loss = leaveLoss(ui, prefs, added);
    if (loss) askClose(loss, added, then); else { close(); if (then) then(); } // jumpstart-3d: rf2-scan
  }
  function askClose({ scans: nS, frames: nF, other }, added, then) { // jumpstart-3d: rf2-scan: counts from leaveLoss; rf3-scan: other
    if (ui.root.querySelector("#sc-leave")) return;
    if (ui.capture) stopCapture();
    const old = ui.root.querySelector(".s3d-modal-back"); if (old) old.remove();
    const mine = ui; // jumpstart-3d: rf2-scan: this session; a save that ends after it closed must not close a newer one
    const items = [nS ? `${nS}${added ? " other" : ""} scan${nS === 1 ? "" : "s"}` : "", nF ? `${nF} picture${nF === 1 ? "" : "s"}` : ""].filter(Boolean); // jumpstart-3d: rf2-scan
    if (other) items.push(items.length ? "other changes" : "changes to the project"); // jumpstart-3d: rf3-scan: saved settings changed, or saved scans or pictures removed
    const what = items.join(" and "), one = nS + nF === 1 && !other; // jumpstart-3d: rf3-scan
    const leave = () => { if (ui !== mine) return; close(); if (then) then(); }; // jumpstart-3d: rf2-scan
    const back = el("div", { class: "s3d-modal-back", id: "sc-leave" });
    const card = el("div", { class: "s3d-modal", role: "alertdialog", "aria-label": "Close Scan Studio" },
      el("h3", {}, "Close Scan Studio?"),
      el("p", {}, (added ? `${added.name} is in your design now. ` : "") + `Your ${what} ${one ? "is" : "are"} not saved anywhere: closing throws ${one ? "it" : "them"} away. Save the project (.jsscan) to carry on another day.`), // jumpstart-3d: rf2-scan
      el("div", { class: "s3d-modal-btns" },
        el("button", { class: "btn primary", id: "sc-leave-save", onclick: async () => {
          back.remove();
          const turn = ui.closeTurn; // jumpstart-3d: rf5-scan: the decision this save carries out
          let snap = null;
          try { snap = await saveProject(); } catch (e) { console.error(e); app.toast(String((e && e.message) || e), "err"); }
          // jumpstart-3d: rf3-scan: close only when the work is still exactly what the file holds (anything added or
          // changed while it saved stays open, unsaved); sameWork is false once this session has closed
          // jumpstart-3d: rf5-scan: and only while no later Close or Keep working came after this choice (that one wins)
          if (mayCloseAfterSave(ui, mine, turn, prefs, snap)) leave();
          else if (snap && ui === mine && ui.closeTurn === turn) app.toast("Something changed while the project was saved, so Scan Studio stayed open: save again to keep it.");
        } }, "Save project"),
        el("button", { class: "btn danger", id: "sc-leave-discard", onclick: () => { back.remove(); leave(); } }, "Close anyway"), // jumpstart-3d: rf2-scan
        el("button", { class: "btn", id: "sc-leave-stay", onclick: () => { closeTurn(ui); back.remove(); } }, "Keep working")));
    back.append(card); ui.root.append(back);
    setTimeout(() => { const b = card.querySelector("#sc-leave-stay"); if (b) b.focus(); }, 30);
  }
  function close() {
    if (!ui) return;
    stopCapture();
    cancelAnimationFrame(ui.raf);
    removeEventListener("keydown", ui.onKey, true);
    ui.ro.disconnect();
    for (const c of [...ui.world.children, ...ui.marks.children]) { c.geometry && c.geometry.dispose(); }
    ui.renderer.dispose();
    ui.root.remove();
    document.body.classList.remove("s3d-on");
    ui = null;
  }
  function resize() {
    const r = ui.view3.getBoundingClientRect();
    ui.renderer.setSize(Math.max(1, r.width), Math.max(1, r.height), false);
    ui.cam.aspect = Math.max(1, r.width) / Math.max(1, r.height); ui.cam.updateProjectionMatrix();
    ui.dirty = true;
  }
  function loop() {
    if (!ui) return;
    ui.raf = requestAnimationFrame(loop);
    if (!ui.dirty) return;
    ui.dirty = false;
    const v = ui.view, c = Math.cos(v.el);
    ui.cam.position.set(v.target.x + v.dist * c * Math.cos(v.az), v.target.y + v.dist * c * Math.sin(v.az), v.target.z + v.dist * Math.sin(v.el));
    ui.cam.lookAt(v.target);
    ui.renderer.render(ui.scene, ui.cam);
  }
  const redraw = () => { if (ui) ui.dirty = true; };

  // ------------------------------------------------------------------ the bar
  function renderBar() {
    const b = ui.bar; b.innerHTML = "";
    const grp = (label, ...kids) => el("div", { class: "s3d-grp" }, label ? el("small", {}, label) : null, ...kids);
    const seg = (id, items, cur, on) => el("div", { class: "seg s3d-seg", id }, ...items.map(([v, l, t]) => el("button", { "aria-pressed": String(cur === v), title: t || "", "data-v": v, onclick: () => on(v) }, l)));
    b.append(
      el("div", { class: "s3d-title" }, el("b", {}, "Scan Studio"), el("span", { class: "sc-sub" }, "3D scanning, all on this computer")),
      grp("Level", seg("sc-level", LEVELS, lvl(), (v) => { prefs.level = v; savePrefs(); if (v === "basic" && !BASIC_TOOLS.includes(ui.tool)) ui.tool = "view"; renderBar(); renderSide(); })),
      grp("", seg("sc-tab", [["capture", "1 · Capture", "Take pictures or open scans"], ...(atLeast("normal") ? [["scans", "2 · Scans", "Line up and merge scans"]] : []), ["fix", (atLeast("normal") ? "3" : "2") + " · Fix", "Brushes and repairs"], ["finish", (atLeast("normal") ? "4" : "3") + " · Finish", "Size, print, save"]], ui.tab, (v) => { ui.tab = v; renderBar(); renderSide(); })),
      el("span", { class: "s3d-sp" }),
      grp("", el("button", { class: "btn pri", id: "sc-quick", title: "Quick print: make the scan solid with a flat bottom, add it to your design and open the 3D Print Sim", onclick: () => quickPrint() }, "⚡ Quick print"),
        el("button", { class: "btn", id: "sc-markers", title: "Print the scan mat, scale tags or marker dots", onclick: () => markersDialog() }, "🖨 Markers"),
        el("button", { class: "btn", id: "sc-save", title: "Save the project: every picture and every scan (with colors), to carry on another day (.jsscan)", onclick: () => saveProject() }, "💾 Save project"),
        el("button", { class: "btn", id: "sc-openproj", title: "Open a saved Scan Studio project (.jsscan)", onclick: () => pickFiles(".jsscan", false, (fs) => fs[0] && openProject(fs[0])) }, "📂 Open project"),
        el("button", { class: "btn", id: "sc-fit", title: "See the whole scan (F)", onclick: () => frame() }, "Fit"),
        el("button", { class: "btn", id: "sc-close", title: "Close (Esc)", onclick: () => requestClose() }, "Close")), // jumpstart-3d: asks first when work isn't saved
    );
  }
  function setTab(t) { ui.tab = t; renderBar(); renderSide(); }

  // ------------------------------------------------------------------ the side panel
  function renderSide() {
    const s = ui.side; s.innerHTML = "";
    if (ui.tab === "capture") sideCapture(s);
    else if (ui.tab === "scans") sideScans(s);
    else if (ui.tab === "fix") sideFix(s);
    else sideFinish(s);
  }
  const H3 = (t) => el("h3", {}, t);
  const P = (t, cls = "sc-p") => el("p", { class: cls }, t);
  const btn = (id, label, title, fn, cls = "btn") => el("button", { class: cls, id, title, onclick: fn }, label);

  function sideCapture(s) {
    s.append(H3("Capture"));
    const dev = DEVICES.find((d) => d[0] === ui.device) || DEVICES[0];
    s.append(el("label", { class: "sc-field" }, el("small", {}, "Scan with"), el("select", { id: "sc-device", onchange: (e) => { ui.device = e.target.value; renderSide(); } }, ...DEVICES.map(([v, l]) => el("option", { value: v, selected: v === ui.device }, l)))));
    s.append(P(dev[2]));
    if (ui.device === "webcam") {
      s.append(btn("sc-start", ui.capture ? "■ Stop the camera" : "▶ Start the camera", "Start the camera and take pictures round the object", () => (ui.capture ? stopCapture() : startCapture()), "btn pri"));
      s.append(P("You need the printed scan mat (🖨 Markers). Turn the mat a little at a time; the ring fills as pictures are taken from all round. Then raise the camera and go round again."));
    } else if (ui.device === "photos") {
      s.append(btn("sc-photos", "Choose photos…", `Choose 20 to ${MAX_PICS} photos of the object on the scan mat`, () => pickFiles("image/*", true, (fs) => addPhotos(fs)), "btn pri"));
      s.append(P(`Up to ${MAX_PICS} photos (choose more later to add to them). Tips: the whole mat in every photo if you can, the object sharp, no flash glare. Low photos and higher ones; more photos give a closer shape.`));
    } else {
      s.append(btn("sc-open", "Open a scan file…", "Open a scan saved by the device's own software", () => pickFiles(".ply,.obj,.stl,.3mf,.glb,.xyz,.pts,.asc,.csv,.txt,.pcd", true, (fs) => importFiles(fs)), "btn pri"));
    }
    // the pictures so far
    if (ui.frames.length) {
      s.append(el("div", { class: "sc-box" }, el("b", { id: "sc-count" }, `${ui.frames.length} picture${ui.frames.length > 1 ? "s" : ""} (up to ${MAX_PICS})`), coverageSVG(ui.frames, 120),
        el("div", { class: "sc-row" }, btn("sc-build", "Make the 3D model", "Turn the pictures into a 3D model", () => buildFromFrames(), "btn pri"), btn("sc-clearpics", "Clear", "Start again with no pictures", () => { ui.frames = []; renderSide(); }))));
      if (atLeast("normal")) s.append(el("label", { class: "sc-field" }, el("small", {}, "Quality"), el("select", { id: "sc-quality", onchange: (e) => { prefs.quality = e.target.value; savePrefs(); } }, ...Object.entries(QUALITY).map(([k, q]) => el("option", { value: k, selected: k === prefs.quality }, q.label)))));
      s.append(el("label", { class: "check" }, el("input", { type: "checkbox", id: "sc-color", checked: prefs.color, onchange: (e) => { prefs.color = e.target.checked; savePrefs(); } }), "Colors from the pictures"));
      if (atLeast("high")) s.append(highParams());
    }
    // measuring with tags
    if (ui.device === "webcam") s.append(el("details", { class: "sc-det" }, el("summary", {}, "Measure with scale tags"), P("Print the scale tags, put two or more on or near an object, start the camera and tick Measure: each tag shows its size, and lines between them show how far apart they are (mm)."), el("label", { class: "check" }, el("input", { type: "checkbox", id: "sc-measure", checked: !!ui.measure, onchange: (e) => { ui.measure = e.target.checked; } }), "Measure")));
    s.append(scanList(false));
  }
  function highParams() {
    const p = ui.params;
    const num = (id, label, val, step, on, tip) => el("label", { class: "sc-field", title: tip }, el("small", {}, label), el("input", { type: "number", id, value: val, step, onchange: (e) => on(+e.target.value) }));
    return el("details", { class: "sc-det", open: true }, el("summary", {}, "Settings"),
      // jumpstart-3d: each setting is clamped by cleanParams, the same ranges a project file gets
      num("sc-p-cells", "Voxel size (mm, 0 = by quality)", p.cells, 0.1, (v) => (p.cells = cleanParams({ ...p, cells: v }, p).cells), "Smaller is finer and slower"),
      num("sc-p-votes", "Pictures needed to cut", p.votes, 1, (v) => (p.votes = cleanParams({ ...p, votes: v }, p).votes), "How many pictures must show bare mat before a bit is cut away (more: safer for thin parts)"),
      num("sc-p-tol", "Mat color tolerance (0–1)", p.tol, 0.05, (v) => (p.tol = cleanParams({ ...p, tol: v }, p).tol), "Higher counts more pixels as mat (shadows); lower keeps more of pale objects"),
      num("sc-p-focal", "Lens focal length (px, 0 = measure)", p.focal, 10, (v) => (p.focal = cleanParams({ ...p, focal: v }, p).focal), "Measured from the mat automatically; type it if you know it"));
  }

  // ------------------------------------------------------------------ scans list
  function scanList(full) {
    const box = el("div", { class: "sc-list", id: "sc-list" });
    if (!ui.scans.length) return box;
    box.append(el("small", {}, "Scans"));
    for (const sc of ui.scans) {
      const info = sc.mesh ? `${(sc.mesh.I.length / 3 / 1000).toFixed(1)}k triangles` : `${Math.round(sc.P.length / 3 / 1000)}k points`;
      box.append(el("div", { class: "sc-item" + (sc.id === ui.sel ? " on" : ""), "data-id": sc.id, onclick: (e) => { if (e.target.closest("button,input")) return; ui.sel = sc.id; renderSide(); highlight(); } },
        el("input", { type: "checkbox", title: "Show or hide", checked: sc.visible, onchange: (e) => { sc.visible = e.target.checked; sc.obj && (sc.obj.visible = sc.visible); redraw(); } }),
        el("span", { class: "sc-name" }, sc.name, el("i", {}, info + ((sc.mesh ? sc.mesh.C : sc.C) ? " · color" : ""))), // jumpstart-3d: a surface keeps its colors in sc.mesh.C
        full ? el("input", { type: "checkbox", class: "sc-pick", title: "Pick for lining up / merging", checked: !!sc.picked, onchange: (e) => { sc.picked = e.target.checked; } }) : null,
        el("button", { class: "btn sm", title: "Delete this scan", onclick: () => { removeScan(sc.id); } }, "✕")));
    }
    return box;
  }
  function sideScans(s) {
    s.append(H3("Scans"), P("Tick two or more scans, then line them up: the others move onto the first ticked one. Merging makes one surface from all of them."));
    s.append(scanList(true));
    const picked = () => ui.scans.filter((x) => x.picked);
    s.append(el("div", { class: "sc-row" },
      btn("sc-align", "Line up (auto)", "Move the ticked scans onto the first one, automatically", () => alignPicked()),
      atLeast("high") ? btn("sc-align3", "Line up by 3 points", "Click the same three spots on both scans", () => startPointAlign()) : null));
    s.append(el("div", { class: "sc-row" }, btn("sc-merge", "Merge into one", "Make one surface from the ticked scans", () => mergePicked(), "btn pri")));
    if (ui.picks) s.append(el("div", { class: "sc-box", id: "sc-picks" }, el("b", {}, "Line up by points"), P(ui.picks.msg), btn("sc-picks-cancel", "Cancel", "", () => { ui.picks = null; clearMarks(); renderSide(); })));
    void picked;
  }

  // ------------------------------------------------------------------ fix
  function sideFix(s) {
    const sc = cur();
    s.append(H3("Fix"));
    if (!sc) { s.append(P("Capture or open a scan first.")); return; }
    if (!sc.mesh) {
      s.append(P("This scan is points only. Make a surface from them first (strays are dropped)."), btn("sc-surface", "Make a surface", "Turn the points into a surface", () => surfaceFromPoints(sc), "btn pri"));
      s.append(fixPosition(sc));
      return;
    }
    const tools = TOOLS.filter((t) => atLeast("normal") || BASIC_TOOLS.includes(t[0]));
    s.append(el("small", {}, "Brushes"), el("div", { class: "sc-tools", id: "sc-tools" }, ...tools.map(([id, ic, name, tip]) => el("button", { class: "sc-tool", "aria-pressed": String(ui.tool === id), "data-tool": id, title: tip, onclick: () => { ui.tool = id; renderSide(); } }, el("span", {}, ic), name))));
    s.append(el("label", { class: "sc-field" }, el("small", {}, `Brush size ${ui.brush.size} mm`), el("input", { type: "range", id: "sc-size", min: 1, max: 40, step: 0.5, value: ui.brush.size, oninput: (e) => { ui.brush.size = +e.target.value; e.target.previousSibling.textContent = `Brush size ${ui.brush.size} mm`; } })));
    s.append(el("label", { class: "sc-field" }, el("small", {}, "Strength"), el("input", { type: "range", id: "sc-strength", min: 0.05, max: 1, step: 0.05, value: ui.brush.strength, oninput: (e) => { ui.brush.strength = +e.target.value; } })));
    if (ui.tool === "paint") s.append(el("label", { class: "sc-field" }, el("small", {}, "Paint color"), el("input", { type: "color", id: "sc-paint", value: ui.brush.color, oninput: (e) => { ui.brush.color = e.target.value; } })));
    s.append(el("div", { class: "sc-row" }, btn("sc-undo", "↶ Undo", "Undo (Ctrl+Z)", () => undoEdit()), btn("sc-redo", "↷ Redo", "Redo (Ctrl+Shift+Z)", () => redoEdit())));
    const info = meshInfo(sc.mesh);
    s.append(el("div", { class: "sc-box", id: "sc-info" }, el("b", {}, `${info.size.map((v) => v.toFixed(1)).join(" × ")} mm`), el("span", {}, `${info.tris.toLocaleString()} triangles · ${info.holes ? info.holes + " open edges (holes)" : "watertight ✓"}`)));
    s.append(el("small", {}, "Repairs"));
    const rep = el("div", { class: "sc-grid2" },
      btn("sc-fill", "Fill holes", "Close holes in the surface", () => edit("Fill holes", (m) => fillHoles(m, 2000).mesh)),
      btn("sc-smoothall", "Smooth all", "Smooth the whole surface a little", () => edit("Smooth", (m) => smoothAll(m, 2))),
      btn("sc-crumbs", "Remove crumbs", "Keep the biggest piece only", () => edit("Remove crumbs", (m) => keepBiggest(m).mesh)),
      btn("sc-solid", "Make solid", "Close every gap and fill it: watertight and printable", () => solidDialog(false)));
    if (atLeast("normal")) rep.append(btn("sc-hollow", "Hollow…", "Make it hollow with a wall (less plastic), with a drain hole", () => solidDialog(true)), btn("sc-simplify", "Simplify…", "Fewer triangles", () => simplifyDialog()));
    s.append(rep);
    s.append(fixPosition(sc));
  }
  function fixPosition(sc) {
    const box = el("div", { class: "sc-sub2" }, el("small", {}, "Position and size"));
    const rot = (ax, deg) => () => transformScan(sc, new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(...ax), (deg * Math.PI) / 180), "Turn");
    box.append(el("div", { class: "sc-row" }, btn("sc-rx", "⟲ X", "Turn 90° about X (stand it up / lay it down)", rot([1, 0, 0], 90)), btn("sc-ry", "⟲ Y", "Turn 90° about Y", rot([0, 1, 0], 90)), btn("sc-rz", "⟲ Z", "Turn 90° about Z", rot([0, 0, 1], 90)), btn("sc-floor", "On the table", "Put it on the table, in the middle", () => onTable(sc))));
    box.append(el("div", { class: "sc-row" }, el("label", { class: "sc-field", style: { flex: 1 } }, el("small", {}, "Cut away below (mm above the bottom)"), el("input", { type: "number", id: "sc-cutz", value: 0, step: 0.5, min: 0 })), btn("sc-cut", "Cut", "Cut off everything lower than this (the table, a stand)", () => { const v = +ui.side.querySelector("#sc-cutz").value; if (v > 0) cutBelow(sc, v); })));
    if (sc.source === "file") box.append(el("label", { class: "sc-field" }, el("small", {}, "The file's unit"), el("select", { id: "sc-unit", onchange: (e) => { const k = { mm: 1, cm: 10, m: 1000, in: 25.4 }[e.target.value] / ({ mm: 1, cm: 10, m: 1000, in: 25.4 }[sc.unitNow || "mm"]); sc.unitNow = e.target.value; transformScan(sc, new THREE.Matrix4().makeScale(k, k, k), "Unit"); } }, ...["mm", "cm", "m", "in"].map((u) => el("option", { value: u, selected: (sc.unitNow || "mm") === u }, u === "in" ? "inches" : u)))));
    return box;
  }

  // ------------------------------------------------------------------ finish
  function sideFinish(s) {
    const sc = cur();
    s.append(H3("Finish"));
    if (!sc || !sc.mesh) { s.append(P("Capture or open a scan (and make a surface) first.")); return; }
    const info = meshInfo(sc.mesh);
    s.append(el("div", { class: "sc-box" }, el("b", {}, "Size now"), el("span", { id: "sc-size-now" }, info.size.map((v) => v.toFixed(1)).join(" × ") + " mm")));
    s.append(el("div", { class: "sc-row" }, el("label", { class: "sc-field", style: { flex: 1 } }, el("small", {}, "Height (mm)"), el("input", { type: "number", id: "sc-height", value: info.size[2].toFixed(1), min: 1, step: 1 })), btn("sc-resize", "Resize", "Scale it evenly to this height", () => { const h = +ui.side.querySelector("#sc-height").value; if (h > 0 && info.size[2] > 0) transformScan(sc, new THREE.Matrix4().makeScale(h / info.size[2], h / info.size[2], h / info.size[2]), "Resize"); })));
    s.append(P(info.holes ? "⚠ It has holes: Make it printable closes them (or Fix › Make solid)." : "✓ Watertight: ready to print.", info.holes ? "sc-p warn" : "sc-p ok"));
    s.append(btn("sc-printable", "Make it printable", "Close holes, fill it, flat bottom, one piece", () => makePrintable(sc), "btn" + (info.holes ? " pri" : "")));
    s.append(el("small", {}, "Into JumpStart"));
    s.append(el("div", { class: "sc-row" }, btn("sc-add", "Add to my design", "Add the scan to your design as a shape to change, group, cut and print", () => addToDesign(sc, false), "btn pri"), btn("sc-addprint", "Add + 3D Print Sim", "Add it and open the 3D Print Sim", () => addToDesign(sc, true))));
    s.append(el("small", {}, "Save a file"));
    s.append(el("div", { class: "sc-row" }, btn("sc-stl", "STL", "For any slicer (no colors)", () => download(sc, "stl")), btn("sc-obj", "OBJ", "With colors (vertex colors)", () => download(sc, "obj")), btn("sc-ply", "PLY", "With colors", () => download(sc, "ply"))));
  }

  // ------------------------------------------------------------------ scans in the view
  const cur = () => ui && ui.scans.find((x) => x.id === ui.sel);
  // jumpstart-3d: at most MAX_SCANS scans, so every project saved opens again whole; false (with a message) when full
  function roomForScan() {
    if (ui.scans.length < MAX_SCANS) return true;
    app.toast(`There are already ${MAX_SCANS} scans (the most in one project). Delete or merge some first.`, "err");
    return false;
  }
  function addScan(sc) {
    if (!roomForScan()) return false; // jumpstart-3d
    sc.id = uid("scan"); sc.visible = true;
    sc.name = sc.name || "Scan " + (ui.scans.length + 1);
    ui.scans.push(sc); ui.sel = sc.id;
    rebuildObj(sc); frame();
    return true; // jumpstart-3d
  }
  function removeScan(id) {
    const i = ui.scans.findIndex((x) => x.id === id);
    if (i < 0) return;
    const sc = ui.scans[i];
    if (sc.obj) { ui.world.remove(sc.obj); sc.obj.geometry.dispose(); }
    ui.scans.splice(i, 1);
    if (ui.sel === id) ui.sel = ui.scans.length ? ui.scans[ui.scans.length - 1].id : null;
    renderSide(); redraw();
  }
  function rebuildObj(sc) {
    if (sc.obj) { ui.world.remove(sc.obj); sc.obj.geometry.dispose(); }
    const g = new THREE.BufferGeometry();
    if (sc.mesh) {
      g.setAttribute("position", new THREE.BufferAttribute(sc.mesh.V, 3));
      g.setIndex(new THREE.BufferAttribute(sc.mesh.I, 1));
      if (sc.mesh.C) g.setAttribute("color", new THREE.BufferAttribute(sc.mesh.C, 3, true));
      g.computeVertexNormals();
      sc.obj = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: sc.mesh.C ? 0xffffff : 0xc9b8a6, vertexColors: !!sc.mesh.C, roughness: 0.8, side: THREE.DoubleSide }));
    } else {
      g.setAttribute("position", new THREE.BufferAttribute(sc.P, 3));
      if (sc.C) g.setAttribute("color", new THREE.BufferAttribute(sc.C, 3, true));
      sc.obj = new THREE.Points(g, new THREE.PointsMaterial({ size: 1.2, sizeAttenuation: true, vertexColors: !!sc.C, color: sc.C ? 0xffffff : 0x5a6b7c }));
    }
    sc.obj.visible = sc.visible;
    sc.obj.userData.scan = sc.id;
    ui.world.add(sc.obj);
    sc.bins = null; sc.nb = null;
    redraw();
  }
  function refreshGeom(sc, topo = false) {
    if (topo || !sc.obj || !sc.mesh) { rebuildObj(sc); return; }
    const g = sc.obj.geometry;
    g.attributes.position.needsUpdate = true;
    if (sc.mesh.C) { if (!g.attributes.color) { rebuildObj(sc); return; } g.attributes.color.needsUpdate = true; }
    g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox();
    redraw();
  }
  function highlight() { redraw(); }
  function frame() {
    const vis = ui.scans.filter((s) => s.visible);
    if (!vis.length) { ui.view.target.set(0, 0, 25); ui.view.dist = 260; redraw(); return; }
    const b = new THREE.Box3();
    for (const s of vis) { s.obj.geometry.computeBoundingBox(); b.union(s.obj.geometry.boundingBox); }
    const c = b.getCenter(new THREE.Vector3()), r = b.getSize(new THREE.Vector3()).length() / 2 || 50;
    ui.view.target.copy(c); ui.view.dist = Math.max(30, r / Math.sin((ui.cam.fov * Math.PI) / 360) * 1.1);
    redraw();
  }

  // ------------------------------------------------------------------ edits with undo
  // jumpstart-3d: normals are kept too (a turn or a cut changed them and undo left them out of step), and undo is held to
  // a memory budget (scanguard UNDO_BYTES: 150 MB on phones and small-memory computers, 600 MB otherwise), oldest dropped first
  function snapshot(sc) { return { id: sc.id, mesh: sc.mesh ? { V: sc.mesh.V.slice(), I: sc.mesh.I.slice(), C: sc.mesh.C ? sc.mesh.C.slice() : null } : null, P: sc.P ? sc.P.slice() : null, C: sc.C ? sc.C.slice() : null, N: sc.N ? sc.N.slice() : null }; } // jumpstart-3d: N
  function pushUndo(sc) { ui.undo.push(snapshot(sc)); trimUndo(ui.undo); ui.redo = []; sc.edits = (sc.edits || 0) + 1; } // jumpstart-3d: byte budget; rf3-scan: the scan's own edit counter, for Close
  function restore(snap) { const sc = ui.scans.find((x) => x.id === snap.id); if (!sc) return null; const now = snapshot(sc); sc.edits = (sc.edits || 0) + 1; sc.mesh = snap.mesh; sc.P = snap.P; sc.C = snap.C; sc.N = snap.N || null; rebuildObj(sc); renderSide(); return now; } // jumpstart-3d: N; rf3-scan: edits
  function undoEdit() { const s = ui.undo.pop(); if (!s) return; const now = restore(s); if (now) { ui.redo.push(now); trimUndo(ui.redo); } } // jumpstart-3d: byte budget
  function redoEdit() { const s = ui.redo.pop(); if (!s) return; const now = restore(s); if (now) { ui.undo.push(now); trimUndo(ui.undo); } } // jumpstart-3d: byte budget
  async function edit(label, fn) {
    const sc = cur(); if (!sc || !sc.mesh) return;
    await busy(label + "…", async () => { pushUndo(sc); const m = fn(sc.mesh); if (m) sc.mesh = m; rebuildObj(sc); });
    renderSide();
  }
  function transformScan(sc, M, label) {
    pushUndo(sc);
    const e = M.elements;
    if (sc.mesh) { sc.mesh.V = applyM(e, sc.mesh.V); if (M.determinant() < 0) for (let t = 0; t < sc.mesh.I.length; t += 3) { const x = sc.mesh.I[t + 1]; sc.mesh.I[t + 1] = sc.mesh.I[t + 2]; sc.mesh.I[t + 2] = x; } }
    if (sc.P) { sc.P = applyM(e, sc.P); if (sc.N) sc.N = applyR(e, sc.N); }
    rebuildObj(sc); renderSide(); void label;
  }
  function onTable(sc) {
    const b = boundsOf(sc.mesh ? sc.mesh.V : sc.P);
    transformScan(sc, new THREE.Matrix4().makeTranslation(-(b.min[0] + b.max[0]) / 2, -(b.min[1] + b.max[1]) / 2, -b.min[2]), "On the table");
  }
  function cutBelow(sc, h) {
    pushUndo(sc);
    if (sc.mesh) {
      const b = boundsOf(sc.mesh.V), z = b.min[2] + h, V = sc.mesh.V, I = [];
      for (let t = 0; t < sc.mesh.I.length; t += 3) { const a = sc.mesh.I[t], bb = sc.mesh.I[t + 1], c = sc.mesh.I[t + 2]; if (V[a * 3 + 2] < z && V[bb * 3 + 2] < z && V[c * 3 + 2] < z) continue; I.push(a, bb, c); }
      sc.mesh = compact({ V: sc.mesh.V, I: Uint32Array.from(I), C: sc.mesh.C });
    } else {
      const b = boundsOf(sc.P), z = b.min[2] + h, keep = [];
      for (let p = 0; p < sc.P.length / 3; p++) if (sc.P[p * 3 + 2] >= z) keep.push(p);
      const t = thinPick(sc, keep); sc.P = t.P; sc.C = t.C; sc.N = t.N;
    }
    rebuildObj(sc); renderSide();
    app.toast("Cut. Fix › Make solid closes the bottom again.");
  }
  function thinPick(sc, keep) { const P = new Float32Array(keep.length * 3), C = sc.C ? new Uint8Array(keep.length * 3) : null, N = sc.N ? new Float32Array(keep.length * 3) : null; keep.forEach((p, i) => { for (let k = 0; k < 3; k++) { P[i * 3 + k] = sc.P[p * 3 + k]; if (C) C[i * 3 + k] = sc.C[p * 3 + k]; if (N) N[i * 3 + k] = sc.N[p * 3 + k]; } }); return { P, C, N }; }

  // ------------------------------------------------------------------ busy (progress) box
  async function busy(msg, fn) {
    const back = el("div", { class: "s3d-modal-back", id: "sc-busy" }, el("div", { class: "s3d-modal" }, el("h3", {}, "Working…"), el("p", { id: "sc-busy-msg" }, msg), el("div", { class: "sc-bar" }, el("i", { id: "sc-busy-bar" }))));
    ui.root.append(back);
    await new Promise((r) => setTimeout(r, 30));
    try { return await fn((t, m) => { const b = back.querySelector("#sc-busy-bar"); if (b) b.style.width = Math.round(t * 100) + "%"; if (m) back.querySelector("#sc-busy-msg").textContent = m; return new Promise((r) => setTimeout(r, 0)); }); }
    catch (e) { console.error(e); app.toast(String(e && e.message || e), "err"); return null; }
    finally { back.remove(); }
  }
  function modal(id, title, body, buttons) {
    const old = ui.root.querySelector(".s3d-modal-back"); if (old) old.remove();
    const back = el("div", { class: "s3d-modal-back", id }, el("div", { class: "s3d-modal" }, el("h3", {}, title), ...body, el("div", { class: "s3d-modal-btns" }, ...buttons.map(([l, fn, pri]) => el("button", { class: "btn" + (pri ? " pri" : ""), onclick: () => { if (fn() !== false) back.remove(); } }, l)), el("button", { class: "btn", onclick: () => back.remove() }, "Cancel"))));
    ui.root.append(back);
    return back;
  }

  // ------------------------------------------------------------------ markers to print
  function markersDialog() {
    const open = (kind, green) => {
      const html = printSheets(kind, { green });
      const w = window.open("", "_blank");
      if (w && w.document) { w.document.open(); w.document.write(html); w.document.close(); setTimeout(() => { try { w.focus(); } catch (e) {} }, 100); return; }
      // new windows blocked: print from a frame here
      const f = el("iframe", { class: "sc-printframe", title: "Markers to print" });
      document.body.append(f);
      f.srcdoc = html;
      f.onload = () => { try { f.contentWindow.print(); } catch (e) {} setTimeout(() => f.remove(), 60000); };
    };
    modal("sc-markers-dlg", "Print markers", [
      P("Print at 100% (Actual size), not Fit to page: the codes say their size in millimetres, so the scans come out the real size."),
      el("div", { class: "sc-grid2" },
        el("button", { class: "btn pri", id: "sc-print-mat", onclick: () => open("mat", false) }, "Scan mat (white)"),
        el("button", { class: "btn", id: "sc-print-matg", onclick: () => open("mat", true) }, "Scan mat (green)"),
        el("button", { class: "btn", id: "sc-print-tags", onclick: () => open("tags") }, "Scale tags"),
        el("button", { class: "btn", id: "sc-print-dots", onclick: () => open("dots") }, "Marker dots")),
      P("Scan mat: put the object in the middle and turn the mat while scanning. White for colorful objects, green for white or grey ones. Scale tags: QR codes that say their own size, for measuring and for bigger setups. Marker dots: stickers for hand-held 3D scanners that track dots."),
    ], []);
  }

  // ------------------------------------------------------------------ files
  function pickFiles(accept, multiple, cb) {
    const inp = el("input", { type: "file", accept, multiple: multiple || null, style: { display: "none" }, onchange: () => { cb([...inp.files]); inp.remove(); } });
    document.body.append(inp); inp.click();
  }
  async function importFiles(files) {
    for (const f of files) {
      if (!roomForScan()) break; // jumpstart-3d: before reading the file
      await busy("Reading " + f.name + "…", async (prog) => {
        const s = await readScanFile(f.name, new Uint8Array(await f.arrayBuffer()));
        await prog(0.5);
        const sc = { name: s.name, source: "file", unitNow: s.unit === "m" ? "mm" : "mm" };
        if (s.I && s.I.length) sc.mesh = { V: s.P, I: s.I, C: s.C };
        else { sc.P = s.P; sc.C = s.C; sc.N = s.N; }
        if (!addScan(sc)) return; // jumpstart-3d
        if (s.unit === "m") app.toast(f.name + ": it was in metres; now millimetres.");
        if (s.unit === "cm?") app.toast(f.name + ": it may be in centimetres. If it looks too small, change the unit in Fix.");
        // Basic: make the surface straight away
        if (!sc.mesh && !atLeast("normal")) await surfaceFromPoints(sc, prog);
      });
    }
    ui.tab = ui.scans.length > 1 && atLeast("normal") ? "scans" : "fix";
    renderBar(); renderSide();
  }
  async function surfaceFromPoints(sc, prog = null) {
    const run = async (p) => {
      let s = { P: sc.P, C: sc.C, N: sc.N };
      if (s.P.length / 3 > 400000) s = thin(s, 0.6);
      if (atLeast("normal") || s.P.length / 3 > 2000) s = dropStrays(s);
      if (p) await p(0.3, "Working out which way each point faces…");
      const N = s.N && s.N.length === s.P.length ? s.N : pointNormals(s.P);
      if (p) await p(0.6, "Making the surface…");
      const fz = fusePoints([{ P: s.P, N, C: s.C }], { cells: prefs.quality === "fine" ? 260 : prefs.quality === "fast" ? 140 : 200 });
      pushUndo(sc);
      sc.mesh = { V: fz.mesh.V, I: fz.mesh.I, C: fz.C };
      sc.P = null; sc.C = null; sc.N = null;
      rebuildObj(sc);
    };
    if (prog) await run(prog); else await busy("Making a surface…", run);
    renderSide();
  }

  // ------------------------------------------------------------------ live camera
  async function startCapture() {
    if (ui.capture) return;
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { app.toast("This browser can't use a camera here. Take photos with a phone and choose them instead.", "err"); return; }
    const video = el("video", { playsinline: true, muted: true, autoplay: true, id: "sc-video" });
    const ov = el("canvas", { class: "sc-ov", id: "sc-ov" });
    const hud = el("div", { class: "sc-hud", id: "sc-hud" }, "Starting the camera…");
    const ctrls = el("div", { class: "sc-ctrls" },
      el("label", { class: "check" }, el("input", { type: "checkbox", id: "sc-auto", checked: true }), "Auto"),
      el("button", { class: "btn", id: "sc-snap", title: "Take a picture now", onclick: () => { ui.capture.snapNow = true; } }, "📸 Take one"),
      el("select", { id: "sc-cam", style: { display: "none" }, onchange: (e) => { stopCapture(true); startCapture.call(null, e.target.value); } }),
      el("button", { class: "btn pri", id: "sc-done", onclick: () => { stopCapture(); setTab("capture"); } }, "Done"));
    ui.live.innerHTML = ""; ui.live.append(video, ov, hud, ctrls); ui.live.hidden = false;
    const mine = (ui.capture = { video, ov, hud, known: matKnown(), learnt: new Map(), fs: [], flip: false, mirVotes: 0, last: 0, timer: 0 }); // jumpstart-3d: this call's capture
    try {
      const deviceId = arguments[0];
      const stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: deviceId ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } } : { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } } });
      // jumpstart-3d: keep the stream only if this call's capture is still the open one (Done, Esc, Close or a second
      // Start while the browser asked for permission): otherwise its tracks stop, so no camera stays on after Close
      if (!adoptStream(ui, mine, stream)) return;
      mine.stream = stream; video.srcObject = stream; await video.play().catch(() => {}); // jumpstart-3d: mine, not ui.capture
      try { const devs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === "videoinput"); const sel = ui && ui.capture === mine && ui.live.querySelector("#sc-cam"); if (devs.length > 1 && sel) { sel.innerHTML = ""; devs.forEach((d, i) => sel.append(el("option", { value: d.deviceId }, d.label || "Camera " + (i + 1)))); sel.style.display = ""; } } catch (e) {} // jumpstart-3d: still ours
      if (!ui || ui.capture !== mine) return; // jumpstart-3d: stopped meanwhile (stopCapture already stopped mine.stream)
      renderSide();
      tick();
    } catch (e) {
      if (!ui || ui.capture !== mine) return; // jumpstart-3d: a newer capture owns the view now
      hud.textContent = e && e.name === "NotAllowedError" ? "The camera was blocked. Allow it in the address bar, or take photos with a phone and choose them." : "No camera found. Take photos with a phone and choose them instead.";
    }
  }
  function stopCapture(keepView = false) {
    if (!ui || !ui.capture) return;
    clearTimeout(ui.capture.timer);
    if (ui.capture.stream) ui.capture.stream.getTracks().forEach((t) => t.stop());
    ui.capture = null;
    if (!keepView) { ui.live.hidden = true; ui.live.innerHTML = ""; }
    renderSide(); redraw();
  }
  // a frame from the camera (or a photo) as pixels, at most `max` across, mirrored back if needed
  function grab(src, w0, h0, max, flip) {
    const k = Math.min(1, max / Math.max(w0, h0)), W = Math.round(w0 * k), H = Math.round(h0 * k);
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d", { willReadFrequently: true });
    if (flip) { x.translate(W, 0); x.scale(-1, 1); }
    x.drawImage(src, 0, 0, W, H);
    return { canvas: c, img: x.getImageData(0, 0, W, H) };
  }
  function tick() {
    const C = ui && ui.capture;
    if (!C) return;
    C.timer = setTimeout(() => {
      const v = C.video;
      if (v.videoWidth && v.readyState >= 2) {
        const { canvas, img } = grab(v, v.videoWidth, v.videoHeight, 1280, C.flip);
        const codes = detectCodes(img, { quick: true });
        const ours = codes.filter((c) => parseMarker(c.text));
        // a mirrored webcam: flip the pictures back (a mirror image can't give a camera position)
        if (ours.length) { const mir = ours.filter((c) => c.mir).length; C.mirVotes += mir > ours.length / 2 ? 1 : -1; if (C.mirVotes > 2 && !C.flip) { C.flip = true; C.mirVotes = 0; app.toast("This camera mirrors its picture: flipping it back."); } C.mirVotes = Math.max(-5, Math.min(5, C.mirVotes)); }
        const fMed = C.fs.length >= 3 ? [...C.fs].sort((a, b) => a - b)[C.fs.length >> 1] : null;
        const f = ui.params.focal || fMed;
        const sol = solveView(codes, img.width, img.height, C.known, f, { refineFocal: !f, matScale: 1 });
        if (sol && !f && sol.used.length >= 4) C.fs.push(sol.cam.f);
        if (sol) placeTags(codes, sol.cam, C.known, C.learnt);
        drawOverlay(C, img, codes, sol);
        // take a picture? (new angle, sharp, enough codes)
        const auto = ui.live.querySelector("#sc-auto");
        if (sol && sol.ok) {
          const ang = viewAngle(sol.cam);
          const sharp = sharpness(grayOf(img, 2));
          const isNew = !ui.frames.some((fr) => fr.ang && Math.abs(angDiff(fr.ang.az, ang.az)) < (ang.el > 60 ? 40 : 15) && Math.abs(fr.ang.el - ang.el) < 12);
          const want = ui.frames.length < MAX_PICS && (C.snapNow || (auto && auto.checked && isNew && sharp > 60 && Date.now() - C.last > 450));
          if (want) {
            C.snapNow = false; C.last = Date.now();
            canvas.toBlob((blob) => { if (!ui || ui.frames.length >= MAX_PICS) return; ui.frames.push({ blob, ang, W: img.width, H: img.height, flip: false }); flash(); if (ui.tab === "capture") renderSide(); }, "image/jpeg", 0.9);
          }
        } else if (C.snapNow) { C.snapNow = false; app.toast("Can't see enough of the mat: point the camera at it."); }
      }
      tick();
    }, 120);
  }
  // jumpstart-3d: angDiff comes from scanguard.js in closed form (this loop never ended for an angle like 1e19 from a .jsscan)
  function viewAngle(cam) { const c = camCenter(cam); return { az: (Math.atan2(c[1], c[0]) * 180) / Math.PI, el: (Math.atan2(c[2], Math.hypot(c[0], c[1])) * 180) / Math.PI }; }
  function flash() { const o = ui && ui.live.querySelector("#sc-hud"); if (o) { o.classList.add("snap"); setTimeout(() => o.classList.remove("snap"), 180); } }
  function drawOverlay(C, img, codes, sol) {
    const ov = C.ov, r = ui.live.getBoundingClientRect();
    ov.width = r.width; ov.height = r.height;
    const x = ov.getContext("2d");
    // the video is shown "cover": the same fit for the drawing
    const k = Math.max(r.width / img.width, r.height / img.height), ox = (r.width - img.width * k) / 2, oy = (r.height - img.height * k) / 2;
    const T = ([u, v]) => [ox + u * k, oy + v * k];
    x.lineWidth = 3;
    for (const c of codes) {
      const m = parseMarker(c.text);
      x.strokeStyle = m ? (m.kind === "mat" ? "#29d36a" : "#ffb020") : "#888";
      x.beginPath(); c.corners.forEach((p, i) => { const [a, b] = T(p); i ? x.lineTo(a, b) : x.moveTo(a, b); }); x.closePath(); x.stroke();
      if (m && m.kind === "tag") { const [a, b] = T(c.corners[0]); x.fillStyle = "#ffb020"; x.font = "bold 13px sans-serif"; x.fillText(m.size + " mm", a, b - 5); }
    }
    // measuring: distances between tags (each tag's own position from its size and the lens)
    if (ui.measure) {
      const f = ui.params.focal || (C.fs.length ? [...C.fs].sort((a, b) => a - b)[C.fs.length >> 1] : 0.85 * Math.max(img.width, img.height));
      const tags = codes.map((c) => ({ c, m: parseMarker(c.text) })).filter((t) => t.m && t.m.kind === "tag");
      const pos = tags.map((t) => { const sq = tagCorners(t.m.size), H = homography(sq, t.c.corners); if (!H) return null; const p0 = poseFromH(H, f, img.width / 2, img.height / 2); const p = refinePose({ ...p0, f, cx: img.width / 2, cy: img.height / 2 }, sq, t.c.corners); return { t, p: p.t, px: t.c.corners.reduce((s, q) => [s[0] + q[0] / 4, s[1] + q[1] / 4], [0, 0]) }; }).filter(Boolean);
      x.strokeStyle = "#ffb020"; x.fillStyle = "#fff"; x.font = "bold 14px sans-serif";
      for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) {
        const d = Math.hypot(pos[i].p[0] - pos[j].p[0], pos[i].p[1] - pos[j].p[1], pos[i].p[2] - pos[j].p[2]);
        const [a, b] = T(pos[i].px), [c, e] = T(pos[j].px);
        x.setLineDash([8, 6]); x.beginPath(); x.moveTo(a, b); x.lineTo(c, e); x.stroke(); x.setLineDash([]);
        const label = d.toFixed(0) + " mm"; const mx = (a + c) / 2, my = (b + e) / 2;
        x.fillStyle = "rgba(0,0,0,.65)"; x.fillRect(mx - 30, my - 12, 60, 20); x.fillStyle = "#fff"; x.fillText(label, mx - 24, my + 3);
      }
    }
    // the coverage ring
    const R = 54, cx = r.width - R - 16, cy = r.height - R - 64;
    x.save(); x.translate(cx, cy);
    x.fillStyle = "rgba(0,0,0,.45)"; x.beginPath(); x.arc(0, 0, R + 8, 0, Math.PI * 2); x.fill();
    const bands = [[15, 40, R * 0.95, R * 0.7], [40, 65, R * 0.66, R * 0.42], [65, 91, R * 0.38, R * 0.12]];
    for (const [e0, e1, ro, ri] of bands) for (let s = 0; s < 24; s++) {
      const a0 = (s / 24) * Math.PI * 2, a1 = ((s + 1) / 24) * Math.PI * 2;
      const got = ui.frames.some((fr) => fr.ang && fr.ang.el >= e0 && fr.ang.el < e1 && Math.abs(angDiff(((fr.ang.az + 360) % 360), (s + 0.5) * 15)) < 7.5 + (e0 >= 65 ? 30 : 0));
      x.fillStyle = got ? "#29d36a" : "rgba(255,255,255,.18)";
      x.beginPath(); x.arc(0, 0, ro, -a0, -a1, true); x.arc(0, 0, ri, -a1, -a0, false); x.closePath(); x.fill();
    }
    if (sol) { const a = viewAngle(sol.cam); const t = (-a.az * Math.PI) / 180, rr = a.el < 40 ? R * 0.82 : a.el < 65 ? R * 0.54 : R * 0.25; x.fillStyle = "#ffb020"; x.beginPath(); x.arc(Math.cos(t) * rr, Math.sin(t) * rr, 5, 0, Math.PI * 2); x.fill(); }
    x.restore();
    const n = ui.frames.length, target = lvl() === "high" ? 48 : lvl() === "normal" ? 36 : 24;
    const hint = !codes.length ? "Point the camera at the scan mat." : !sol ? "Keep more of the mat's codes in view." : n < target * 0.5 ? "Turn the mat slowly (or walk round it): pictures are taken as new angles fill the ring." : n < target ? "Now hold the camera higher and go round again." : "Plenty of pictures: press Done, then Make the 3D model.";
    C.hud.textContent = `${n} picture${n === 1 ? "" : "s"} · ${hint}`;
  }

  // ------------------------------------------------------------------ photos
  async function addPhotos(files) {
    files = files.filter((f) => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic|bmp|gif)$/i.test(f.name));
    const room = MAX_PICS - ui.frames.length;
    if (room <= 0) { app.toast(`There are already ${MAX_PICS} pictures (the most for one model). Clear some first.`, "err"); return; }
    if (files.length > room) { app.toast(`Only ${room} more picture${room > 1 ? "s" : ""} fit (${MAX_PICS} at most): the first ${room} are added.`); files = files.slice(0, room); }
    await busy("Reading photos…", async (prog) => {
      for (let i = 0; i < files.length; i++) {
        await prog(i / files.length, `Reading photo ${i + 1} of ${files.length}…`);
        let bmp;
        try { bmp = await createImageBitmap(files[i]); } catch (e) { app.toast(`${files[i].name}: this picture can't be read here (save it as JPEG or PNG).`, "err"); continue; }
        const { canvas, img } = grab(bmp, bmp.width, bmp.height, 1600, false);
        if (bmp.close) bmp.close();
        const blob = await new Promise((r) => canvas.toBlob(r, "image/jpeg", 0.92));
        ui.frames.push({ blob, W: img.width, H: img.height, photo: true, name: files[i].name });
      }
    });
    renderSide();
    app.toast(`${files.length} photo${files.length > 1 ? "s" : ""} added. Make the 3D model when you have them all.`);
  }
  async function frameImage(fr, max, flip = false) {
    const bmp = await createImageBitmap(fr.blob);
    const r = grab(bmp, bmp.width, bmp.height, max, flip).img;
    if (bmp.close) bmp.close();
    return r;
  }

  // ------------------------------------------------------------------ pictures → model
  async function buildFromFrames() {
    if (ui.frames.length < 6) { app.toast("Take at least 6 pictures (20 or more is best) all round the object.", "err"); return; }
    if (!roomForScan()) return; // jumpstart-3d: before the long work, not after
    const q = QUALITY[prefs.quality] || QUALITY.good;
    const h = ui.params.cells > 0 ? voxelSize([2 * MAT.area, 2 * MAT.area, 150], ui.params.cells) : lvl() === "basic" ? QUALITY.good.h : q.h; // jumpstart-3d: a typed voxel size stays inside the memory budget
    // pictures are read one at a time (up to 100): codes at full detail, then only a small mask
    // of each is kept for carving, and colors are added picture by picture at the end
    const SMALL = 960;
    const result = await busy("Finding the codes in each picture…", async (prog) => {
      const known = matKnown(), learnt = new Map(), views = [], nF = ui.frames.length;
      // 1) codes in every picture
      for (let i = 0; i < nF; i++) {
        await prog((i / nF) * 0.35, `Finding the codes: picture ${i + 1} of ${nF}`);
        const fr = ui.frames[i];
        let img = await frameImage(fr, 1600), flip = false;
        let codes = detectCodes(img);
        const ours = codes.filter((c) => parseMarker(c.text));
        // a mirrored camera's pictures: flip them back
        if (ours.length && ours.filter((c) => c.mir).length > ours.length / 2) { flip = true; img = await frameImage(fr, 1600, true); codes = detectCodes(img); }
        views.push({ fr, codes, W: img.width, H: img.height, flip });
        img = null;
      }
      // 2) the lens, then every camera
      await prog(0.36, "Working out where the camera was for each picture…");
      let f = ui.params.focal || 0;
      if (!f) {
        const fs = [];
        for (const v of views) { const s2 = solveView(v.codes, v.W, v.H, known, null, { refineFocal: true, matScale: 1 }); if (s2 && s2.used.length >= 4) fs.push(s2.cam.f / v.W); }
        if (fs.length) { fs.sort((a2, b2) => a2 - b2); f = fs[fs.length >> 1]; } else f = 0.85;
      } else f = f / views[0].W;
      for (let pass = 0; pass < 2; pass++) for (const v of views) {
        const s2 = solveView(v.codes, v.W, v.H, known, f * v.W, { matScale: 1 });
        v.sol = s2 && s2.ok ? s2 : null;
        if (v.sol) placeTags(v.codes, v.sol.cam, known, learnt);
      }
      const good = views.filter((v) => v.sol);
      if (good.length < 5) throw new Error(`Only ${good.length} of the pictures show enough of the scan mat. Take pictures with more of the mat's codes in view (print it at 100%).`);
      // 3) which pixels are bare mat, on a smaller copy of each picture
      const small = async (v) => {
        const img = await frameImage(v.fr, SMALL, v.flip), k = img.width / v.W, c = v.sol.cam;
        return { img, cam: { R: c.R, t: c.t, f: c.f * k, cx: c.cx * k, cy: c.cy * k } };
      };
      const vs = [];
      for (let i = 0; i < good.length; i++) {
        await prog(0.4 + (i / good.length) * 0.2, `Finding the object in picture ${i + 1} of ${good.length}`);
        const { img, cam } = await small(good[i]);
        const mask = backgroundMask({ cam, img, matW: MAT.w, matH: MAT.h, codes: MAT.codes.map(([x, y]) => [x, y, MAT.code]) }, { tol: ui.params.tol });
        vs.push({ cam, mask, W: img.width, H: img.height, v: good[i] });
      }
      // 4) carving
      await prog(0.62, `Carving the shape from ${vs.length} pictures…`);
      const box = { min: [-MAT.area, -MAT.area, 0], max: [MAT.area, MAT.area, 150] };
      const G = await carve(vs, box, h, { votes: ui.params.votes }, (t) => prog(0.62 + t * 0.2, `Carving the shape from ${vs.length} pictures…`));
      G.a = biggestPiece(G, G.a);
      const m = voxMesh(G, G.a, 1);
      if (m.I.length < 12) throw new Error("Nothing was left after carving. Is the object in the middle of the mat, and different in color from it? (White or grey objects: use the green mat.)");
      smoothAll({ V: m.V, I: m.I }, 1);
      // 5) colors, a picture at a time
      let C = null;
      if (prefs.color) {
        const st = colorStart(m);
        for (let i = 0; i < vs.length; i++) {
          await prog(0.84 + (i / vs.length) * 0.1, `Coloring from picture ${i + 1} of ${vs.length}`);
          const { img } = await small(vs[i].v);
          colorAddView(st, m, { cam: vs[i].cam, img, mask: vs[i].mask });
        }
        C = colorFinish(st, m);
      }
      let mesh = { V: m.V, I: m.I, C };
      const cap = lvl() === "basic" ? QUALITY.good.tris : q.tris;
      if (mesh.I.length / 3 > cap) { await prog(0.95, "Tidying the triangles…"); mesh = simplifyColored(mesh, cap); }
      return { mesh, used: good.length, all: views.length };
    });
    if (!result) return;
    addScan({ name: "Photo scan " + (ui.scans.filter((x) => x.source === "photos").length + 1), mesh: result.mesh, source: "photos" });
    app.toast(`3D model made from ${result.used} of ${result.all} pictures` + (result.used < result.all ? ` (${result.all - result.used} didn't show enough of the mat)` : "") + ". Fix it up, or Quick print.");
    ui.tab = "fix"; renderBar(); renderSide();
  }

  // ------------------------------------------------------------------ project files
  // A Scan Studio project (.jsscan): every picture and every scan (with colors), the level and the
  // settings, so a scan can be finished another day or on another computer. One file: a short
  // header, a description (JSON), then the pictures and the numbers one after another.
  async function saveProject() {
    if (!ui.frames.length && !ui.scans.length) { app.toast("Nothing to save yet: take pictures or open a scan first.", "err"); return; }
    // jumpstart-3d: the same limits as opening, so a saved project always opens whole
    if (ui.scans.length > MAX_SCANS || ui.frames.length > MAX_PICS) { app.toast(`A project holds at most ${MAX_SCANS} scans and ${MAX_PICS} pictures (this has ${ui.scans.length} and ${ui.frames.length}). Delete or merge some, then save.`, "err"); return; }
    // jumpstart-3d: rf2-scan: the file is projectState as it is now, taken before the pictures are read (the one source the
    // Close check also uses), and nothing below reads `ui` again: if this session closes and a new one opens while the
    // pictures are read, the file is still this session's work and the new session is left alone
    const mine = ui, state = projectState(ui, prefs), snap = workSnapshot(ui, prefs, state); // jumpstart-3d: rf3-scan: the snapshot this save writes
    const sel = (ui.scans.find((x) => x.id === ui.sel) || {}).name; // jumpstart-3d: rf2-scan
    // jumpstart-3d: rf5-scan: a scan cut down to nothing is left out (opening would drop it), so what is written always opens
    const keep = state.scans.filter(savableScan), empty = state.scans.length - keep.length;
    if (!state.frames.length && !keep.length) { app.toast("Nothing to save: the scan" + (empty === 1 ? " has" : "s have") + " no points or triangles left. Undo the cut, or open a scan first.", "err"); return; }
    const parts = [], meta = { ...state, frames: [], scans: [] };
    let off = 0;
    const put = (u8) => { const r = { off, len: u8.byteLength }; parts.push(u8); off += u8.byteLength; return r; };
    const arr = (a) => (a ? { ...put(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)), type: a.constructor.name } : null);
    for (const fr of state.frames) meta.frames.push({ ...fr, img: put(new Uint8Array(await fr.img.arrayBuffer())) }); // jumpstart-3d: rf2-scan
    for (const sc of keep) meta.scans.push({ ...sc, V: arr(sc.V), I: arr(sc.I), MC: arr(sc.MC), P: arr(sc.P), C: arr(sc.C), N: arr(sc.N) }); // jumpstart-3d: rf2-scan
    const head = new TextEncoder().encode(JSON.stringify(meta));
    const magic = new TextEncoder().encode("JS3DSCAN1\n"), len = new Uint8Array(4);
    new DataView(len.buffer).setUint32(0, head.length, true);
    const blob = new Blob([magic, len, head, ...parts], { type: "application/octet-stream" });
    const name = sel || "Scan project"; // jumpstart-3d: rf2-scan: read before the awaits
    const a = el("a", { href: URL.createObjectURL(blob), download: name.replace(/[\\/:*?"<>|]/g, "_") + ".jsscan" });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    mine.saved = snap; // jumpstart-3d: rf3-scan: exactly what the file holds is saved (this session's; anything added meanwhile isn't)
    const nF = state.frames.length, nS = keep.length; // jumpstart-3d: rf2-scan: what the file holds (rf5-scan: empty scans left out)
    app.toast(`Project saved (${nF} picture${nF === 1 ? "" : "s"}, ${nS} scan${nS === 1 ? "" : "s"}, ${(blob.size / 1048576).toFixed(1)} MB).` + (empty ? ` ${empty} empty scan${empty === 1 ? " was" : "s were"} left out.` : "") + " Open it again with 📂 Open project."); // jumpstart-3d: rf2-scan; rf5-scan
    return snap; // jumpstart-3d: rf3-scan: for the Close prompt's sameWork check
  }
  async function openProject(file) {
    const r = await busy("Opening the project…", async () => {
      // jumpstart-3d: the whole file is read and checked by scanguard.parseScanProject first (known fields, allowed number
      // types, byte ranges inside the file, clean triangles, at most MAX_PICS pictures, settings clamped); what is open now
      // is replaced only when it all reads, so a damaged file leaves the user's scans and undo as they were
      const meta = parseScanProject(new Uint8Array(await file.arrayBuffer()), { maxPics: MAX_PICS, params: ui.params });
      // replace what is open now
      for (const sc of [...ui.scans]) removeScan(sc.id);
      ui.undo = []; ui.redo = [];
      ui.frames = meta.frames.map((f) => ({ blob: new Blob([f.img], { type: "image/jpeg" }), W: f.W, H: f.H, ang: f.ang, photo: f.photo, name: f.name })); // jumpstart-3d: checked frames
      Object.assign(prefs, { level: meta.level || prefs.level, quality: meta.quality || prefs.quality, color: meta.color }); savePrefs(); // jumpstart-3d: known choices only
      if (meta.params) Object.assign(ui.params, meta.params); // jumpstart-3d: four clamped settings
      if (meta.device) ui.device = meta.device;
      if (meta.dropped.empty) app.toast(`${meta.dropped.empty} scan${meta.dropped.empty === 1 ? " had" : "s had"} no points or triangles left, so ${meta.dropped.empty === 1 ? "it was" : "they were"} left out.`); // jumpstart-3d: rf5-scan
      if (meta.dropped.frames || meta.dropped.scans) app.toast(`That project holds more than this app opens: only the first ${MAX_PICS} pictures and ${MAX_SCANS} scans were opened.`); // jumpstart-3d: scans too (they went without a word)
      for (const s2 of meta.scans) {
        const sc = { name: s2.name, source: s2.source, unitNow: s2.unitNow }; // jumpstart-3d: cleaned fields
        if (s2.mesh) sc.mesh = s2.mesh; // jumpstart-3d: arrays already read and checked
        else { sc.P = s2.P; sc.C = s2.C; sc.N = s2.N; }
        addScan(sc);
        const last = ui.scans[ui.scans.length - 1];
        last.visible = s2.visible !== false; if (last.obj) last.obj.visible = last.visible;
      }
      ui.saved = workSnapshot(ui, prefs); // jumpstart-3d: just opened: nothing to lose yet (rf3-scan)
      return meta;
    });
    if (!r) return;
    ui.tab = ui.scans.length ? "fix" : "capture";
    renderBar(); renderSide(); frame();
    app.toast(`Project opened: ${ui.frames.length} picture${ui.frames.length === 1 ? "" : "s"}, ${ui.scans.length} scan${ui.scans.length === 1 ? "" : "s"}.`);
  }

  // ------------------------------------------------------------------ lining up and merging
  const cloudOf = (sc) => (sc.mesh ? sc.mesh.V : sc.P);
  async function alignPicked() {
    const list = ui.scans.filter((x) => x.picked);
    if (list.length < 2) { app.toast("Tick two or more scans first.", "err"); return; }
    await busy("Lining up…", async (prog) => {
      const dst = cloudOf(list[0]);
      for (let i = 1; i < list.length; i++) {
        await prog(i / list.length, `Lining up ${list[i].name}…`);
        const src = cloudOf(list[i]);
        const r = autoAlign(subsample(src, 30000), subsample(dst, 60000));
        transformScan(list[i], new THREE.Matrix4().fromArray(r.M), "Line up");
        app.toast(`${list[i].name}: lined up (${Math.round(r.overlap * 100)}% overlap, ${r.rms.toFixed(2)} mm apart).`);
      }
    });
  }
  function subsample(P, n) { const k = Math.max(1, Math.floor(P.length / 3 / n)); if (k === 1) return P; const out = new Float32Array(Math.floor(P.length / 3 / k) * 3); for (let i = 0, j = 0; j < out.length; i += k, j += 3) { out[j] = P[i * 3]; out[j + 1] = P[i * 3 + 1]; out[j + 2] = P[i * 3 + 2]; } return out; }
  async function mergePicked() {
    const list = ui.scans.filter((x) => x.picked);
    if (list.length < 2) { app.toast("Tick two or more scans first.", "err"); return; }
    if (!roomForScan()) return; // jumpstart-3d: before the long work, not after
    const r = await busy("Merging…", async (prog) => {
      const clouds = [];
      for (const sc of list) {
        if (sc.mesh) clouds.push({ P: sc.mesh.V, N: vertexNormals(sc.mesh.V, sc.mesh.I), C: sc.mesh.C });
        else clouds.push({ P: sc.P, N: sc.N && sc.N.length === sc.P.length ? sc.N : pointNormals(sc.P), C: sc.C });
      }
      if (clouds.some((c) => !c.C)) clouds.forEach((c) => { if (!c.C) c.C = new Uint8Array(c.P.length).fill(200); });
      await prog(0.4, "Making one surface…");
      return fusePoints(clouds, { cells: prefs.quality === "fine" ? 280 : 200 });
    });
    if (!r) return;
    for (const sc of list) { sc.visible = false; sc.picked = false; sc.obj && (sc.obj.visible = false); }
    addScan({ name: "Merged scan", mesh: { V: r.mesh.V, I: r.mesh.I, C: r.C }, source: "merge" });
    app.toast("Merged. The originals are hidden (tick them to see them). Fix › Make solid closes any gaps.");
    renderSide();
  }
  function startPointAlign() {
    const list = ui.scans.filter((x) => x.picked);
    if (list.length !== 2) { app.toast("Tick exactly two scans.", "err"); return; }
    ui.picks = { a: list[0], b: list[1], pa: [], pb: [], msg: `Click three spots on ${list[0].name} (the one that stays).` };
    ui.tool = "view"; renderSide();
  }
  function pickPoint(hit) {
    const pk = ui.picks, sc = ui.scans.find((x) => x.id === hit.object.userData.scan);
    const onA = sc === pk.a, onB = sc === pk.b;
    if (pk.pa.length < 3 && onA) pk.pa.push(hit.point.toArray());
    else if (pk.pa.length >= 3 && pk.pb.length < 3 && onB) pk.pb.push(hit.point.toArray());
    else return;
    addMark(hit.point, pk.pb.length ? 0xffb020 : 0x29d36a);
    if (pk.pa.length < 3) pk.msg = `Spot ${pk.pa.length + 1} of 3 on ${pk.a.name}.`;
    else if (pk.pb.length < 3) pk.msg = `Now the same three spots, in the same order, on ${pk.b.name} (${pk.pb.length} of 3).`;
    else {
      const r = alignByPoints(pk.pb, pk.pa, subsample(cloudOf(pk.b), 30000), subsample(cloudOf(pk.a), 60000));
      transformScan(pk.b, new THREE.Matrix4().fromArray(r.M), "Line up by points");
      app.toast(`Lined up (${r.rms.toFixed(2)} mm apart).`);
      ui.picks = null; clearMarks();
    }
    renderSide();
  }
  function addMark(p, color) { const m = new THREE.Mesh(new THREE.SphereGeometry(1.6, 16, 12), new THREE.MeshBasicMaterial({ color, depthTest: false })); m.position.copy(p); m.renderOrder = 10; ui.marks.add(m); redraw(); }
  function clearMarks() { for (const c of [...ui.marks.children]) { ui.marks.remove(c); c.geometry.dispose(); } redraw(); }

  // ------------------------------------------------------------------ solid, hollow, simplify
  function solidDialog(hollow) {
    const sc = cur(); if (!sc || !sc.mesh) return;
    const f = (id, label, val, step, tip) => el("label", { title: tip }, label, el("input", { type: "number", id, value: val, step, min: 0 }));
    modal("sc-solid-dlg", hollow ? "Hollow" : "Make solid", [
      P(hollow ? "Makes it hollow inside with a wall all round (less plastic, quicker to print). A drain hole in the bottom lets resin or powder out." : "Closes every gap up to the size below, fills the inside and makes it one watertight piece."),
      el("div", { class: "row3" }, f("sc-gap", "Close gaps up to (mm)", 3, 0.5, "Holes bigger than this stay open"), f("sc-flat", "Flat bottom (mm)", 0.6, 0.2, "Cut this much off the bottom so it sits flat (0 = no)"),
        hollow ? f("sc-wall", "Wall (mm)", 2, 0.2, "How thick the wall is") : null, hollow ? f("sc-drain", "Drain hole (mm)", 0, 0.5, "0 = none") : null),
    ], [[hollow ? "Hollow it" : "Make solid", () => { const g = (id) => +(ui.root.querySelector("#" + id) || { value: 0 }).value; doSolid({ gap: g("sc-gap"), flat: g("sc-flat"), hollow: hollow ? Math.max(0.4, g("sc-wall")) : 0, drain: hollow ? g("sc-drain") : 0 }); }, true]]);
  }
  async function doSolid(o) {
    const sc = cur(); if (!sc || !sc.mesh) return;
    await busy(o.hollow ? "Hollowing…" : "Making it solid…", async () => {
      const cells = ui.params.cells > 0 ? null : prefs.quality === "fine" ? 260 : prefs.quality === "fast" ? 140 : 200;
      const bb = boundsOf(sc.mesh.V), pad = 2 * Math.max(0, o.gap || 0); // jumpstart-3d: a typed voxel size stays inside the memory budget
      const r = remesh(sc.mesh, { gap: o.gap, flat: o.flat, hollow: o.hollow, drain: o.drain, cells, h: ui.params.cells > 0 ? voxelSize(bb.size.map((x) => x + pad), ui.params.cells) : undefined });
      pushUndo(sc);
      const C = transferColors(sc.mesh, r.mesh);
      let m = { V: r.mesh.V, I: r.mesh.I, C };
      const cap = (QUALITY[prefs.quality] || QUALITY.good).tris;
      if (m.I.length / 3 > cap) m = simplifyColored(m, cap);
      sc.mesh = m;
      rebuildObj(sc);
    });
    renderSide();
  }
  function simplifyDialog() {
    const sc = cur(); if (!sc || !sc.mesh) return;
    modal("sc-simp-dlg", "Simplify", [P(`It has ${(sc.mesh.I.length / 3).toLocaleString()} triangles. Fewer is quicker to edit and print; too few loses detail.`), el("div", { class: "row3" }, el("label", {}, "Triangles", el("input", { type: "number", id: "sc-tris", value: Math.min(sc.mesh.I.length / 3, 50000), step: 1000, min: 500 })))],
      [["Simplify", () => { const n = +ui.root.querySelector("#sc-tris").value; edit("Simplify", (m) => simplifyColored(m, Math.max(500, n))); }, true]]);
  }
  async function makePrintable(sc) { ui.sel = sc.id; await doSolid({ gap: 3, flat: 0.6, hollow: 0, drain: 0 }); }

  // ------------------------------------------------------------------ into JumpStart, and files
  function avgColor(m) { if (!m.C) return "#c9b8a6"; let r = 0, g = 0, b = 0; const n = m.C.length / 3; for (let p = 0; p < n; p++) { r += m.C[p * 3]; g += m.C[p * 3 + 1]; b += m.C[p * 3 + 2]; } return "#" + [r, g, b].map((v) => Math.round(v / n).toString(16).padStart(2, "0")).join(""); }
  function addToDesign(sc, print) {
    if (!sc || !sc.mesh) return null;
    // jumpstart-3d: only triangles whose corners are real, finite points go into the design (a bad index or NaN made the
    // kernel's solid fail and was saved with the design)
    let m = cleanMesh(sc.mesh);
    if (!m) { app.toast("That scan has no usable triangles to add.", "err"); return null; }
    if (m.I.length / 3 > MESH_LIMIT) m = simplifyColored(m, MESH_LIMIT);
    const b = boundsOf(m.V);
    // sitting on the workplane, in the middle
    const V = new Float32Array(m.V.length);
    for (let i = 0; i < V.length; i += 3) { V[i] = m.V[i] - (b.min[0] + b.max[0]) / 2; V[i + 1] = m.V[i + 1] - (b.min[1] + b.max[1]) / 2; V[i + 2] = m.V[i + 2] - b.min[2]; }
    const ids = [];
    store.update((doc) => {
      doc.assets = doc.assets || {};
      const bytes = packMesh({ V, I: m.I }), id = contentId(bytes);
      if (!doc.assets[id]) doc.assets[id] = { kind: "mesh", name: sc.name, data: toB64(bytes) };
      const body = { id: uid("b"), name: nextName(doc, sc.name), seq: nextSeq(doc), color: avgColor(m), hole: false, hidden: false, m: IDENTITY.slice(), node: { t: "mesh", asset: id, keepPos: true, mods: [] }, scan: { tris: m.I.length / 3 } };
      doc.bodies.push(body); ids.push(body.id);
    }, "Add scan");
    // jumpstart-3d: rf2-scan: the other scans and pictures aren't in the design: when they aren't saved, the same
    // Close prompt asks first (Save project / Close anyway / Keep working); the added scan alone closes at once
    requestClose(sc, () => { // jumpstart-3d: rf2-scan
      app.select(ids);
      if (print && app.advanced && app.advanced.openPrintSim) setTimeout(() => app.advanced.openPrintSim(), 400);
      else app.toast(`${sc.name} is in your design: move it, resize it, group it with shapes or holes.` + (openEdges(m.I) ? " (It still has holes: printing may need Make it printable.)" : ""));
    });
    return ids[0];
  }
  function download(sc, kind) {
    const m = sc.mesh;
    const bytes = kind === "stl" ? writeSTL(m.V, m.I) : kind === "obj" ? writeOBJ(m.V, m.I, m.C) : writePLY(m.V, m.I, m.C);
    const a = el("a", { href: URL.createObjectURL(new Blob([bytes], { type: "application/octet-stream" })), download: `${String(sc.name).replace(/[\\/:*?"<>|]/g, "_")}.${kind}` }); // jumpstart-3d: a safe file name, as saveProject
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }
  async function quickPrint() {
    let sc = cur();
    if (!sc) { app.toast("Capture or open a scan first: Capture › Start the camera (with the scan mat), photos, or a scan file.", "err"); setTab("capture"); return; }
    if (!sc.mesh) await surfaceFromPoints(sc);
    sc = cur();
    if (!sc || !sc.mesh) return;
    if (openEdges(sc.mesh.I) || ui.quickAlways) await doSolid({ gap: 3, flat: 0.6, hollow: 0, drain: 0 });
    addToDesign(cur(), true);
  }

  // ------------------------------------------------------------------ pointer: view and brushes
  function bindPointers() {
    const c = ui.canvas, ray = new THREE.Raycaster();
    let drag = null, stroke = null, lastPinch = 0;
    const hitAt = (e) => {
      const r = c.getBoundingClientRect(), v = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(v, ui.cam);
      const objs = ui.scans.filter((s) => s.visible && s.obj && s.mesh).map((s) => s.obj);
      const h = ray.intersectObjects(objs, false)[0];
      return h || null;
    };
    c.addEventListener("contextmenu", (e) => e.preventDefault());
    c.addEventListener("pointerdown", (e) => {
      c.setPointerCapture(e.pointerId);
      ui.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (ui.pointers.size === 2) { drag = { pinch: true }; stroke = null; return; }
      const tool = ui.tool;
      if (ui.picks && e.button === 0) { const h = hitAt(e); if (h) pickPoint(h); return; }
      if (e.button === 0 && tool !== "view" && ui.tab === "fix") {
        const h = hitAt(e); const sc = h && ui.scans.find((s) => s.id === h.object.userData.scan);
        if (h && sc) { ui.sel = sc.id; pushUndo(sc); stroke = { sc, last: h.point.clone(), start: h.point.clone(), n: h.face ? h.face.normal.clone() : new THREE.Vector3(0, 0, 1), plane: new THREE.Plane().setFromNormalAndCoplanarPoint(ui.cam.getWorldDirection(new THREE.Vector3()).negate(), h.point) };
          if (tool === "pull") { const { pts, w } = (() => { const r = ui.brush.size, V = sc.mesh.V, out = [], ww = []; for (let p = 0; p < V.length / 3; p++) { const d = Math.hypot(V[p * 3] - h.point.x, V[p * 3 + 1] - h.point.y, V[p * 3 + 2] - h.point.z); if (d < r) { out.push(p); ww.push((1 - (d / r) ** 2) ** 2); } } return { pts: out, w: ww }; })(); stroke.pull = { pts, w, orig: Float32Array.from(pts.flatMap((p) => [sc.mesh.V[p * 3], sc.mesh.V[p * 3 + 1], sc.mesh.V[p * 3 + 2]])) }; }
          else applyDab(stroke, h);
          return;
        }
      }
      drag = { x: e.clientX, y: e.clientY, pan: e.button === 1 || e.button === 2 || e.shiftKey };
    });
    c.addEventListener("pointermove", (e) => {
      if (ui.pointers.has(e.pointerId)) ui.pointers.set(e.pointerId, [e.clientX, e.clientY]);
      if (drag && drag.pinch && ui.pointers.size === 2) {
        const [a, b] = [...ui.pointers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (lastPinch) { ui.view.dist = Math.max(10, Math.min(5000, ui.view.dist * (lastPinch / d))); redraw(); }
        lastPinch = d; return;
      }
      if (stroke) {
        if (ui.tool === "pull" && stroke.pull) {
          const r = c.getBoundingClientRect(); ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), ui.cam);
          const p = new THREE.Vector3(); if (!ray.ray.intersectPlane(stroke.plane, p)) return;
          const d = p.sub(stroke.start), V = stroke.sc.mesh.V, k = Math.min(1, ui.brush.strength * 1.6);
          stroke.pull.pts.forEach((q, i) => { const w = stroke.pull.w[i] * k; V[q * 3] = stroke.pull.orig[i * 3] + d.x * w; V[q * 3 + 1] = stroke.pull.orig[i * 3 + 1] + d.y * w; V[q * 3 + 2] = stroke.pull.orig[i * 3 + 2] + d.z * w; });
          throttleRefresh(stroke.sc);
          return;
        }
        const h = hitAt(e);
        if (h && h.point.distanceTo(stroke.last) > ui.brush.size * 0.3) { applyDab(stroke, h); stroke.last.copy(h.point); }
        return;
      }
      if (!drag) return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY;
      if (drag.pan) { const k = ui.view.dist / 900, right = new THREE.Vector3().setFromMatrixColumn(ui.cam.matrixWorld, 0), up = new THREE.Vector3().setFromMatrixColumn(ui.cam.matrixWorld, 1); ui.view.target.addScaledVector(right, -dx * k).addScaledVector(up, dy * k); }
      else { ui.view.az -= dx * 0.008; ui.view.el = Math.max(-1.45, Math.min(1.5, ui.view.el + dy * 0.008)); }
      redraw();
    });
    const end = (e) => {
      ui.pointers.delete(e.pointerId);
      if (ui.pointers.size < 2) lastPinch = 0;
      if (stroke) { const sc = stroke.sc; stroke = null; refreshGeom(sc, true); renderSide(); }
      if (!ui.pointers.size) drag = null;
    };
    c.addEventListener("pointerup", end); c.addEventListener("pointercancel", end);
    c.addEventListener("wheel", (e) => { e.preventDefault(); ui.view.dist = Math.max(10, Math.min(5000, ui.view.dist * Math.exp(e.deltaY * 0.0012))); redraw(); }, { passive: false });
  }
  let refreshT = 0;
  function throttleRefresh(sc) { const now = performance.now(); if (now - refreshT > 40) { refreshT = now; refreshGeom(sc); } }
  function applyDab(stroke, h) {
    const sc = stroke.sc, tool = ui.tool, n = h.face ? h.face.normal.toArray() : [0, 0, 1];
    if (tool === "erase") { const r = eraseAt(sc.mesh, h.point.toArray(), ui.brush.size); if (r.gone) { sc.mesh = r.mesh; rebuildObj(sc); } return; }
    if (!sc.bins) sc.bins = pointBins(sc.mesh, Math.max(2, ui.brush.size));
    if (tool === "smooth" && !sc.nb) sc.nb = neighbours(sc.mesh);
    const col = ui.brush.color.match(/[0-9a-f]{2}/gi).map((x) => parseInt(x, 16));
    const N = sc.obj.geometry.attributes.normal ? sc.obj.geometry.attributes.normal.array : null;
    const hadC = !!sc.mesh.C;
    dab(sc.mesh, tool, h.point.toArray(), n, ui.brush.size, ui.brush.strength, { grid: sc.bins, nb: sc.nb, N, color: col });
    if (!hadC && sc.mesh.C) rebuildObj(sc); else throttleRefresh(sc);
  }

  return {
    open, close,
    get isOpen() { return !!ui; },
    _requestClose: () => requestClose(), _unsaved: () => unsavedWork(ui, prefs), // jumpstart-3d: for tests
    // for tests
    _ui: () => ui, _addScan: (sc) => addScan(sc), _addFrames: (list) => { ui.frames.push(...list); renderSide(); }, _build: () => buildFromFrames(), _quick: () => quickPrint(), _import: (files) => importFiles(files), _setLevel: (l) => { prefs.level = l; savePrefs(); renderBar(); renderSide(); },
    _merge: () => mergePicked(), _save: () => saveProject(), _open: (file) => openProject(file), _align: () => alignPicked(), _solid: (o) => doSolid(o), _addToDesign: (print) => addToDesign(cur(), print),
  };
}
function coverageSVG(frames, size) {
  // a small ring: one dot per picture at its angle (outer = low, inner = high)
  const r0 = size / 2 - 6;
  let s = `<svg width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" class="sc-cov"><circle cx="${size / 2}" cy="${size / 2}" r="${r0}" fill="none" stroke="#c9d1d9"/><circle cx="${size / 2}" cy="${size / 2}" r="${r0 * 0.6}" fill="none" stroke="#c9d1d9"/>`;
  for (const f of frames) {
    if (!f.ang) continue;
    const rr = f.ang.el < 40 ? r0 : f.ang.el < 65 ? r0 * 0.6 : r0 * 0.2, t = (-f.ang.az * Math.PI) / 180;
    s += `<circle cx="${size / 2 + Math.cos(t) * rr}" cy="${size / 2 + Math.sin(t) * rr}" r="4" fill="#29a35a"/>`;
  }
  s += `</svg>`;
  const d = document.createElement("div"); d.innerHTML = s; return d.firstChild;
}
