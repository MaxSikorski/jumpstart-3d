// App core: wiring, modes, selection, keyboard, shared UI helpers.
// first: convert mode (a hidden copy for Class Quest) must switch off storage before anything else runs
import { CONVERT, startConvertService } from "./convertmode.js"; // jumpstart-3d: the very first import, so no module reads storage before convert mode isolates it
// jumpstart-3d: STEP sessions are initialized before the engine starts.
import { initStepProgress } from "./stepprogress.js";
import { initProjector } from "./projector.js";
import { initMedia } from "./media.js";
import { inflate } from "./inflate.js";
import { CREDITS, LICENSE_TEXTS } from "./licenses.js";
import { initSketch3D } from "./sketch3d.js";
import { initLathe } from "./lathe.js";
import { initCarve } from "./carve.js";
import { initStainedGlass } from "./stainedglass.js";
import { initColorLitho } from "./colorlitho.js";
// jumpstart-3d: keep the upstream version and community release number separate.
import { VERSION, BUILD } from "./version.js";
const BUILD_LABEL = VERSION + " · community build " + BUILD;
import { initBricks } from "./bricks.js";
// jumpstart-3d: Marble Run Maker (marble.js) and Scan Studio (scanstudio.js) are dynamic imports below, so they load on first open, not at startup
import { initAcademy } from "./academyprofile.js"; // jumpstart-3d: the Academy's data loads at startup; its window (academy.js with qr.js) on first open
import { initDowelForge } from "./dowelforge.js"; // jumpstart-3d: only the opener; its page (dowelforge.html) loads on first open
import { initBeamSend } from "./beamsend.js";
import { initVoxel } from "./voxel.js";
import { initArch } from "./arch.js";
import { initCam } from "./cam.js";
import { initTutorials } from "./tutorials.js";
import * as THREE from "three";
import { Viewport, ViewCube } from "./viewport.js";
import { lazyModule } from "./lazyload.js"; // jumpstart-3d
import { KernelClient, planEngines } from "./kernelClient.js";
// jumpstart-3d: the extra fonts (fonts_more.js) load on first use: morefonts.js, not an import here
import { initMoreFonts } from "./morefonts.js";
import { helperAsset, helperFailText } from "./helperpages.js";
import { extraFonts, FONT_GROUPS, FONT_NAMES, registerFont, dropFont, fontHooks } from "./fonts.js";
import { readFontFile } from "./textgeo.js";
import { checkUserFont, cleanFontAssets, fontAssetKey, toBase64, FONT_LIMITS } from "./fontguard.js"; // jumpstart-3d: fonts from files and opened designs are outside data
import { SceneSync } from "./scene.js";
import { Sketcher } from "./sketcher.js";
import { store, findBody } from "./store.js";
import { setCustomTextureSource } from "./texture.js";
setCustomTextureSource(() => ({ ...(store.doc.texImages || {}), ...((store.preview && store.preview.texImages) || {}) }));
import { el, parseLength, fmt, IS_MAC, IS_IOS, IS_IPHONE, LOW_MEMORY, watchMacLabels } from "./util.js"; // jumpstart-3d: shared device memory signal
const parseLengthMM = parseLength;
import { evalExpr, exprScope } from "./params.js"; // jumpstart-3d: parameters
import { getUnit, setUnit, onUnit, toU, fromU, showLen, parseLen, unitName, SNAP_SIZES } from "./units.js";
import { setThemeColors, theme, sketchStyle, SKETCH_WIDTHS, SKETCH_COLORS } from "./theme.js";
import { ICON } from "./icons.js";
import { initToolPreview } from "./toolpreview.js";
import { initMechLab } from "./mechlab.js";
import { initNotebook } from "./notebook.js";
import { initBeginner } from "./beginner.js";
import { initAdvanced } from "./advanced.js";
import { initProjects } from "./projects.js";
import { initFlexiGen } from "./flexigen.js";
import { initFloorPlan } from "./floorplan.js";
import { initMeshStep } from "./meshstep.js";
import { initNeon } from "./neon.js";
import { initLayerscape } from "./layerscape.js";
import { initCosForge } from "./cosforge.js";
import { initChisel } from "./chisel.js";
import { initMeshDetail } from "./meshdetail.js";
import { initPrinterPreview } from "./printerpreview.js"; // jumpstart-3d: printer plate
import { initBridge } from "./bridge.js"; // jumpstart-3d: scripting bridge
import { initRunScript } from "./runscript.js"; // jumpstart-3d: run script
import { initCodeCad } from "./codecad.js"; // jumpstart-3d: Code CAD
import { initChat } from "./chat.js"; // jumpstart-3d: chat inside the app
import { initReport } from "./report.js"; // jumpstart-3d: report
import { captureShare, initShareLink } from "./sharelink.js"; // jumpstart-3d: share link
captureShare(); // jumpstart-3d: share link. first thing: a design link's fragment goes into memory and off the address bar, before boot() or the bridge can see it
import { initLoadUI } from "./loadui.js"; // jumpstart-3d: load
import { initFineTurn } from "./fineturn.js"; // jumpstart-3d: fine rotation
import { initPivot } from "./pivot.js"; // jumpstart-3d: pivot
import { initDirectEdit } from "./directedit.js"; // jumpstart-3d: direct edit
import { initPerfPanel } from "./perfpanel.js"; // jumpstart-3d: perf panel
// jumpstart-3d: insert supplier parts
import { initInsertPart } from "./insertpart.js";
import { initDropImport } from "./dropimport.js"; // jumpstart-3d: drop import
import { initBackupNudge } from "./backupnudge.js"; // jumpstart-3d: single-file backup reminder
import { initSimpleMode } from "./simplemode.js"; // jumpstart-3d: Simple | Original switch
import { initGameStudio } from "./gamestudio.js";
import { initChatBuilder } from "./chatbuilder.js";
import { initFeatureLabels } from "./featurelabels.js";
import { initXRay } from "./xray.js";
import { initToolSearch } from "./toolsearch.js";
import { openFlowers } from "./flowerui.js";

/* global __WASM_PARTS__ */
const WASM_PARTS = typeof __WASM_PARTS__ !== "undefined" ? __WASM_PARTS__ : [{ url: "occt.wasm.gz", gz: true }];

const $ = (id) => document.getElementById(id);

export const app = {
  mode: "beginner",
  sel: [],
  clipboard: null,
  snapOn: true,
  objectSnap: true,
  faceSnap: true, // jumpstart-3d: face snap
  gridStep() { const v = +app.snapSize(); return app.snapOn && v > 0 ? v : 0; }, // jumpstart-3d: move step. the last chosen size, even while the list shows Off · free
  snapSize() { return snapPick[getUnit()]; }, // jumpstart-3d: move step
  moveStep() { return app.gridStep() || 0.01; }, // jumpstart-3d: move step. free movement lands on 0.01 mm
  // Arrow keys move things the way they look on screen, whatever the camera angle: Left/Right
  // along the world axis (X or Y) closest to the screen's left-right, Up/Down along the ground
  // axis that points "up the screen" (or straight up, Z, when looking from the side), and
  // Ctrl/Cmd + Up/Down always lifts or lowers (Z). Returns a world step of length `step`.
  arrowDelta(e, step) {
    const q = app.vp.camera.quaternion;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(q), up = new THREE.Vector3(0, 1, 0).applyQuaternion(q), fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
    const ground = (v) => { const ax = Math.abs(v.x) >= Math.abs(v.y) ? new THREE.Vector3(Math.sign(v.x) || 1, 0, 0) : new THREE.Vector3(0, Math.sign(v.y) || 1, 0); return ax; };
    const k = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : -1;
    // Left/Right: the ground axis closest to the screen's across direction
    const R = ground(right);
    if (e.key === "ArrowLeft" || e.key === "ArrowRight") return R.multiplyScalar(k * step);
    if (e.ctrlKey || e.metaKey) return new THREE.Vector3(0, 0, k * step);
    // looking from the side: Up/Down go up and down
    const upG = new THREE.Vector3(up.x, up.y, 0);
    if (Math.abs(fwd.z) < 0.42 || upG.length() < 0.2) return new THREE.Vector3(0, 0, Math.sign(up.z || 1) * k * step);
    // otherwise the other ground axis (never the same one as Left/Right, even at a 45° view),
    // pointing the way "up the screen" goes
    const U = R.x ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    if (U.dot(upG) < 0) U.negate();
    return U.multiplyScalar(k * step);
  },
  isLocked(id) { const b = findBody(store.doc, id); return !!(b && b.locked); },
};

// The hosted app loads worker.js and the engine as separate files; the
// downloadable single-file version embeds both in the page instead.
function engineSources() {
  const w = document.getElementById("wp-worker-src"), b = document.getElementById("wp-occt");
  if (w && b) {
    const bin = atob(b.textContent.trim());
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { workerType: "classic", workerUrl: URL.createObjectURL(new Blob([w.textContent], { type: "text/javascript" })), parts: [{ bytes: bytes.buffer, size: bytes.length }] };
  }
  return { parts: WASM_PARTS.map((p) => ({ ...p, url: new URL(p.url, location.href).href })), workerUrl: new URL("worker.js", location.href) };
}

function boot() {
  $("mode-beginner").onclick = () => app.switchMode("beginner");
  $("mode-advanced").onclick = () => app.switchMode("advanced");
  $("mode-chisel").onclick = () => app.switchMode("chisel");
  $("mode-arch").onclick = () => app.switchMode("arch");
  const vpEl = $("viewport");
  let vp;
  // jumpstart-3d: webgl. A browser with WebGL off (or a headless one without a GPU driver) used to leave the splash up with no word; say what is wrong instead.
  try { vp = app.vp = new Viewport(vpEl); } catch (e) {
    // only when WebGL really is missing (a probe fails or the error names it); any other error is not ours to disguise
    const probe = document.createElement("canvas");
    const hasGl = !!(probe.getContext("webgl2") || probe.getContext("webgl"));
    if (hasGl && !/WebGL/i.test(String(e && e.message))) throw e;
    console.error("WebGL is unavailable:", e);
    const msg = document.getElementById("loading-msg"), bar = document.querySelector("#loading .sp-bar");
    if (msg) msg.textContent = "WebGL is unavailable in this browser, so JumpStart 3D cannot draw its 3D view. Turn on hardware acceleration in the browser settings, or try another browser.";
    if (bar) bar.style.display = "none";
    return;
  }
  // a bold origin marker: where the X (red) and Y (green) axes cross
  {
    const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0)]);
    const ring = new THREE.Points(g, new THREE.PointsMaterial({ color: 0x18202a, size: 12, sizeAttenuation: false, depthTest: false, transparent: true }));
    const dot = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffd34d, size: 7, sizeAttenuation: false, depthTest: false, transparent: true }));
    ring.renderOrder = 20; dot.renderOrder = 21;
    app.originMarker = new THREE.Group();
    app.originMarker.add(ring, dot);
    vp.overlay.add(app.originMarker);
  }
  app.cube = new ViewCube(vpEl, vp, (name) => vp.setView(name, name === "home" ? app.scene.allBox() : null));
  const load = initLoadUI(app); // jumpstart-3d: load
  // jumpstart-3d: stage panel lives beside the viewport status UI.
  app.stepProgress = initStepProgress(app);
  const kernel = (app.kernel = new KernelClient({
    ...engineSources(),
    onProgress: (m) => load.progress(m, WASM_PARTS.reduce((s, p) => s + (p.size || 0), 0)), // jumpstart-3d: load
    // jumpstart-3d: geometry progress is separate from engine download progress.
    onBuildProgress: (m) => app.stepProgress.progress(m),
    onReady: () => { load.ready(); app.status(); }, // jumpstart-3d: load. no hold: the splash is already gone
    onResults: () => {
      app.scene.refresh(); app.stepProgress.reconcile(); app.status(); app.onBuilt && app.onBuilt();
      app.command && app.command.onBuilt && app.command.onBuilt(); // jumpstart-3d: a tool that waits for a body
      app.advanced && app.advanced.showBuildErrors();
      app.advanced && app.advanced.afterBuild && app.advanced.afterBuild();
      // frame the design once its first meshes arrive
      if (app.needFit && !app.scene.busy()) { app.needFit = false; const b = app.scene.allBox(); if (!b.isEmpty()) app.vp.fit(b); }
    },
    onFail: (msg) => { app.stepProgress.clear(); load.fail(msg); }, // jumpstart-3d: load
  }));
  kernel.onBusy = () => app.status();
  setTimeout(() => app.setEngines(null, true), 0);
  kernel.onSlowFallback = () => app.toast("This device ran short of memory for a second geometry engine, so slow bodies now build one after another in the main engine. Other changes wait until they finish.");
  for (const [k, b] of extraFonts()) kernel.addAsset("font:" + k, "font", b);
  app.moreFonts = initMoreFonts(app, { helperAsset, helperFailText }); // jumpstart-3d: extra fonts on first use
  kernel.start();
  const scene = (app.scene = new SceneSync(vp, kernel));
  scene.isPreview = () => !!store.preview;
  scene.onNotes = (b, notes) => { notes = notes.filter((n) => !n.startsWith("ℹ")); if (notes.length) app.toast(`${b.name}: ${notes.join(" ")}`, "err"); };
  vp.zoomTargets = () => scene.meshes();
  app.sketcher = new Sketcher(app);
  scene.onRefresh = () => { app.onSceneRefresh && app.onSceneRefresh(); app.plateView && app.plateView.update(); }; // jumpstart-3d: printer plate. overhang shading follows the shapes
  // a shape's size and position boxes need its finished geometry: show them once it arrives
  let drawnKey; // jumpstart-3d: fix. redraw when a new mesh lands, not only when the position boxes are missing
  app.onSceneRefresh = () => {
    if (app.mode !== "beginner" || app.sel.length !== 1 || app.command || app.sketcher.active) return;
    const insp = $("inspector"), key = scene.views.get(app.sel[0])?.key; // jumpstart-3d: fix
    if (insp && !insp.hidden && key && key !== drawnKey) { drawnKey = key; setTimeout(() => app.refreshUI("geometry"), 0); } // jumpstart-3d: fix
  };

  // on small screens the side panels start tucked away (toggle from the toolbar)
  if (window.matchMedia("(max-width: 860px)").matches) { $("shapes").classList.add("collapsed"); $("browser").classList.add("collapsed"); }
  app.pivot = initPivot(app); // jumpstart-3d: pivot. before the two modes: both draw and use it
  app.beginner = initBeginner(app);
  app.advanced = initAdvanced(app);
  app.directEdit = initDirectEdit(app, { vp, scene }); // jumpstart-3d: direct edit. click or drag a finished sketch's shape to extrude it
  if (IS_IOS) document.documentElement.classList.add("ios");
  if (IS_MAC) document.documentElement.classList.add("mac");
  // iPhone / iPad: a pinch on the panels would zoom the whole page out of shape (the 3D view has its own pinch)
  if (IS_IOS) document.addEventListener("gesturestart", (e) => e.preventDefault(), { passive: false });
  watchMacLabels(document.body);
  window.__JS3D_INFLATE__ = inflate; // helper tools (Mesh to STEP, FlexiGen) borrow it on older Safari
  app.media = initMedia(app);
  app.projector = initProjector(app);
  app.projects = initProjects(app);
  app.tutorials = initTutorials(app);
  app.sketch3d = initSketch3D(app);
app.lathe = initLathe(app);
app.carve = initCarve(app);
app.stainedGlass = initStainedGlass(app);
app.colorLitho = initColorLitho(app);
// jumpstart-3d: match the static splash before the app loads.
{ const sv = document.getElementById("sp-ver"); if (sv) sv.textContent = "Version " + BUILD_LABEL; }
app.bricks = initBricks(app);
// jumpstart-3d: load the studio on its first open, sharing one import across clicks.
// lazyload.js: a load that failed (offline) works again on the next click, without a reload
const loadMarble = lazyModule(() => import("./marble.js")), loadScan = lazyModule(() => import("./scanstudio.js"));
let marbleLoading;
app.openMarble = async () => {
  try {
    marbleLoading ??= loadMarble().then(({ initMarble }) => (app.marble = initMarble(app)));
    (await marbleLoading).open();
  } catch (error) {
    marbleLoading = undefined;
    app.toast("Could not open Marble Run Maker: " + error.message + ".", "err");
  }
};
// jumpstart-3d: Scan Studio (the JumpStart original 3.0.8.6, ~67 KB gzipped) loads on its first open, the same way. app.scanStudio stays
// an object with open() so the original's call sites work; load() hands tests the studio itself (null until then: app.scanStudio.studio).
let scanLoading, scanStudio = null;
app.scanStudio = {
  load: () => (scanLoading ??= loadScan().then(({ initScanStudio }) => (scanStudio = initScanStudio(app)))),
  async open() {
    try { (await app.scanStudio.load()).open(); }
    catch (error) { scanLoading = undefined; app.toast("Could not open Scan Studio: " + error.message + ".", "err"); }
  },
  close: () => scanStudio && scanStudio.close(),
  get isOpen() { return !!scanStudio && scanStudio.isOpen; },
  get studio() { return scanStudio; },
};
app.dowelForge = initDowelForge(app);
app.academy = initAcademy(app, { docName: () => store.doc.name, loadUI: lazyModule(() => import("./academy.js")) }); // jumpstart-3d: open(), home() and report() load the window the first time (one shared import, a toast on failure)
app.beamSend = initBeamSend(app);
app.voxel = initVoxel(app);
  // Save makes a new version (v1, v2...); the number shows next to the name
  app.onVersion = () => app.refreshUI && app.refreshUI("version");
  $("btn-save").onclick = () => app.projects.saveVersion();
  $("btn-tutorials").onclick = () => app.tutorials.open();
  $("btn-tutorials-menu").onclick = () => { $("menu-export").hidden = true; app.tutorials.open(); }; // jumpstart-3d: phone entry
  $("btn-import-menu").onclick = () => { $("menu-export").hidden = true; app.insertFile("any"); }; // jumpstart-3d: import in the file menu
  app.flexigen = initFlexiGen(app);
  app.floorplan = initFloorPlan(app);
  app.meshstep = initMeshStep(app);
  app.neon = initNeon(app);
  app.layerscape = initLayerscape(app);
  app.cosforge = initCosForge(app);
  app.flowers = { open: () => openFlowers(app) };
  app.chisel = initChisel(app);
  app.gameStudio = initGameStudio(app);
  app.toolSearch = initToolSearch(app);
  app.arch = initArch(app);
  app.labels = initFeatureLabels(app, app.vp, app.scene);
  app.xray = initXRay(app, app.vp, app.scene);
  app.chatBuilder = initChatBuilder(app);
  app.cam = initCam(app);
  app.plateView = initPrinterPreview(app); // jumpstart-3d: printer plate. Printer plate… in the Settings menu, overhang shading

  store.on((kind) => {
    const doc = store.view;
    // jumpstart-3d: explain pictures discarded by the shared load guard.
    if (kind === "load" && store.droppedUnsafeMedia) app.toast("Left out a picture that could not be used safely.");
    syncDocFonts(doc);
    // keep the selection valid
    app.sel = app.sel.filter((id) => findBody(doc, id));
    if (app.sketcher.active && !doc.sketches.some((s) => s.id === app.sketcher.active)) app.exitSketch();
    scene.state.hideSketch = app.sketcher.active;
    app.kernel.keepAlso = store.preview ? new Set(store.doc.bodies.map((b) => b._key).filter(Boolean)) : null; // jumpstart-3d: STEP parts (#173). while a preview is open, the saved bodies' meshes stay too (baseOf reads them)
    // a picked face belongs to the design as it was: after a change it's dropped
    if (app.selFace && app.selFace.doc !== store.doc) { app.selFace = null; scene.state.faces = new Map(); }
    scene.sync(doc);
    // jumpstart-3d: replacement and Undo remove sessions without waiting for a poll.
    if (kind === "load") app.stepProgress.clear(); else app.stepProgress.reconcile();
    // a command can show its own picks as the selection (Combine's target)
    scene.setSelected(app.command && app.command.sceneSel ? app.command.sceneSel() : app.sel);
    if (app.sketcher.active) app.sketcher.redraw();
    app.refreshUI(kind);
    if (kind === "change") app.projects.changed(kind);
    if (kind === "load") {
      app.needFit = store.doc.bodies.length > 0; // empty designs keep the view as it is
      // a design opens in the mode it was made in
      app.setMode(store.doc.mode || "beginner", true);
      // jumpstart-3d: shapes already built this session bring no build result, so frame now; left armed, the next edit would throw the camera back
      if (app.needFit && !scene.busy()) { app.needFit = false; const b = scene.allBox(); if (!b.isEmpty()) vp.fit(b); }
    }
  });

  // top bar
  $("btn-undo").onclick = () => app.undo();
  $("btn-redo").onclick = () => app.redo();
  $("docname").addEventListener("change", (e) => {
    const v = e.target.value.trim() || "Untitled";
    store.update((d) => { d.name = v; }, "Rename");
  });
  $("docname").addEventListener("keydown", (e) => { if (e.key === "Enter") e.target.blur(); e.stopPropagation(); });
  $("nav-home").onclick = () => vp.setView("home", app.mode === "arch" ? app.arch.box() : scene.allBox());
  $("nav-fit").onclick = () => app.fit();
  $("nav-ortho").onclick = (e) => { vp.useOrtho = !vp.useOrtho; e.currentTarget.setAttribute("aria-pressed", vp.useOrtho); vp.request(); };
  app.setLighting = (on, quiet) => { vp.setRealistic(on); $("nav-light").setAttribute("aria-pressed", !!on); if (!quiet) savePrefs(); };
  $("nav-light").onclick = () => app.setLighting(!vp.realistic);
  app.setAppearances = (on, quiet) => { app.scene.state.appearance = !!on; $("nav-appear").setAttribute("aria-pressed", !!on); const c = document.getElementById("ap-show"); if (c) c.checked = !!on; app.scene.refresh(); if (!quiet) savePrefs(); };
  $("nav-appear").onclick = () => app.setAppearances(app.scene.state.appearance === false);
  $("nav-sketches").onclick = (e) => {
    scene.showSketches = !scene.showSketches;
    e.currentTarget.setAttribute("aria-pressed", scene.showSketches);
    scene.syncSketches(store.view);
    if (app.command && app.command.refreshOk) app.command.refreshOk(); // jumpstart-3d: why OK is off. an open tool's "why" line follows Show sketches
  };
  // jumpstart-3d: move step. one list: Off · free, or a step size (picking one turns snapping on)
  $("snap").onchange = () => { const v = $("snap").value; if (+v > 0) { snapPick[getUnit()] = v; gridFromSnap(); app.setSnap(true, app.snapOn); } else app.setSnap(false); savePrefs(); };
  $("snap").setAttribute("aria-label", "Snap step"); // jumpstart-3d: move step
  $("snap").title = "Snap step: how far a drag or an arrow key moves a shape. Off · free moves freely (to 0.01 mm). Shift+S turns snapping on or off."; // jumpstart-3d: move step
  // mm / inch switch, always in the status bar: changes every readout and typed value
  $("unit-toggle").onclick = () => setUnit(getUnit() === "in" ? "mm" : "in");
  initFineTurn(app); // jumpstart-3d: fine rotation
  initPerfPanel(app); // jumpstart-3d: perf panel
  initDropImport(app); // jumpstart-3d: drop import. a model file dropped anywhere on the page opens like the Import button
  // jumpstart-3d: insert supplier parts
  app.insertPart = initInsertPart(app);
  // jumpstart-3d: the top bar wraps to two rows on a narrow screen; Chisel and the Lathe message start below its real height
  new ResizeObserver(() => document.documentElement.style.setProperty("--topbar-h", document.querySelector(".topbar").offsetHeight + "px")).observe(document.querySelector(".topbar"));
  onUnit(() => {
    fillSnapSizes();
    showUnitName();
    app.sketcher.unitChanged && app.sketcher.unitChanged();
    if (app.command && app.command.render) app.command.render();
    if (app.mode === "beginner" && app.beginner) app.beginner.refresh("units");
    if (app.mode === "advanced" && app.advanced && app.advanced.refresh) app.advanced.refresh("units");
    app.status && app.status();
    savePrefs();
    vp.request();
    app.toast(getUnit() === "in" ? "Units: inches. The design itself doesn't change." : "Units: millimetres. The design itself doesn't change.");
  });
  $("snap-toggle").onclick = () => app.setSnap(!app.snapOn);
  $("grid-toggle").onclick = () => app.setGridShown(!!app.gridOff);
  $("pen-toggle").onclick = () => app.setPenMode(!app.penOn);
  $("snap-toggle").title = "Grid snapping on or off (Shift+S). Snap to ▴ chooses grid and / or objects.";
  $("snap-obj").onclick = () => app.setObjectSnap(!app.objectSnap);
  // the Snap to menu: grid and / or objects & bodies
  const smenu = $("snap-menu"), smore = $("snap-more");
  const syncSnapMenu = () => { $("snap-grid-chk").checked = app.snapOn; $("snap-obj-chk").checked = app.objectSnap; $("snap-face-chk").checked = app.faceSnap; /* jumpstart-3d: face snap */ $("grid-show-chk").checked = !app.gridOff; $("pen-chk").checked = app.penOn || app.tabletOn; /* jumpstart-3d: a phone's Grid and Pen */ };
  smore.onclick = (e) => {
    e.stopPropagation(); smenu.hidden = !smenu.hidden; smore.setAttribute("aria-expanded", !smenu.hidden); syncSnapMenu();
    // it opens upward from the button (the status bar would clip it)
    const r = smore.getBoundingClientRect();
    smenu.style.right = Math.max(8, innerWidth - r.right) + "px"; smenu.style.bottom = (innerHeight - r.top + 8) + "px";
  };
  $("snap-grid-chk").onchange = (e) => app.setSnap(e.target.checked);
  $("snap-obj-chk").onchange = (e) => app.setObjectSnap(e.target.checked);
  $("snap-face-chk").onchange = (e) => app.setFaceSnap(e.target.checked); // jumpstart-3d: face snap
  $("grid-show-chk").onchange = (e) => app.setGridShown(e.target.checked); // jumpstart-3d: a phone's Grid and Pen
  $("pen-chk").onchange = (e) => { app.setPenMode(e.target.checked); syncSnapMenu(); };
  window.addEventListener("pointerdown", (e) => { if (!smenu.hidden && !smenu.contains(e.target) && !smore.contains(e.target)) { smenu.hidden = true; smore.setAttribute("aria-expanded", "false"); } });
  app.syncSnapMenu = syncSnapMenu;
  // the sketch palette's snap checkbox drives the same setting
  Object.defineProperty(app.sketcher, "snapOn", { get: () => app.snapOn, set: (v) => app.setSnap(v) });
  // theme menu
  const tmenu = $("menu-theme");
  $("btn-theme").onclick = () => { tmenu.hidden = !tmenu.hidden; if (!tmenu.hidden) { app.syncMeshDetailUI(); app.setEngines(null, true); } }; // jumpstart-3d: mesh detail; Building speed's note follows the battery
  // Help: tool previews (a short animation after resting on a tool for three seconds)
  app.toolPreview = initToolPreview(app);
  // the Project Notebook: beside the design in every mode
  app.notebook = initNotebook(app);
  app.mechlab = initMechLab(app);
  $("btn-notebook").addEventListener("click", () => app.notebook.toggle());
  // (the Notebook button sits at the left of the status bar, in Beginner and Advanced)
  // (older browsers without overflow: clip) the page never stays scrolled sideways
  for (const sc of [document.body, document.documentElement]) sc.addEventListener("scroll", () => { if (sc.scrollLeft || sc.scrollTop) { sc.scrollLeft = 0; sc.scrollTop = 0; } }, { passive: true });
  const tpBtn = $("tm-previews");
  const syncTp = () => tpBtn && tpBtn.setAttribute("aria-checked", app.toolPreview.on ? "true" : "false");
  syncTp();
  if (tpBtn) tpBtn.addEventListener("click", (e) => { e.stopPropagation(); app.toolPreview.set(!app.toolPreview.on); syncTp(); app.toast(app.toolPreview.on ? "Tool previews on: rest the pointer on a tool for three seconds to see what it does." : "Tool previews off."); });
  tmenu.addEventListener("click", (e) => { const b = e.target.closest("button"); const t = b?.dataset.theme, pf = b?.dataset.perf, md = b?.dataset.detail, en = b?.dataset.engines, ly = b?.dataset.layout, dv = b?.dataset.device; if (t) { app.setTheme(t); tmenu.hidden = true; } else if (md) { app.setMeshDetail(md); tmenu.hidden = true; } else if (pf) { app.setPerf(pf); tmenu.hidden = true; } else if (en) { app.setEngines(en); tmenu.hidden = true; } else if (ly) { app.setLayout(ly); tmenu.hidden = true; } else if (dv) { app.setTabletMode(!app.tabletOn); tmenu.hidden = true; } }); // jumpstart-3d: mesh detail (md)
  window.addEventListener("pointerdown", (e) => { if (!tmenu.hidden && !tmenu.contains(e.target) && !e.target.closest("#btn-theme")) tmenu.hidden = true; });
  // sketch line width and colour (the menu stays open so choices can be compared)
  const hex = (n) => "#" + n.toString(16).padStart(6, "0");
  $("sk-widths").append(...SKETCH_WIDTHS.map(([k, label, w]) => el("button", { "data-skw": k, role: "menuitemradio", title: label + " sketch lines", onclick: (e) => { e.stopPropagation(); app.setSketchStyle({ width: k }); } }, el("i", { style: { height: Math.max(1, w) + "px", opacity: w < 1 ? 0.7 : 1 } }), label.replace("Extra thick", "Extra"))));
  $("sk-colors").append(...SKETCH_COLORS.map(([k, label, c]) => el("button", { "data-skc": k, role: "menuitemradio", class: c == null ? "sk-theme" : "", title: label + (c == null ? " (follows Light, Dark or High contrast)" : ""), "aria-label": label, onclick: (e) => { e.stopPropagation(); app.setSketchStyle({ color: k }); } }, el("span", { style: c == null ? {} : { background: hex(c) } }))));
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => { if (app.themePref === "system") app.setTheme("system"); });
  $("btn-keys").onclick = () => app.showShortcuts();
  // Full screen, like a video player's. Esc stays with the tools: where the browser allows it the
  // Esc key is kept for the app (hold Esc to leave), and the highlighted button always goes back.
  const fsEl = () => document.fullscreenElement || document.webkitFullscreenElement;
  const fsSync = () => {
    const on = !!fsEl();
    document.documentElement.classList.toggle("is-full", on);
    $("btn-full").setAttribute("aria-pressed", on);
    $("btn-full").title = on ? "Exit full screen (back to normal size)" : "Full screen";
    if (!on) { document.querySelector(".fs-tip")?.remove(); try { navigator.keyboard && navigator.keyboard.unlock(); } catch (e) {} }
  };
  // iPhone has no full screen for web pages (Add to Home Screen gives the full screen there)
  if (!(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen)) $("btn-full").hidden = true;
  document.addEventListener("fullscreenchange", fsSync);
  document.addEventListener("webkitfullscreenchange", fsSync);
  app.toggleFullscreen = async () => {
    if (fsEl()) { (document.exitFullscreen || document.webkitExitFullscreen).call(document); return; }
    const root = document.documentElement;
    try {
      if (root.requestFullscreen) await root.requestFullscreen({ navigationUI: "hide" });
      else { root.webkitRequestFullscreen(); await new Promise((r) => setTimeout(r, 250)); if (!fsEl()) throw new Error("no"); }
    } catch (e) { app.toast(IS_MAC || IS_IOS ? "Safari didn't allow full screen here. Try the downloaded JumpStart 3D file, or Safari's View › Enter Full Screen." : "Your browser didn't allow full screen here. Try the downloaded JumpStart 3D file, or your browser's own full-screen key (F11).", "err"); return; }
    let escKept = false;
    try { if (navigator.keyboard && navigator.keyboard.lock) { await navigator.keyboard.lock(["Escape"]); escKept = true; } } catch (e) {}
    const tip = el("div", { class: "fs-tip", role: "status" },
      el("div", { html: escKept
        ? "<b>Full screen.</b> Esc still works for your tools. To go back to normal size, click the blue <b>Exit full screen</b> button at the top, or hold Esc for a moment."
        : "<b>Full screen.</b> To go back to normal size, click the blue <b>Exit full screen</b> button at the top. In this browser, Esc also leaves full screen." }),
      el("button", { onclick: () => tip.remove() }, "Got it"));
    document.querySelector(".fs-tip")?.remove();
    document.body.append(tip);
    // point the tip at the button
    requestAnimationFrame(() => {
      const r = $("btn-full").getBoundingClientRect(), tr = tip.getBoundingClientRect();
      const right = Math.max(8, innerWidth - r.right - 8);
      tip.style.top = r.bottom + 10 + "px"; tip.style.right = right + "px";
      tip.style.setProperty("--ax", Math.max(10, Math.min(tr.width - 22, innerWidth - right - (r.left + r.width / 2) - 6)) + "px");
    });
    setTimeout(() => tip.remove(), 9000);
  };
  $("btn-full").onclick = () => app.toggleFullscreen();
  $("btn-about").onclick = () => app.showAbout();
  loadPrefs();
  app.simple = initSimpleMode(app); // jumpstart-3d: Simple | Original switch (after the prefs, before the design opens)
  vp.onContext = (e) => app.contextMenu && app.contextMenu(e);
  // Tablet & Pencil mode: a two-finger tap undoes, a three-finger tap redoes
  // a pen used with Pen & Touch mode off: offer it once
  let penOffered = false;
  vp.onPenSeen = () => {
    if (penOffered || app.penOn || app.tabletOn) return;
    penOffered = true;
    let asked = null; try { asked = localStorage.getItem("js3d-pen-asked"); } catch (e) {}
    if (asked) return;
    try { localStorage.setItem("js3d-pen-asked", "1"); } catch (e) {}
    app.toast(el("span", {}, "Using a pen? Pen & Touch mode lets the pen draw while your fingers move the view. ", el("button", { class: "btn small", id: "pen-offer", onclick: (ev) => { app.setPenMode(true); const t = ev.currentTarget.closest(".toast"); if (t) t.remove(); } }, "Turn it on")));
  };
  vp.onFingerTap = (n) => { if (n === 2) app.undo(); else if (n >= 3) app.redo(); };

  document.addEventListener("keydown", onKey);
  app.escapeLayer = initEscapeKey(app); // jumpstart-3d: Escape and dialogs. Escape closes the dialog or menu in front (or the 3D Print Sim) and never reaches the design behind it
  window.addEventListener("pointerdown", (e) => {
    const menu = $("menu-export");
    if (!menu.hidden && !menu.contains(e.target) && e.target.closest("#btn-export") == null) menu.hidden = true;
  });

  app.projects.start().then(() => {
    app.setMode(store.doc.mode || "beginner", true);
    vp.setView("home", scene.allBox().isEmpty() ? null : scene.allBox());
    app.refreshUI("version");
    if (CONVERT) { startConvertService(app); return; }
    app.tutorials.resumeIfAny();
    app.sharelink.offer(); // jumpstart-3d: share link. a design link that opened the page is offered now that the saved design is loaded
    app.backupNudge = initBackupNudge(app); // jumpstart-3d: single-file backup reminder
  });
  load.hideSplash(); // jumpstart-3d: load. the workspace is built: let the mouse in
}

// ------------------------------------------------------------------ modes
app.setMode = function (mode, initial) {
  if (app.mode === mode && !initial) return;
  if (app.command) app.command.cancel();
  // Chisel: sculpting in its own frame over the work area. Leaving it saves the
  // sculpts into the design as mesh bodies.
  const wasChisel = app.mode === "chisel", wasArch = app.mode === "arch";
  app.mode = mode;
  document.getElementById("app").dataset.mode = mode;
  $("mode-beginner").setAttribute("aria-pressed", mode === "beginner");
  $("mode-advanced").setAttribute("aria-pressed", mode === "advanced");
  $("mode-chisel").setAttribute("aria-pressed", mode === "chisel");
  $("mode-arch").setAttribute("aria-pressed", mode === "arch");
  if (wasArch && mode !== "arch") app.arch.leave();
  if (mode === "chisel") {
    $("inspector").hidden = true;
    document.querySelectorAll(".popover").forEach((p) => p.remove());
    app.chisel.enter();
    app.refreshUI("mode");
    return;
  }
  if (wasChisel) app.chisel.leave();
  // Architect: its own tools and panels in the same 3D view
  if (mode === "arch") {
    document.querySelectorAll(".popover").forEach((p) => p.remove());
    app.arch.enter();
    app.refreshUI("mode");
    return;
  }
  // panels that belong to the other mode
  $("inspector").hidden = true;
  document.querySelectorAll(".popover").forEach((p) => p.remove());
  app.vp.setGridStyle(mode === "beginner" ? "workplane" : "lines");
  app.scene.state.mode = mode;
  app.scene.showSketches = $("nav-sketches").getAttribute("aria-pressed") === "true";
  $("nav-fit").title = mode === "beginner" ? "Fit all (F)" : "Fit all (Shift+F)";
  app.scene.syncSketches(store.view);
  app.scene.refresh();
  $("browser").hidden = mode !== "advanced";
  $("shapes").hidden = mode !== "beginner";
  $("shapes-tab").hidden = mode !== "beginner";
  $("timeline").hidden = mode !== "advanced";
  app.vp.handler = app.sketcher.active ? app.sketcher.handler : mode === "beginner" ? app.beginner.handler : app.advanced.handler;
  app.refreshUI("mode");
  requestAnimationFrame(() => app.vp.resize());
};

// The top-bar switch: change modes while working. The design remembers the
// mode it was last used in and reopens in it.
app.switchMode = function (mode) {
  if (app.mode === mode) return;
  app.setMode(mode);
  if (store.doc.mode !== mode) {
    store.doc.mode = mode;
    app.projects.changed();
  }
  if (mode !== "chisel" && mode !== "arch") app.toast(mode === "advanced" ? "Advanced mode: sketches, features and the timeline" : "Beginner mode: drag shapes, group and cut with holes");
};

// Slice (like Fusion's sketch palette option): when a sketch plane runs through a body, the part
// of the bodies between the camera and the plane is cut away (view only), so the sketch can be
// seen and drawn on. It stays on through an Extrude started from the sketch.
function planeCutsBodies(plane) {
  const P = new THREE.Plane().setFromNormalAndCoplanarPoint(new THREE.Vector3(...plane.n).normalize(), new THREE.Vector3(...plane.o));
  const v = new THREE.Vector3();
  for (const view of app.scene.views.values()) {
    if (!view.mesh || !view.body || view.body.hidden || view.group.visible === false) continue;
    const pos = view.mesh.geometry.attributes.position;
    if (!pos) continue;
    view.mesh.updateMatrixWorld();
    let above = false, below = false;
    const step = Math.max(1, Math.floor(pos.count / 20000));
    for (let i = 0; i < pos.count; i += step) {
      const d = P.distanceToPoint(v.fromBufferAttribute(pos, i).applyMatrix4(view.mesh.matrixWorld));
      if (d > 0.05) above = true; else if (d < -0.05) below = true;
      if (above && below) return true;
    }
  }
  return false;
}
app.sketchSlice = { on: false, auto: false, plane: null };
app.setSketchSlice = function (on) {
  const sk = app.sketcher.sketch;
  const sec = app.section;
  if (!sec) return;
  if (on && sk) {
    const only = new Map();
    for (const view of app.scene.views.values()) if (view.body) only.set(view.body.id, view.dataVer);
    app.sketchSlice = { on: true, plane: sk.plane };
    sec.set({ ref: { n: sk.plane.n, o: sk.plane.o }, d: -0.05, flip: false, hatch: false, cap: false, only, slice: true }); // just behind the plane, so the sketch draws over the cut
  } else {
    if (sec.info && sec.info.slice) sec.clear();
    app.sketchSlice = { on: false, plane: null };
  }
};
app.enterSketch = function (id) {
  app.shapeClosedTold = false; // jumpstart-3d: direct edit. the "shape closed" note shows once per sketch visit
  if (app.command) app.command.cancel();
  app.select([]);
  app.sketcher.enter(id);
  app.scene.state.hideSketch = id;
  app.scene.syncSketches(store.view);
  const sk = app.sketcher.sketch;
  // turn Slice on by itself when the plane passes through a body (and no section is in use)
  if (sk && !(app.section && app.section.on && !app.section.info.slice) && planeCutsBodies(sk.plane)) app.setSketchSlice(true);
  app.refreshUI("sketch");
};
app.exitSketch = function (keepSlice = false) {
  if (!app.sketcher.active) return;
  const leaving = app.sketcher.active;
  if (!keepSlice) app.setSketchSlice(false);
  app.sketcher.exit();
  app.scene.state.hideSketch = null;
  app.scene.syncSketches(store.view);
  app.vp.handler = app.mode === "beginner" ? app.beginner.handler : app.advanced.handler;
  app.refreshUI("sketch");
  // what to do with the sketch next (Extrude it, cut it in, revolve it), one click away
  if (!keepSlice && app.mode === "advanced" && app.advanced && app.advanced.nextStep) app.advanced.nextStep(leaving);
};

// ------------------------------------------------------------------ selection
// ------------------------------------------------------------------ preferences (this browser)
// the snap sizes on offer follow the units (values stay in mm)
const snapPick = { mm: "1", in: String(25.4 / 16) };
// jumpstart-3d: "mm · millimetres"; a phone shows the short part only (.unit-long in index.html)
function showUnitName() { const [short, long] = unitName().split(" · "); $("unit-toggle").replaceChildren(el("span", {}, short, el("span", { class: "unit-long" }, " · " + long))); }
function fillSnapSizes() {
  const sel = $("snap"), u = getUnit();
  sel.innerHTML = "";
  sel.append(el("option", { value: "0" }, "Off · free")); // jumpstart-3d: move step
  for (const [v, label] of SNAP_SIZES[u]) sel.append(el("option", { value: String(v) }, label));
  snapPick[u] = [...sel.options].some((o) => o.value === snapPick[u]) ? snapPick[u] : String(SNAP_SIZES[u][u === "in" ? 2 : 3][0]);
  sel.value = app.snapOn ? snapPick[u] : "0";
  gridFromSnap();
}
function gridFromSnap() {
  const v = +app.snapSize();
  if (getUnit() === "in") { app.vp.gridUnit = "in"; app.vp.gridBase = Math.max(v, 25.4 / 64); }
  else { app.vp.gridUnit = "mm"; app.vp.gridBase = Math.max(v, 0.1) >= 1 ? 1 : 0.1; }
  app.vp.request();
}
function readPrefs() { try { return JSON.parse(localStorage.getItem("workplane.ui.v1") || "{}"); } catch (e) { return {}; } }
function savePrefs() {
  try { localStorage.setItem("workplane.ui.v1", JSON.stringify({ skw: sketchStyle.width, skc: sketchStyle.color, theme: app.themePref, layout: app.layoutPref, tablet: !!app.tabletOn, pen: !!app.penOn, gridOff: !!app.gridOff, tabletPrevLayout: app.tabletPrevLayout || null, snap: app.snapOn, obj: app.objectSnap, faces: app.faceSnap, grid: snapPick.mm, gridIn: snapPick.in, lightOn: app.vp.realistic, appear: app.scene.state.appearance !== false })); } catch (e) {}
}
function loadPrefs() {
  const p = readPrefs();
  if (p.grid) snapPick.mm = p.grid;
  if (p.gridIn) snapPick.in = p.gridIn;
  fillSnapSizes();
  showUnitName();
  app.objectSnap = p.obj !== false;
  app.faceSnap = p.faces !== false; // jumpstart-3d: face snap
  $("snap-obj").setAttribute("aria-pressed", app.objectSnap);
  app.setSnap(p.snap !== false, true);
  app.setSketchStyle({ width: p.skw || "thin", color: p.skc || "theme" }, true);
  app.setTheme(p.theme || "system", true);
  app.setLayout(p.layout || "default", true);
  app.tabletPrevLayout = p.tabletPrevLayout || null;
  app.setTabletMode(!!p.tablet, true);
  app.setPenMode(!!p.pen, true);
  app.setGridShown(!p.gridOff, true);
  // an iPad (or other tablet) that hasn't chosen yet: suggest Tablet & Pencil mode once
  if (p.tablet === undefined && isTablet()) setTimeout(() => app.toast("On an iPad or tablet? Turn on Tablet & Pencil mode in the Customize menu: fingers move the view, the Apple Pencil draws and picks precisely."), 4000); // jumpstart-3d: Customize replaces the theme icon
  // realistic lighting starts off (faster); it stays on only for someone who turned it on themselves
  app.setLighting(p.lightOn === true, true);
  app.setAppearances(p.appear !== false, true);
  let perf = "auto"; try { perf = localStorage.getItem(PERF_KEY) || "auto"; } catch (e) {}
  app.setPerf(perf, true);
  initMeshDetail(app);
  app.vp.onSlow = onSlow;
}

app.setSnap = function (on, quiet) {
  app.snapOn = !!on;
  $("snap-toggle").setAttribute("aria-pressed", app.snapOn);
  $("snap").value = app.snapOn ? app.snapSize() : "0"; // jumpstart-3d: move step. the list is never disabled; Off · free shows while snapping is off
  app.syncSnapMenu && app.syncSnapMenu();
  app.chisel && app.chisel.snapChanged && app.chisel.snapChanged();
  if (!quiet) { app.toast(app.snapOn ? "Grid snapping on" : "Grid snapping off: shapes and sketch points move freely"); savePrefs(); }
  if (app.sketcher.active) app.advanced.sketchUI("snap");
};

// snapping to other objects and bodies (corners, edge middles, centers), on its own switch
app.setObjectSnap = function (on, quiet) {
  app.objectSnap = !!on;
  $("snap-obj").setAttribute("aria-pressed", app.objectSnap);
  app.syncSnapMenu && app.syncSnapMenu();
  app.chisel && app.chisel.snapChanged && app.chisel.snapChanged();
  if (!quiet) { app.toast(app.objectSnap ? "Snapping to objects and bodies on" : "Snapping to objects and bodies off"); savePrefs(); }
};

// jumpstart-3d: face snap. a dragged shape lands on the face under the pointer
app.setFaceSnap = function (on, quiet) {
  app.faceSnap = !!on;
  app.syncSnapMenu && app.syncSnapMenu();
  if (!quiet) { app.toast(app.faceSnap ? "Snapping to faces on" : "Snapping to faces off"); savePrefs(); }
};

// Performance: Normal (lightest), High or Ultra (sharpest) change only how the 3D view is drawn (pixels
// and shadow detail, the same while anything moves), never the models, tools or exports. Auto picks one for this
// computer (Chromebooks and low-memory machines start lighter) and steps down if frames come
// slowly while you work; the step is remembered on this computer.
// (saved under new names: in v1.93.6 the names ran the other way)
const PERF_KEY = "jumpstart.perfmode", PERF_AUTO_KEY = "jumpstart.perfmode.auto";
const PERF_NAMES = { normal: "Normal", high: "High", ultra: "Ultra" };
function detectPerf() {
  const ua = navigator.userAgent || "", mem = navigator.deviceMemory || 8, cores = navigator.hardwareConcurrency || 8;
  let gpu = "";
  try { const gl = app.vp.renderer.getContext(), ext = gl.getExtension("WEBGL_debug_renderer_info"); gpu = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); } catch (e) {}
  if (/SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu)) return "normal";
  // iPhone / iPad: Safari hides the memory and core count; their very sharp screens and the
  // memory limit Safari sets for a web page make the middle mode the safe start
  if (IS_IOS) return "high";
  if (mem <= 2 || cores <= 2) return "normal";
  if (/CrOS/.test(ua) || LOW_MEMORY || cores <= 4 || /Mali|PowerVR|Adreno|Intel.*(HD Graphics( [45]\d\d)?$|HD Graphics [45]\d\d|UHD Graphics 6\d\d)/i.test(gpu)) return "high"; // jumpstart-3d: shared device memory signal
  return "ultra";
}
// from the sharpest to the lightest (Auto steps along this when things get slow)
const PERF_ORDER = ["ultra", "high", "normal"];
app.perfLevel = "ultra";
// Building speed: how many geometry engines (processor cores) build at once
app.planEngines = planEngines;
app.setEngines = function (speed, quiet) {
  const k = app.kernel;
  if (!k) return;
  if (speed) k.setSpeed(speed);
  document.querySelectorAll("#menu-theme button[data-engines]").forEach((b) => b.setAttribute("aria-checked", b.dataset.engines === k.speed));
  const note = document.getElementById("engines-auto-note");
  if (note) { const n = k.oneEngine ? 1 : planEngines({ ...k.dev, battery: k.battery, speed: "auto", learned: k.learned }); note.textContent = n > 1 ? "up to " + n + " here" : "one engine here"; } // jumpstart-3d: plain words for one
  if (speed && !quiet) app.toast(speed === "save" ? "Building speed: one engine (least memory)." : "Building speed: " + (k.enginesWanted() > 1 ? "up to " + k.enginesWanted() + " engines" : "one engine") + " on this computer" + (speed === "auto" && k.battery ? " (fewer while it's on battery)" : "") + ".");
};
app.setPerf = function (pref, quiet) {
  if (!["auto", "normal", "high", "ultra"].includes(pref)) pref = "auto";
  app.perfPref = pref;
  let auto = null;
  try { auto = localStorage.getItem(PERF_AUTO_KEY); } catch (e) {}
  const detected = detectPerf();
  // Auto: what this computer looks like, or a lighter mode it stepped down to before
  const autoLevel = auto && PERF_ORDER.indexOf(auto) > PERF_ORDER.indexOf(detected) ? auto : detected;
  const level = pref === "auto" ? autoLevel : pref;
  app.perfLevel = level;
  app.vp.setPerf(level);
  app.chiselPerf && app.chiselPerf(level);
  app.gameStudio && app.gameStudio.setPerf && app.gameStudio.setPerf(level);
  app.labels && app.labels.refresh && app.labels.refresh();
  document.querySelectorAll("#menu-theme button[data-perf]").forEach((b) => b.setAttribute("aria-checked", b.dataset.perf === pref));
  const note = document.getElementById("perf-auto-note"); if (note) note.textContent = "now " + PERF_NAMES[autoLevel];
  if (!quiet) { try { localStorage.setItem(PERF_KEY, pref); } catch (e) {} app.toast(PERF_NAMES[level] + (pref === "auto" ? " (Auto)" : "") + ": " + (level === "ultra" ? "the sharpest picture, for powerful computers." : level === "high" ? "fewer pixels and lighter shadows, for most laptops and Chromebooks." : "the lightest drawing, for slower computers.")); }
};
let slowTold = false;
function onSlow() {
  const i = PERF_ORDER.indexOf(app.perfLevel);
  if (app.perfPref === "auto" && i < 2) {
    const next = PERF_ORDER[i + 1];
    try { localStorage.setItem(PERF_AUTO_KEY, next); } catch (e) {}
    app.setPerf("auto", true);
    app.toast("Switched to " + PERF_NAMES[next] + " to keep things smooth. You can change it in the Customize menu."); // jumpstart-3d: Customize replaces the theme icon
  } else if (app.perfPref !== "auto" && i < 2 && !slowTold) {
    slowTold = true;
    app.toast("Things look slow on this computer. Try " + (i === 0 ? "High or Normal" : "Normal") + " in the Customize menu: " + (i === 0 ? "they draw" : "it draws") + " less, and every tool still works."); // jumpstart-3d: Customize replaces the theme icon
  }
}

// Sketch lines: width and colour, everywhere sketches are drawn (Advanced, Beginner, Chisel).
app.setSketchStyle = function (patch, quiet) {
  if (patch.width && SKETCH_WIDTHS.some((x) => x[0] === patch.width)) sketchStyle.width = patch.width;
  if (patch.color && SKETCH_COLORS.some((x) => x[0] === patch.color)) sketchStyle.color = patch.color;
  document.querySelectorAll("#sk-widths button").forEach((b) => b.setAttribute("aria-checked", b.dataset.skw === sketchStyle.width));
  document.querySelectorAll("#sk-colors button").forEach((b) => b.setAttribute("aria-checked", b.dataset.skc === sketchStyle.color));
  if (app.scene) app.scene.syncSketches(store.view);
  if (app.sketcher && app.sketcher.active) app.sketcher.redraw();
  if (app.vp) app.vp.request();
  // Chisel reads the colours when its theme is (re)applied
  try { app.chiselTheme && app.chiselTheme(); } catch (e) {}
  if (!quiet) savePrefs();
};

// Layouts: where the tool bars sit. Default (top), Simplified (big labelled buttons on top), Clean
// (an icon rail on the left), Classic CAD (a labelled palette on the right) and Tablet (big tools at
// the bottom). Only CSS changes (html[data-layout]); every tool is the same in each.
const LAYOUTS = { default: "Default", simple: "Big buttons", clean: "Clean", classic: "Classic CAD", tablet: "Tablet" }; // jumpstart-3d: his "Simplified" layout reads "Big buttons" beside our Simple | Original switch
app.layoutPref = "default";
app.setLayout = function (name, quiet) {
  if (!LAYOUTS[name]) name = "default";
  app.layoutPref = name;
  if (name === "default") delete document.documentElement.dataset.layout;
  else document.documentElement.dataset.layout = name;
  document.querySelectorAll("#menu-theme button[data-layout]").forEach((b) => b.setAttribute("aria-checked", b.dataset.layout === name));
  document.getElementById("ribbon-menu")?.remove();
  // the view and the panels size themselves to the new space
  requestAnimationFrame(() => { window.dispatchEvent(new Event("resize")); app.vp && app.vp.request(); });
  if (!quiet) {
    savePrefs();
    app.toast(LAYOUTS[name] + " layout: " + ({ default: "tools across the top.", simple: "bigger buttons with names.", clean: "icons down the left side (hover for names).", classic: "a tool palette down the right side.", tablet: "big tools along the bottom." })[name] + " Change it any time in the Customize menu."); // jumpstart-3d: Customize replaces the theme icon
  }
};

// Tablet & Pencil mode, for iPad and other tablets (html[data-device="tablet"]): the Tablet layout
// with big touch targets, the pencil as a precise pointer and fingers for the view (viewport.js
// penMode), keys on screen (Undo, Redo, Shift, Delete, Esc, Enter, Fit), finger taps for undo and
// redo, a long press for the right-click menu, and no page zoom or text pop-ups when tapping.
function isTablet() {
  const ua = navigator.userAgent || "";
  return /iPad|Android(?!.*Mobile)|Tablet/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
}
// the Grid button by the units: hide or show the grid (the workplane's and a sketch's own);
// snapping goes on working with it hidden
app.gridOff = false;
app.setGridShown = function (on, quiet) {
  app.gridOff = !on;
  if (app.vp) { app.vp.gridOff = app.gridOff; app.vp.request(); }
  const b = document.getElementById("grid-toggle");
  if (b) b.setAttribute("aria-pressed", String(!app.gridOff));
  if (!quiet) { savePrefs(); app.toast(app.gridOff ? "Grid hidden. Snapping still works; the Grid button shows it again." : "Grid shown."); }
};
// Pen & Touch mode (the Pen button by the units), for touch-screen computers and styluses, like
// Shapr3D: the pen draws, picks and drags handles like a mouse (and hovers where the screen can
// tell), fingers move the view (one orbits, two pan and pinch-zoom) and tap to pick; a hand
// resting on the screen while the pen is down is ignored; two-finger tap undo, three-finger redo,
// long press for the menu. Tablet & Pencil mode (iPad) includes it.
app.penOn = false;
app.setPenMode = function (on, quiet) {
  app.penOn = !!on;
  if (app.vp) app.vp.penMode = app.penOn || app.tabletOn;
  if (app.penOn) document.documentElement.dataset.pen = "on"; else delete document.documentElement.dataset.pen;
  const b = document.getElementById("pen-toggle");
  if (b) b.setAttribute("aria-pressed", String(app.penOn || app.tabletOn));
  if (!quiet) {
    savePrefs();
    app.toast(app.penOn ? "Pen & Touch mode: draw and pick with the pen; one finger orbits, two fingers pan and zoom, a finger tap picks. Two-finger tap: undo, three-finger tap: redo, long press: menu." : "Pen & Touch mode off: a finger draws and picks again, a drag on empty space orbits.");
  }
};
// Fonts you load yourself (any font picker: "+ Load your own font…"). The file goes into the
// design (doc.assets["font:user-…"]), so the design keeps working on another computer and for
// anyone you share it with; the geometry engine gets it like any imported file.
// jumpstart-3d: a font inside a design is outside data. fontguard.js checks each one before the page or the engine gets it, and a bad
// one is left out (its text shows in Rounded sans). The pickers offer the fonts this design carries, not those of one opened before.
const docFonts = new Map(); // key -> the data registered on this page
function syncDocFonts(doc) {
  const { assets, dropped, changed } = cleanFontAssets(doc.assets, readFontFile);
  if (changed) doc.assets = assets;
  if (dropped.length) app.toast(`Left out ${dropped.length === 1 ? "a font" : dropped.length + " fonts"} that could not be used safely (${dropped.slice(0, 3).join(", ")}${dropped.length > 3 ? "…" : ""}). Text in ${dropped.length === 1 ? "it" : "them"} shows in Rounded sans.`, "err");
  const here = new Map();
  for (const [id, a] of Object.entries(assets || {})) { const key = a && a.kind === "font" && fontAssetKey(id); if (key) here.set(key, a); }
  for (const [key, data] of docFonts) if (here.get(key)?.data !== data) { dropFont(key); docFonts.delete(key); }
  for (const [key, a] of here) if (!docFonts.has(key)) { registerFont(key, a.data, a.name || "My font", "Your fonts"); docFonts.set(key, a.data); }
}
fontHooks.load = () => new Promise((resolve) => {
  const inp = document.createElement("input");
  inp.type = "file"; inp.accept = ".ttf,.otf,.woff,font/ttf,font/otf,font/woff";
  inp.oncancel = () => resolve(null);
  inp.onchange = async () => {
    const f = inp.files && inp.files[0];
    if (!f) return resolve(null);
    try {
      if (f.size > FONT_LIMITS.BYTES) throw new Error("That font file is very big (over 8 MB). Pick a smaller one (a single style, not a whole family).");
      const r = checkUserFont(new Uint8Array(await f.arrayBuffer()), f.name.replace(/\.\w+$/, ""), readFontFile);
      if (!r.ok) throw new Error(r.error);
      const id = "font:" + r.key;
      if (!(store.doc.assets || {})[id]) {
        const font = { kind: "font", name: r.name, data: toBase64(r.bytes) };
        if (cleanFontAssets({ ...store.doc.assets, [id]: font }, readFontFile).dropped.length) throw new Error(`This design already carries as many fonts as it can (${FONT_LIMITS.COUNT}, or ${FONT_LIMITS.TOTAL / 1e6} MB together).`);
        store.update((d) => { d.assets = d.assets || {}; d.assets[id] = font; }, "Load font"); // syncDocFonts registers it
      }
      app.toast(`"${r.name}" is loaded and saved in this design. Find it under Your fonts in any font list.`);
      resolve(r.key);
    } catch (e) { app.toast(e.message || String(e), "err"); resolve(null); }
  };
  inp.click();
});
app.tabletOn = false;
app.setTabletMode = function (on, quiet) {
  on = !!on;
  const was = app.tabletOn;
  app.tabletOn = on;
  if (on) document.documentElement.dataset.device = "tablet";
  else delete document.documentElement.dataset.device;
  if (app.vp) { app.vp.penMode = on || !!app.penOn; if (!on) { app.vp.shiftDown = false; } }
  { const pb = document.getElementById("pen-toggle"); if (pb) pb.setAttribute("aria-pressed", String(on || !!app.penOn)); }
  // the Tablet layout goes with it; turning the mode off brings back the layout from before
  if (on && !was && app.layoutPref !== "tablet") { app.tabletPrevLayout = app.layoutPref; app.setLayout("tablet", true); }
  if (!on && was && app.layoutPref === "tablet" && app.tabletPrevLayout && app.tabletPrevLayout !== "tablet") { app.setLayout(app.tabletPrevLayout, true); app.tabletPrevLayout = null; }
  const b = document.querySelector('#menu-theme button[data-device="tablet"]');
  if (b) b.setAttribute("aria-checked", on);
  tabletKeys(on);
  requestAnimationFrame(() => { window.dispatchEvent(new Event("resize")); app.vp && app.vp.request(); });
  if (!quiet) {
    savePrefs();
    app.toast(on ? "Tablet & Pencil mode: draw and pick with the Apple Pencil, move the view with your fingers (one to orbit, two to pan and zoom). Two-finger tap: undo, three-finger tap: redo, long press: menu. The keys on the left of the view stand in for a keyboard." : "Tablet & Pencil mode is off.");
  }
};
// the on-screen keys, down the left edge of the view
function tabletKeys(on) {
  let bar = document.getElementById("tabkeys");
  if (!on) { if (bar) bar.remove(); return; }
  if (bar) return;
  const vpEl = document.getElementById("viewport");
  if (!vpEl) return;
  const key = (k) => document.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
  const svg = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const keys = [
    ["tk-undo", "Undo", svg('<path d="M9 14 4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>'), () => app.undo()],
    ["tk-redo", "Redo", svg('<path d="m15 14 5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>'), () => app.redo()],
    ["tk-shift", "Shift: the next tap adds to the selection (tap twice to keep it on)", svg('<path d="M12 4 4 12h4v7h8v-7h4z"/>'), null],
    ["tk-del", "Delete the selection", svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'), () => key("Delete")],
    ["tk-esc", "Esc: cancel or step out", '<b>Esc</b>', () => key("Escape")],
    ["tk-ok", "Enter: OK or finish", svg('<path d="M5 12l5 5L20 7"/>'), () => { if (app.command && document.getElementById("cmd-ok")) app.submitCommand ? app.submitCommand() : document.getElementById("cmd-ok").click(); else key("Enter"); }],
    ["tk-fit", "Fit everything in the view", svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'), () => app.fit()],
  ];
  bar = document.createElement("div");
  bar.id = "tabkeys"; bar.className = "tabkeys"; bar.setAttribute("role", "toolbar"); bar.setAttribute("aria-label", "Keys for tablets");
  for (const [id, title, icon, fn] of keys) {
    const b = document.createElement("button");
    b.id = id; b.title = title; b.setAttribute("aria-label", title); b.innerHTML = icon;
    if (fn) b.onclick = (e) => { e.preventDefault(); fn(); };
    bar.append(b);
  }
  // Shift: one tap = for the next pick, a second tap = stays on (locked), a third = off
  const sh = bar.querySelector("#tk-shift");
  let state = 0;
  const show = () => { sh.setAttribute("aria-pressed", state > 0); sh.classList.toggle("locked", state === 2); if (app.vp) app.vp.shiftDown = state > 0; };
  sh.onclick = (e) => { e.preventDefault(); state = (state + 1) % 3; show(); };
  if (app.vp) app.vp.endShift = () => { if (state === 1) { state = 0; show(); } };
  show();
  vpEl.append(bar);
}

// Light, dark and high-contrast interface. "system" follows the device setting.
app.setTheme = function (pref, quiet) {
  app.themePref = pref;
  const name = pref === "system" ? (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light") : pref;
  document.documentElement.dataset.ui = name;
  setThemeColors(name);
  document.querySelectorAll("#menu-theme button[data-theme]").forEach((b) => b.setAttribute("aria-checked", b.dataset.theme === pref));
  if (app.vp) {
    app.vp.setGridStyle(app.mode === "beginner" ? "workplane" : "lines");
    // rebuild materials that carry theme colors
    for (const v of app.scene.views.values()) v.key = null;
    app.scene.refresh();
    app.scene.syncSketches(store.view);
    if (app.sketcher.active) app.sketcher.redraw();
  }
  if (!quiet) savePrefs();
};

// ------------------------------------------------------------------ object snapping
// While dragging, line up the moving shapes' edges and centers with other shapes.
const snapBoxCache = new Map();
const guideGroup = { g: null };
function otherBoxes(skip) {
  const out = [];
  for (const b of store.doc.bodies) {
    if (skip.has(b.id) || b.hidden) continue;
    const key = (b._key || "") + JSON.stringify(b.m);
    let c = snapBoxCache.get(b.id);
    if (!c || c.key !== key) {
      const box = app.scene.boxWithMatrix(b.id, new THREE.Matrix4().fromArray(b.m));
      c = { key, box };
      snapBoxCache.set(b.id, c);
    }
    if (c.box) out.push(c.box);
  }
  return out;
}
app.snapToObjects = function (ids, boxes, delta, axes) {
  app.clearSnapGuides();
  if (!app.objectSnap || !boxes) return { delta };
  const moving = new THREE.Box3();
  for (const id of ids) { const b = boxes.get(id); if (b) moving.union(b); }
  if (moving.isEmpty()) return { delta };
  const others = otherBoxes(new Set(ids));
  if (!others.length) return { delta };
  const mv = moving.clone().translate(delta);
  const tol = 8 * app.vp.pixelSize(mv.getCenter(new THREE.Vector3()));
  const vals = (b, k) => [b.min[k], (b.min[k] + b.max[k]) / 2, b.max[k]];
  const out = delta.clone();
  const guides = [];
  for (const k of axes) {
    let best = null;
    for (const o of others) for (const a of vals(mv, k)) for (const t of vals(o, k)) {
      const d = t - a;
      if (Math.abs(d) < tol && (!best || Math.abs(d) < Math.abs(best.d))) best = { d, at: t, o };
    }
    if (best) { out[k] += best.d; guides.push({ k, at: best.at, o: best.o }); }
  }
  if (guides.length) {
    const fin = moving.clone().translate(out);
    const g = new THREE.Group();
    const mat = new THREE.LineDashedMaterial({ color: theme.c.hover, dashSize: 2, gapSize: 1.5, depthTest: false, transparent: true });
    for (const s of guides) {
      const both = fin.clone().union(s.o);
      let a, b;
      if (s.k === "x") { a = new THREE.Vector3(s.at, both.min.y, fin.min.z); b = new THREE.Vector3(s.at, both.max.y, fin.min.z); }
      else if (s.k === "y") { a = new THREE.Vector3(both.min.x, s.at, fin.min.z); b = new THREE.Vector3(both.max.x, s.at, fin.min.z); }
      else { const c = fin.getCenter(new THREE.Vector3()); a = new THREE.Vector3(both.min.x, c.y, s.at); b = new THREE.Vector3(both.max.x, c.y, s.at); }
      const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), mat);
      l.computeLineDistances();
      l.renderOrder = 30;
      g.add(l);
    }
    app.vp.overlay.add(g);
    guideGroup.g = g;
    app.vp.request();
  }
  return { delta: out };
};
app.clearSnapGuides = function () {
  if (guideGroup.g) { app.vp.overlay.remove(guideGroup.g); guideGroup.g.traverse((o) => o.geometry && o.geometry.dispose()); guideGroup.g = null; app.vp.request(); }
};

// L / R / C outside a sketch: start a sketch with that tool, as in Fusion
app.insertFile = (kind) => app.advanced.insertFile(kind);
app.startSketchTool = function (tool) {
  if (app.sketcher.active) { app.sketcher.setTool(tool); return; }
  app.advanced.createSketch({ tool });
};

// ------------------------------------------------------------------ updates
const SITE_URL = "https://classyapps.org/";
// jumpstart-3d: check community builds only on demand; never trust response links or HTML.
const UPDATE_URL = "https://api.github.com/repos/MaxSikorski/jumpstart-3d/releases/latest";
const RELEASE_URL = "https://github.com/MaxSikorski/jumpstart-3d/releases/latest";
async function checkForUpdates(btn) {
  const msg = document.getElementById("ab-upmsg");
  const say = (...kids) => { if (!msg) return; msg.hidden = false; msg.replaceChildren(...kids); try { msg.scrollIntoView({ block: "nearest" }); } catch (e) {} };
  btn.disabled = true; btn.textContent = "Checking…";
  let timeout;
  try {
    const ctl = new AbortController();
    timeout = setTimeout(() => ctl.abort(), 8000);
    const r = await fetch(UPDATE_URL, { method: "GET", credentials: "omit", referrerPolicy: "no-referrer", cache: "no-store", signal: ctl.signal });
    if (r.status !== 200) throw new Error("HTTP " + r.status);
    const info = await r.json();
    const match = typeof info?.tag_name === "string" && info.tag_name.match(/-community\.(\d+)$/);
    const build = match ? Number(match[1]) : NaN;
    if (!Number.isSafeInteger(build) || ctl.signal.aborted) throw new Error("Invalid release or timeout");
    if (build > BUILD) {
      say(el("b", {}, `Build ${build} is available`), " ", el("a", { href: RELEASE_URL, target: "_blank", rel: "noopener" }, "Get the new build"));
    } else say(el("b", {}, "You have the latest build"));
  } catch (err) {
    say("Couldn't check for updates");
  } finally { clearTimeout(timeout); btn.disabled = false; btn.textContent = "Check for updates"; }
}

app.checkForUpdates = checkForUpdates; // jumpstart-3d: Simple's About calls the same check

// keyboard shortcuts sheet
app.showAbout = function () {
  // (an item is [bold heading, text], or a plain sentence)
  const sec = (title, items) => el("section", {}, el("h3", {}, title), el("ul", {}, ...items.map((it) => (typeof it === "string" ? el("li", {}, it) : el("li", {}, el("b", {}, it[0]), " " + it[1])))));
  const back = el("div", { class: "modal-back", onclick: (e) => { if (e.target === back) back.remove(); } });
  const logo = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 16.5 12 21l9-4.5L12 12z" fill="#2d63c8"/><path d="M3 12 12 16.5 21 12 12 7.5z" fill="#6f98d8"/><path d="M3 7.5 12 12l9-4.5L12 3z" fill="#c9d3df"/></svg>';
  const modal = el("div", { class: "modal about", role: "dialog", "aria-label": "About JumpStart 3D" },
    el("header", {}, el("h2", {}, "About"), el("button", { class: "xbtn", "aria-label": "Close", html: ICON.close, onclick: () => back.remove() })),
    el("div", { class: "mbody", id: "about-body" },
      // jumpstart-3d: display both release numbers in About.
      el("div", { class: "ab-head", html: logo }, el("div", {}, el("b", {}, "JumpStart 3D ", el("span", { class: "ab-hver" }, "Version " + BUILD_LABEL)), el("span", {}, "3D design for the browser: start simple, grow into real CAD, then 3D print it."))),
      el("div", { class: "ab-update ab-top" },
        el("button", { class: "btn", id: "ab-check", onclick: (e) => checkForUpdates(e.currentTarget) }, "Check for updates"),
        el("button", { class: "btn", id: "ab-report", onclick: () => { back.remove(); app.showReport(); } }, "Report a problem"), // jumpstart-3d: report
        el("button", { class: "btn", id: "ab-slow", onclick: () => app.showSlowHelp() }, "Slow bodies"),
        el("button", { class: "btn", id: "ab-tablet", title: "For iPad and other tablets: the Apple Pencil draws and picks, fingers move the view. Also in the Customize menu under Device.", onclick: (e) => { app.setTabletMode(!app.tabletOn); e.currentTarget.textContent = app.tabletOn ? "Tablet & Pencil mode: on" : "Tablet & Pencil mode: off"; } }, app.tabletOn ? "Tablet & Pencil mode: on" : "Tablet & Pencil mode: off"), // jumpstart-3d: Customize replaces the theme icon
        // jumpstart-3d: the main button goes to the community build; the author's site stays as a second link
        el("a", { class: "btn primary", id: "ab-community", href: "https://github.com/MaxSikorski/jumpstart-3d", target: "_blank", rel: "noopener" }, "Visit the community build"),
        // jumpstart-3d: support link (community build), at the top of About
        el("a", { class: "btn", id: "ab-support", href: "https://buy.stripe.com/28E4gydyeetR0S9aNb0gw08", target: "_blank", rel: "noopener" }, "Support"),
        el("a", { class: "btn", id: "ab-site", href: SITE_URL, target: "_blank", rel: "noopener" }, "The JumpStart original's site")),
      el("p", { class: "ab-upmsg", id: "ab-upmsg", role: "status", hidden: true }),
      sec("New in version 3.0.8.90", [
        ["Gameboard Maker (Makers, under Toys & games):", "board games to print. Start from a template in the style of a well-known kind of game, all our own layouts: four in a row (a frame that stands up, with discs and a release bar), a property loop (corner squares, colour bands, card spaces), a life path (a winding track over hills, with a spinner and peg cars), chess and checkers, a ship hunt (two grids with peg holes that fold up), a race home (start circles and home lanes), a face-flip board (frames that rock up and down), a haunted house escape (two floors, stairs, walls and trap squares), a chain-reaction trap (a track and a stage for ramps, stairs and a drop cage), a hex island, or a blank grid."],
        ["Paint & edit tiles:", "click tiles right on the board to paint them (16 colours), write on them, raise or lower them a level (hills, stairs, upper floors) or give them a peg hole. Words are raised in their own colour or engraved. A title, letters and numbers round grids, a raised frame and rounded corners."],
        ["Folds for storage:", "cut the board in two or four panels that fold up, with pockets for magnets and pins along the folds to hold it flat while you play (the pins come with it)."],
        ["Pieces:", "pawns in each player's colour, a whole chess set, checkers, discs, pegs and peg cars, dice and a dice tray, a spinner with coloured numbered sections, card holders and card trays, houses and big buildings, coins, ships with peg holes, ramps, stairs, a drop cage, marbles and flip frames. Pieces of one kind and colour come as one part (Modify → Separate makes them single pieces). A print offset makes holes a little bigger and pegs a little smaller."],
        ["Print, export, keep editing:", "show it on the table or laid out to print; Add & export 3MF in colour (each tile colour is its own part) or plain STL; Sketch on the board opens a sketch on its top to draw, add shapes or trace a picture. Every part is an ordinary object afterwards, and double-clicking one opens the Gameboard Maker again with your painting kept."],
        ["Newer geometry engine:", "the modeling engine is the newer OpenCascade build (replicad-opencascadejs 1.2.1), which uses more of the processor's vector instructions (SIMD): a few percent quicker at building, with the same results."],
      ]),
      sec("New in version 3.0.8.89", [
        ["Faster on computers with more cores:", "the app now builds separate parts at the same time in several geometry engines, up to four on a computer with the processor cores and memory for it. A lamp, a fitted case or a big project opening builds several times faster on a multi-core laptop or desktop. The results are exactly the same."],
        ["Safe on Chromebooks and tablets:", "the number of engines comes from the memory as well as the cores (iPhones, iPads and computers with 4 GB of memory or less keep to one), fewer run on battery, idle ones close, and if an engine ever runs short of memory its work moves to the others and the app remembers to use fewer on that computer. The engine is compiled once and shared, so extra engines start quicker and use less memory."],
        ["Building speed:", "in the Customize menu: Auto (the default), Save memory (one engine) or Maximum (every core the memory allows). While a big job builds, the status bar shows how many engines are working."],
        ["Makers menu in groups:", "the maker apps are sorted under bold, highlighted headings, side by side: Storage & cases, Parts & mechanisms, Home & lights, Toys & games, Costumes, and Photos & voxels. Beginner's Makers menu is grouped the same way, in two columns, and now has Fitted Case and Lamp Maker too. Marble Run Maker and Scan Studio stay under More."],
        ["Stronger graphics chip:", "on laptops with two graphics chips the app asks for the more powerful one."],
        ["Touch sketching:", "a shape drawn with a finger (rectangle, circle, arc, polygon, line, spline, shape or freehand) puts its tool away when it's finished, while the sketch stays open, so your next touch turns the view. Tap the tool again, or press its key (R for Rectangle, C for Circle, L for Line…), to draw another. The mouse and the Apple Pencil keep the tool as before."],
      ]),
      sec("New in version 3.0.8.88", [
        ["Lamp Maker (Makers menu):", "make your own lamps and lights out of printable parts that screw together. Seven styles to start from: desk lamp, large table lamp, small or night light, floor (standing) lamp, hanging pendant, ceiling flush mount and clamp lamp. Change anything: the base (round, square, hexagon or dome; hollow for wiring, a switch or a weight; a bottom plate held on with self-tapping screws, heat-set inserts or wood screws; felt-pad recesses; a cable groove or side hole pointing any way; a rocker or round switch hole; engraved or raised words), the stem (any height, in as many pieces as you like, round, hexagon or square), an arm with two elbows to point the light (with set-screw holes to lock them), a clamp with a knurled screw for a table edge, or a ceiling canopy with a cable grip and drop."],
        ["Sockets and shades:", "socket holders for E26 and E27 standard bulbs, E12 and E14 small bulbs (with a threaded hole for the lamp pipe, 1/8 IPS or M10×1, or a plain hole for its nut), GU10 spots, LED pucks and an LED strip column. Shades screw onto the holder (a cap with vent holes) or sit round the bulb on spokes: drum, cone, bell, dome, globe or lantern, with dots, stars, hearts or slots cut through."],
        ["Threads that print:", "every joint is a modeled screw thread (or a push fit), and one print offset moves every thread and fit a little into the part so they screw together straight off the printer."],
        ["Light it up:", "see the lamp switched on in a room, on a desk, on the floor, clamped to a table or hung from the ceiling, in 3D: the light casts real shadows (patterns in the shade show on the walls), the shade glows; dim it, change the colour and the time of day, and save a picture."],
        ["Print and export:", "show the parts put together or laid out to print; Add & export 3MF (each part in its colour) or STL. The parts are ordinary objects in your design: fillet, chamfer, emboss, decorate or sketch on them, and what you add stays when you change the lamp again."],
        ["Sketch in Beginner mode:", "a Sketch button starts drawing on the ground straight away, and the Draw menu has Freehand drawing, Sketch shapes and Sketch on… (pick a face)."],
      ]),
      sec("New in version 3.0.8.87", [
        ["227 sketch shapes in 15 kinds:", "Sketch > Shapes now has 227 ready-made outlines, picked by kind from a list or found by name: Fun, Holidays (tree, gift, snowman, candy cane, pumpkin face, bat, bunny, shamrock, cake, firework…), Animals (bird, butterfly, turtle, whale, owl, frog, dinosaur…), Nature, Weather (rainbow, rain and storm clouds, thermometer, tornado…), Food (pizza slice, cupcake, burger, ice cream, donut…), Sports (soccer ball, trophy, medal, racket…), Music (guitar, drum, headphones, microphone…), Aerospace (airplane, jet, space shuttle, satellite, flying saucer, ringed planet, hot-air balloon, helicopter…), Automotive (car, truck, bus, race car, wheel, traffic cone, bicycle, tractor…), Computer (screen, laptop, mouse, keyboard, game controller, chip, wireless…), Tools (wrench, hammer, saw, pliers, scissors, magnet, light bulb, nut…), Buildings (castle, skyscraper, barn, tent, lighthouse, bridge, igloo…), Signs (warning, no entry, information, yield, parking, recycle…) and Geometry. All are original drawings made of ordinary lines and curves."]
      ]),
      sec("New in version 3.0.8.86", [
        ["Sketch shapes:", "a new Shapes button in the sketch toolbar (next to Polygon) opens 68 ready-made outlines in the sketch palette, in five kinds (Fun, Nature, Arrows & signs, Geometry, Things) or found by name: hearts, stars, sparkles, lightning bolts, a moon, cloud, raindrop, flame, ghost, crown, rocket, leaves and flowers, a sun, snowflake, pine tree, apple, fish, paw print, cat face, dog bone, arrows, check marks, a map pin, speech bubble, shield, house, gear, puzzle piece, bell, music note, umbrella, padlock, key and many more. Pick one, click its middle in the sketch, then click again (or type a size) for how big; set a turn or mirror it. Shapes are made of ordinary lines and curves, so they extrude, cut and can be edited like anything you draw."]
      ]),
      sec("New in version 3.0.8.85", [
        ["No more leftover slivers, part two:", "two or more cuts in a row (a heart cut from the front, then from the back) are made together, which is quicker, but that way skipped the clean-up, so thin slivers could still be left along curved cut walls. They're cleaned away there too now, and existing designs are cleaned when they open."]
      ]),
      sec("New in version 3.0.8.84", [
        ["Clean sketches on faces:", "starting a sketch on a face of a body with a curved cut in it (a traced heart, a round tunnel) could fill the face with a row of stray lines and dots. Those were edges deep inside the body, between the curve's smoothly joined pieces, wrongly brought up onto the face. Now a sketch gets only the edges that really lie on the face."]
      ]),
      sec("New in version 3.0.8.83", [
        ["Cuts that go right through:", "when an Extrude cut (or a Hole) goes right through a body and leaves it in separate pieces, each piece becomes its own body, like Fusion 360 (the body keeps the biggest piece; the others are named 'Body 1 (piece 2)' and so on). Undo puts them back in one. Modify > Separate pieces does the same for a body that is already in pieces."],
        ["No more leftover slivers:", "a cut that nearly lines up with a face or an earlier cut (a traced curve cut twice, or a cut that stops a hair short of a split line) could leave tiny thin slivers stuck in the body, mostly on curvy shapes. They are now cleaned away."]
      ]),
      sec("New in version 3.0.8.82", [
        ["Fitted Case Maker, part two:", "make a case without modelling anything first: with no items it's an empty case of the size you type, split into compartments (columns and rows). Templates start you off with a whole case: Pencil case, Battery box, Card deck box, Memory card holder, Art supplies, Screwdriver tray, Game pieces box, Dice tray, Bead organiser and Round trinket box. Ready-made items (batteries, pencils, pens, markers, crayons, cards, dice, coins, SD cards, a phone, a screwdriver and more) can go in with a count, beside your own objects."],
        ["Cradle floors:", "'Shape the floor to each item's underside' makes round things lie in a curved trough that follows them (batteries, pens, a screwdriver's handle and shaft), instead of a flat floor; other shapes get a floor in small steps."],
        ["Hinged lid:", "the lid can swing on a pin hinge along the back, with a pin printed beside it (or use a piece of rod). Show the lid beside the case, laid out to print, or closed on it."],
        ["Lid artwork:", "words (any font), a shape (star, heart, circle, hexagon) or a picture traced from a file, engraved into the lid or raised on it, at the size you choose."]
      ]),
      sec("New in version 3.0.8.81", [
        ["Fitted Case Maker:", "a new maker (Makers menu, or search 'fitted case') that makes a case with a snug pocket shaped like each item you put in it: tools, game pieces, pens, a phone. Pick the items (click them to add or take them out), set the fit gap, how deep the pockets go (a share of each item's height, or one depth), finger holes at the ends or sides to lift things out, a solid block or light cups that use less plastic, a square, rounded or round case fitted to the items or a size you type, items where they are or lined up, and a lid that lifts off over a lip or sits flat on magnets. 'Put the items into their pockets' shows them in place. Double-click the case to change it later."],
        ["Revolve keeps its size:", "turning round the X, Y or Z axis now goes round that axis where it crosses the sketch's plane, so a profile drawn away from the origin makes the size it shows (before, it could come out lopsided and the wrong size). The panel says how big the shape will be. The axis can also be the sketch's Across or Up, any angle in the sketch, or a straight edge of a body, and an axis direction can go through the middle, either side of the profile (so the shape is exactly twice as wide as the profile), with a gap for a hole through the middle."],
        ["Steadier camera:", "a finger tap that slides a little no longer turns the view (it picks the face or object you tapped), and starting a sketch on a face keeps your zoom instead of jumping in close."]
      ]),
      sec("New in version 3.0.8.80", [
        ["Folded paper:", "Paper Honeycomb has a new style that makes a shape look cut from paper and folded, like a paper honeycomb tree: upright sheets of paper fan out round the middle, each glued to its neighbours at places that take turns, so they bow apart into pointed openings, with a solid spine where they meet. Choose how many sheets go round, the fold length (how far apart the glue lines are), the paper thickness, how far the sheets open, turn and smoothness, plus the spine and a solid base. The Paper tree look sets it up, and 'Make a tree shape to try it' adds a three-tier tree to start from."]
      ]),
      sec("New in version 3.0.8.79", [
        ["Paper Honeycomb:", "a new tool (Advanced › Decorate, Beginner › Shape it, or search 'paper honeycomb') that makes a shape look like folded tissue-paper honeycomb: thin paper walls round hexagon cells. Ball style fans the cells out from the middle, like a honeycomb party ball; Straight through runs them up, front to back or side to side, like a lantern or a paper fan. Fine-tune the cell size, paper thickness, stretch (longer or wider cells), turn of the pattern, where the middle sits, a solid middle, a spine up the middle and a solid base, or start from a look: Party ball, Lantern, Paper fan, Fine tissue, Chunky. Lines on the shape show the pattern at once as you change things; OK makes the real thing (a few seconds, longer for many cells), and it can be edited later from the timeline."]
      ]),
      sec("New in version 3.0.8.78", [
        ["Chat Builder does more:", "type what you want and it is built for you, entirely offline: nothing you type leaves the computer. In this community build it is off until you turn it on in the Customize menu → Chat Builder (or find Chat Builder in Tool search); the chat button then sits at the bottom right."], // jumpstart-3d: off by default
        ["The chat uses the program's tools:", "ask for hinges ('a print-in-place hinge 50 mm long', 'a living hinge', 'a pin hinge with an M3 screw'), fasteners ('4 M3 x 16 socket screws', 'an M5 nut', 'a 1/4-20 bolt 1 inch long', 'with threads') and gears ('a gear pair 20 and 40 teeth', 'a rack and pinion', 'a planetary set'), and they're made to those sizes by their own tools, as parts you can double-click to change. Then say 'make it longer', 'make them 20 mm long', 'more teeth', 'add threads' or 'a matching nut'."],
        ["Any tool by name:", "'open the storage from shape tool', 'use measure', or ask 'how do I make a lattice?' and the chat says which tool does it, where it is, and opens it for you. Things it can't build from words get pointed to the tool that can."]
      ]),
      sec("New in version 3.0.8.77", [
        ["Shell, clean on curvy shapes:", "shelling a straight-sided shape with a curvy outline (a moon, a cat, a traced or hand-drawn outline pushed up) now makes the wall from the outline moved in exactly, so its edges are as smooth and clean as the shape's own instead of rough and jagged, and it takes seconds instead of a minute. It works with the top or bottom open (or both), closed Hollow, the wall Outside or Both ways, and on shapes pushed out in any direction."],
        ["Smooth sides look smooth:", "the lines drawn where the pieces of a curve meet up a smooth side are gone; only real corners and rims are drawn."]
      ]),
      sec("New in version 3.0.8.76", [
        ["Every side shows:", "in Storage from Shape, the six \"Drawers out of\" choices (Front, Back, Left, Right, Top, Bottom) and the Handle choices now wrap onto two lines instead of running off the edge of the panel, so Top, Bottom and None can always be picked."]
      ]),
      sec("New in version 3.0.8.75", [
        ["Drawers out of the top or the bottom:", "Storage from Shape can now make drawers that come out of the Top or the Bottom as well as the four sides (pick it, or click the top or bottom of the shape: the arrow shows which way). Out of the top, each drawer is a lift-out bin, open at the top, with a handle bar across it. Out of the bottom, each drawer is a cup open at the top whose floor is the shape's own bottom, so it slides down and out with everything still in it."]
      ]),
      sec("New in version 3.0.8.74", [
        ["Twist answers at once:", "typing an angle, moving the slider, picking a Turns button or dragging the shape sideways now shows the twist straight away (from the shape as you see it), and editing a twist does too. The exact solid is made once, when you press OK, and making it is about twice as quick as before."],
        ["Knobs in the middle:", "in Storage from Shape, knobs and finger holes now sit in the middle of each drawer's front, side to side and up and down, on any shape. On a round shape the drawer fronts face forward (they no longer wrap round the sides), so the knob is plainly in the middle."],
        ["Typing then sliding:", "a number field you typed in no longer puts the typed number back when a slider or a button changes it afterwards."]
      ]),
      sec("New in version 3.0.8.73", [
        ["Storage from any shape, exact:", "shapes that don't stand straight up (a ball, an egg, a figure) now become exact solids with clean edges too, instead of the rough grid version. Each drawer is an upright piece that fits inside the shape all the way up its level, so it slides straight out, and its front is the shape's own surface. The drawers go where the shape is wide enough (on a ball, the middle; the narrow top and bottom stay part of the case), and the case is hollowed inside so it isn't a solid lump."],
        ["Twist: twizzlers and ice-cream swirls:", "Twist now goes up to ten turns, and Taper narrows the shape toward the far end as it twists. Two quick starts make a new shape ready twisted: a Twizzler (an 8-point star rope, 4 turns) and a Soft-serve swirl (8-point star, 2 turns, tapered). Twist turns round the shape's true length, standing or lying."]
      ]),
      sec("New in version 3.0.8.72", [
        ["Storage from Shape, made exact:", "shapes that stand straight up (an extruded outline, a box, a cylinder, a traced outline…) now become real solids with clean, true faces: the walls are the outline moved in exactly, the clearances are exact, the drawers line up with their openings, and every piece is one solid. The pieces stay solids (not meshes) and export cleanly. Other shapes still use the grid method."],
        ["Drawers out of any side:", "choose Front, Back, Left or Right, or click a side of the shape in the view: an arrow shows which way they pull out."],
        ["Knobs:", "drawers can have a finger hole, a knob made on, or a knob that comes off (its own piece with a peg that pushes into a hole in the front, the fit clearance bigger). A lid can have a knob too."],
        ["Trophies print in one piece:", "each part of a trophy is checked when it's built: any piece that doesn't touch the rest (or only touches at a point) gets a small round bridge, the topper has a stand that reaches into the riser, and the riser a foot into the base. All 148 toppers, bases and risers were checked. The maths-signs topper had signs missing; they're made of bars and dots now."],
        ["Words wrap round the base:", "the words on a trophy now follow the base's own surface (round, oval, sloped or flat) instead of standing flat in front of it, raised in their own colour or cut in."],
        ["Pictures on trophies:", "the Picture tab loads a picture (a logo, a badge, a drawing), traces it into outlines and raises it on the base (beside the words), the riser or the topper, wrapping round curved ones."],
        ["Bender: grab anywhere, and Twist:", "grab any point of the part that should move and drag to bend it (no need to find the handle); Curve works the same way. The new Twist turns a shape round its length like wringing a towel (up to three turns), by typing an angle or by grabbing the shape and dragging sideways."]
      ]),
      sec("New in version 3.0.8.71", [
        ["Text that always extrudes:", "letters are now built from the font's outlines in a sturdier way. Fonts whose letters are made of overlapping pieces (Montserrat, Nunito, Oswald, Baloo…) and script fonts whose letters join up (Pacifico, Lobster…) used to lose letters, come out too thick where pieces overlapped, or fail. All 143 fonts were checked letter by letter and as whole words against the font's own shapes."],
        ["Fonts in sketches look right:", "a sketch showed (and measured) every font except the three classic ones as the rounded sans, so the outline you saw didn't match the solid. Sketch text now shows in its own font."],
        ["The engine doesn't wear out:", "rebuilding detailed shapes (text above all) slowly filled the geometry engine's memory until it broke, and then fonts or features seemed not to work. That leak is fixed, and if the engine ever breaks, it now restarts by itself and builds the bodies again."],
        ["98 more fonts:", "143 in all, each loaded the first time you use it, in the same style groups (bold sans, rounded, script and handwriting, serif and slab, fun and cartoon, tech and games, stencil, old style). All are open-licence fonts, with credits in About → Open-source credits."],
        ["Load your own font:", "at the bottom of any font list: \"+ Load your own font (.ttf, .otf, .woff)…\". It is saved in the design, so the design keeps working on another computer and for anyone you share it with. It shows under Your fonts."]
      ]),
      sec("New in version 3.0.8.70", [
        ["Sketch with your fingers:", "on a touch screen, every drawing tool takes a finger drag. Press where the shape starts (a corner, a center, a line's start), drag to size it and lift to finish. Taps still draw click by click, and the mouse works as before."],
        ["Pinch to size:", "the shape you just drew is picked. Put two fingers on it and spread them to make it bigger or pinch to make it smaller (a circle stays on its center). Dimensions on it grow along. Tap other shapes with Select to pick them, then pinch them too."],
        ["The view stays put while you sketch:", "in a sketch a finger never turns the view. One finger on empty space (with Select) slides it, and two fingers away from the picked shapes pan and zoom."]
      ]),
      sec("New in version 3.0.8.69", [
        ["Shell and Hollow fixed:", "hollowing a body with rounded edges and joined parts could leave it bent out of shape, with only a sliver taken out. The engine's result is now checked (a wall really holds about the surface area times its thickness) and another method takes over when it's wrong."],
        ["Grid button:", "next to the units at the bottom: hide or show the grid in one click. Snapping still works with it hidden."],
        ["Pen & Touch mode:", "the Pen button at the bottom, for touch-screen computers and styluses, like Shapr3D: the pen draws, picks and drags like a mouse, one finger orbits, two fingers pan and zoom, a finger tap picks, a hand resting on the screen is ignored. Two-finger tap undoes, three-finger tap redoes, a long press opens the menu. Using a pen with it off offers to turn it on."],
        ["Placing with a finger:", "Hole, Keyhole slot and Rib: tap a face to place, or press and slide to aim. The spot sits just above your finger so you can see it, and lifting puts it there. Tap a hole again to take it away (with the mouse too). A drag that starts on empty space still turns the view."]
      ]),
      sec("New in version 3.0.8.68", [
        ["Sketches tidy themselves away:", "after you edit a sketch that a body already uses (a hole, an extrusion), Finish sketch updates the body and hides the sketch again instead of leaving it drawn on top. A new sketch you finish and then don't use (you fillet, move or make something else next) is hidden once that next step is done. The eye in the Browser always shows a sketch again."],
        ["Edge card:", "the card that pops up when you click an edge in Advanced now has the body's name (type a new one and press Enter), its size, and small Edit, Lock and Delete buttons. Edit and Delete are greyed out while the body is locked."]
      ]),
      sec("New in version 3.0.8.67", [
        ["Emboss Text on any curved face:", "on a cone, an oval or stretched cylinder (a cylinder made wider than deep in Beginner) or another curved surface, every letter now sits on the surface where it lands and faces straight out from it, so the words wrap round instead of floating off the sides; raised letters' tops follow the surface too. Round cylinders and spheres wrap as before."],
      ]),
      sec("New in version 3.0.8.66", [
        ["Trophy Maker:", "Makers → Trophy Maker (both modes): 102 toppers (basketball, soccer, football, tennis, golf, maths, A+, books, atom, rocket, DNA, music notes, guitar, stars, cups, crowns, medals, animals and more), 33 bases and 13 risers to mix, with gold, silver, bronze or any colour. Type up to three lines of words for the front (raised in their own colour, or cut in). Add a light: a tea light under the base, an LED strip under a glowing ring, or a coin cell and LED with a switch slot and battery cover. Make the topper spin, swap or bobble on a spring. It goes into your design as parts you can edit, in a Trophy group."],
        ["Edges:", "a click on an edge picks that edge and shows its length, anywhere along it. Before, the middle of a long edge counted as hidden behind its own face, so the face was picked instead and its whole outline lit up."],
        ["Extrude:", "while you drag, the end snaps level with the flat faces of other bodies (the tag says which; Shift: fine 0.1 mm steps, Alt: no snapping). With a profile picked, click a flat face at another height and the extrude goes up to it (To object). A textured body shows without its texture while you drag, so the drag stays quick, and text profiles show at once too."],
        ["Sketches on a face:", "the grid starts at the face's corner, so grid points line up with its edges, and the face's corners, edge middles, quarters and thirds snap."],
        ["Textures:", "one surface split into several faces by modelling (a cylinder extruded on top of a cylinder, the halves of a round face) is textured as one: click any part and the whole surface gets it, with no seams. A picture shown once can be sized to the face: Picture fit → Fit face or Fill face (all the way round a cylinder). Pictures on part of a cylinder land in the middle of the face."],
        ["Align (Advanced):", "a new Dots method works like Beginner's align: click the black dots around the shapes to line them up. Advanced remembers the method you used last."],
        ["Pictures:", "Insert image has buttons to centre the picture on the face, line up its sides, or fit or fill the face, and while dragging it snaps to the middle and the sides of the face (Alt: no snapping)."],
        ["Beginner:", "drag a shape off the Objects strip onto the workplane in any direction (sideways only slides the strip when there's more of it to see); Emboss Text is on the toolbar and Trophy Maker is in the Makers menu."],
      ]),
      sec("New in version 3.0.8.65", [
        ["Dowel Connector Forge, fully offline:", "the Forge's optional AI helper (copy a prompt, open an AI assistant online) is gone. Describe it in words builds frames right in the app, with no internet."],
      ]),
      sec("New in version 3.0.8.64", [
        ["Dowel Connector Forge:", "Makers → Dowel Connector Forge opens in its own window: 3D-printed connectors for dowels, rods and pipes (inch and metric, round, square or hex), from couplers, elbows and tees to dome hubs and any angles you type, with fit, wall, socket depth, chamfers, crush ribs and pin holes. Build whole frames from a shape library (cubes, prisms, pyramids, geodesic domes, storage cubbies, dollhouses, trees, gazebos, trusses, Platonic solids), a traced sketch or a few words, and get the dowel cut list and fabric panel templates."],
        ["Send to JumpStart:", "the Forge's Send to JumpStart button brings the whole design (or just the connector) into your design as real shapes you can edit: every connector is a group of solids and holes (hub ball, arms, sockets, chamfers, ribs and pin holes) you can ungroup and change, and every dowel is a rod cut to its length. In Advanced they arrive in a group folder with Connectors and Dowels folders inside it."],
      ]),
      sec("New in version 3.0.8.63", [
        ["Quicker Extrude:", "Dragging the arrow (or a face) shows the new shape at once, see-through (blue to add, red to cut), like Fusion 360. The real result, joined or cut with every feature after it, is worked out as soon as you pause or let go, so the drag never lags behind on big bodies."],
        ["Join that joins:", "An extrude set to Join (or Automatic) now fuses every body it runs into or stands right against into one body, not just the first one it finds. Bridging two bodies joins all three; a Combine step in the timeline brings the other body back if you delete it."],
        ["Mirror, then Combine:", "Combining a body with its own mirrors (or a mirror whose original is combined away, grouped or deleted) works: each mirror becomes a fixed copy of the body as it is now, so nothing goes missing. A mirror of a mirror follows its original too."],
        ["Groups in Advanced:", "Pick bodies and press Ctrl+G (or Transform > Group, the right-click menu, or Group in the Browser panel): they go in a group folder in the Browser and are picked together in the view, so they move together. Click a body of a picked group again to pick just that body. Groups can hold groups. Ctrl+Shift+G (or the group's Ungroup button in the Browser) takes it apart one level; Duplicate and Paste copy a whole group as a new group."],
        ["Folders in folders:", "Drag a folder onto another folder to put it inside; removing a folder moves what's in it up a level."],
      ]),
      sec("New in version 3.0.8.62", [
        ["Up to 100 pictures:", "Scan Studio builds a model from up to 100 photos or camera pictures (choose more photos later to add to them). More pictures from more angles give a closer shape. The pictures are read one at a time, so even 100 don't use much memory."],
        ["Scan projects:", "💾 Save project keeps every picture and every scan (with colors), the level and the settings in one .jsscan file; 📂 Open project carries on where you left off, on this computer or another."],
      ]),
      sec("New in version 3.0.8.61", [
        ["Scan Studio fix:", "on screens set to 125%, 150% or more (common on Windows laptops) the 3D view grew over the tools panel on the right. It now always stays in its own space, so every tool is there to click."],
      ]),
      sec("New in version 3.0.8.6", [
        ["Scan Studio:", "More › Scan Studio (Beginner and Advanced) turns real objects into 3D models you can print or change in JumpStart, all on this computer (nothing is uploaded). Basic, Normal and High levels show more tools as skills grow, and ⚡ Quick print does it all in one go: solid, flat bottom, into your design, and the 3D Print Sim."], // jumpstart-3d: Scan Studio is under More, in both modes
        ["Scan with a camera:", "print the scan mat (🖨 Markers), put the object on it, and scan with this computer's camera (it takes the pictures by itself as you turn the mat, and a ring shows which sides are done) or choose photos from a phone. The mat's QR codes say where they are and how big they're printed, so the model comes out the real size, in color."],
        ["Scans from other devices:", "open scans saved by Kinect apps, Intel RealSense, iPhone and iPad LiDAR apps and 3D scanners (Revopoint, Creality, EinScan and others): PLY, OBJ, STL, 3MF, GLB, XYZ, PTS, ASC, CSV, TXT and PCD, with their colors. Scans can be lined up automatically (or by three matching points) and merged into one."],
        ["Fix and finish:", "brushes (inflate, deflate, smooth, flatten, pinch, pull, erase, paint) with undo; fill holes, smooth, remove crumbs, make solid (closing gaps), hollow with a drain hole, flat bottom, cut away the table, simplify; real size or a size you pick; save STL, or OBJ and PLY with colors."],
        ["Markers to print:", "the scan mat (white, or green for white objects), scale tags (QR codes that say their own size, 15 to 60 mm: in the camera they show their size and how far apart they are) and marker dots for 3D scanners that track stickers."],
      ]),
      sec("New in version 3.0.8.5", [
        ["Bender:", "bend shapes like sheet metal. In Beginner it is on the toolbar; in Advanced it is under Modify › Advanced Modify. Fold: click the shape where the bend line goes, then drag the orange ball to bend it by hand, or type an exact angle (or pick 15° to 180°), up, down, left or right, with an inner radius like a real bending brake. Curve: bend the whole length into an arc, or 360° into a ring (a bracelet), or sideways like text round an arc. A bend is a step on the shape: resize the shape and it bends again; edit or delete it from the timeline."],
        ["Autoform:", "in the Bender, vacuum form a plastic sheet over shapes: choose the sheet's thickness, a gap so it fits back over the mold, and a flat flange round the edge. Like the real thing, it can't go under overhangs."],
        ["Ruler:", "Beginner's toolbar has a Tinkercad-style ruler. Lay it on the workplane and the selected shape shows how far it is from the ruler (to its edges or its middle) and its width, depth and height; type new numbers to move or resize it. Measure is still there for points, edges and angles."],
        ["Shape library:", "the Objects strip has categories now: Basic shapes, More shapes (30 more, from triangles and hexagons to rings, eggs, gears and starbursts) and over 100 ready-made objects to build with: characters, wheels and gears, cars and trucks, boats, planes, rockets and space, trees and nature, animals and pets, buildings, food, and things and toys. Each one drops in as a colorful group: move it, resize it, or Ungroup it to change its parts. Holes have More holes too. Tool search finds them all (try “rocket” or “dog”)."],
        ["Multicolor groups:", "a group can keep every part's own color: tick Multicolor for the group in Beginner (picking one color turns it off again)."],
      ]),
      sec("New in version 3.0.8.4", [
        ["Send to Class Quest:", "Open/Export → 📡 Send to Class Quest (or 📡 Send design in the Academy) shows your design as codes on the screen. Pick STL or 3MF (for printing) or the project file, press Start (the code fills the screen) and hold the screen up to your teacher's webcam, steady and close (Code size: Easy if it isn't read): Class Quest 1.2 (📡 Receive files) reads them and saves the very same file, ready to open in a slicer on another computer. Your name and grade from your Academy profile go with it. No internet, no USB stick, no email."],
        ["How it works:", "the file is compressed, split into pieces and shown as a stream of QR codes. Codes can be read in any order and missed ones don't matter: the teacher's computer finishes as soon as it has enough of them, then checks the file is an exact copy. Add a password to keep the file and your name private (your teacher needs it too)."],
      ]),
      sec("New in version 3.0.8.3", [
        ["JumpStart Academy:", "open Tutorials → 🎓 Academy to make a student profile: your name, your grade (4 to 10) and an avatar. The Academy follows the JumpStart curriculum for your grade (Grades 4–5 Design Explorers, 6–8 Design Engineers, 9–10 Product Design and Engineering), lesson by lesson, with XP, levels and badges like Class Quest's. Profiles stay on this computer; download one to keep it safe or open it on another computer."],
        ["Check my work:", "in an Academy tutorial, 🎓 Check my work (or Finish) checks your design against every step of the tutorial. Ticking \"I did this\" doesn't count: the app has to see each step done. Anything that isn't right is listed with what's wrong and how to do it, and Go fix it takes you back to that step. Your design must carry your name too."],
        ["QR codes for your teacher:", "master a tutorial to earn XP and a QR code with your name, grade and the tutorial. Your teacher scans it with Class Quest 1.1 (📷 Scan QR, using the webcam) and your XP goes straight onto the class leaderboard. The code can also be downloaded, or typed in if there's no camera."],
      ]),
      sec("New in version 3.0.8.23", [
        ["8 Marble Run tool guides:", "eight more tutorials on the Marble Run tab that between them show every tool: getting around (turn, zoom, pick, green arrows, remove, undo), every track piece and its settings, moving and turning the run and pole height, marble size, lanes and colours, the Test view, the moving pieces (gate, switch, merge, spinners), drops, towers and tricks, and printing, exporting and sending parts to your design."],
      ]),
      sec("New in version 3.0.8.22", [
        ["Marble Run pole height:", "a Pole height control in the Build panel makes every pole taller or shorter (the whole run goes up or down), and Move this run's ▲ ▼ buttons now really raise and lower the run."],
      ]),
      sec("New in version 3.0.8.21", [
        ["Marble Run tutorials:", "12 new tutorials on a new Marble Run tab in Tutorials, from Easy to Expert: your first run, slopes and hills, lanes and colours, gates and spinners, the spiral tower, funnels and drop towers, jumps, switches and shortcut holes, loops and peg boards, stadium day (signs, grandstands, podium), printing on your printer, and a grand marble coaster. Each step points at the tool to use and ticks itself off when it's done."],
        ["Signs, grandstands and podiums anywhere:", "a Signs and crowd section is always in the Build panel: add a sign, grandstand or podium beside the picked piece, or on the floor in front of the run. Drag any of them in the 3D view to put it wherever you like, or nudge and turn it with the arrow buttons. Signs have four sizes (S, M, L, XL), grandstands can have words raised along the back, and podiums come in three sizes."],
      ]),
      sec("New in version 3.0.8.2", [
        ["Grandstands and a winners' podium:", "pick a piece in the Marble Run Maker and add a grandstand beside it: 1 to 4 rows of seats, each a cup a spare marble sits in, so your audience is extra marbles (empty, half full or full). They bounce and cheer when the race goes past and at the end. A podium (2nd, 1st, 3rd, numbered) shows the first three marbles on top after each race. Both print with no supports."],
        ["Marble Run parts in your design:", "Send to design (in the Marble Run Maker's top bar, the Print view, or Send this piece on a picked piece) brings the whole run, just one piece, or one of each part into Beginner or Advanced, standing as built or laid out flat for printing. They come in as shapes you can move, resize, colour, group, cut and fillet (in Advanced, in a folder in the Browser), and the run itself stays in the Marble Run Maker to change later."],
      ]),
      sec("New in version 3.0.8.1", [
        ["More Marble Run pieces:", "a Drop tower made of round sections that stack and push together (1 to 8: add sections to drop the track lower wherever you want), a Loop-the-loop in two sizes with its own steep run-in (too slow and the marble falls off), a Peg board where marbles bounce off pegs like a pinball game and come out in any lane, and a Shortcut hole where slow marbles drop through to a track underneath while fast ones jump over it. The Spiral funnel now comes in four sizes and the Spiral tower in three."],
        ["Signs:", "put a sign on a post beside any piece: type up to three lines of words (three letter styles), or trace a picture (its dark shapes are raised on the sign), pick the size, post height and side. Signs print flat with the words raised 1 mm and stand in a little stand with a slot."],
        ["Still no supports:", "the new parts print flat side down too: tower sections stand up with a 45° socket, the loop is printed in two halves lying flat with 45° sides inside, and pegs and holes go straight up and down."],
      ]),
      sec("New in version 3.0.8", [
        ["Marble Run Maker:", "a studio in More (Beginner and Advanced). Snap together a marble run from 20 kinds of piece: straights, curves, U-turns, S-bends, wiggles, hills, drop steps, jumps, a spiral tower, a funnel, gates, a switch, a merge, a paddle wheel, a pinwheel, and the start and finish. Pick 1 to 6 lanes carved for your marble size (½ inch to 1 inch), set each piece's length, slope and more, and the run stands on roller-coaster poles made for every joint."],
        ["Test it:", "race up to six marbles in the colours you pick down the run, in slow motion if you like. Gates open and close, the switch sends marbles each way in turn, wheels spin as marbles pass, fast marbles clear the jump and slow ones fall short, and the finish shows who won (and which marbles fell off or got stuck)."],
        ["Print it:", "every part is made to print flat side down with no supports. Pick your printer and the longest piece it can take (say 160 mm): longer pieces are cut into parts that meet on a pole, and poles taller than the printer are cut into sections that slot together. Export one 3MF with every part laid out on beds, a zip of STL files with how many of each to print, or add the run to the design, standing or laid out for printing. The run is saved in your design, with undo."],
      ]),
      sec("New in version 3.0.7", [
        ["Extrude at an angle:", "Extrude has an Angle section. Taper angle leans the sides as the shape is pushed out: positive narrows it (like a mold's draft), negative widens it. Tilt leans the whole extrusion over, toward X, Y or any angle you type, keeping its height. Both work with Symmetric, Two sides and Cut, and with any drawn shape, holes included."],
        ["Smart fillet and chamfer:", "with Smart on (it is, unless you turn it off), no edge makes the whole fillet or chamfer fail: each picked edge gets the biggest size that fits, up to the one asked for, or stays sharp, and a note says which edges were made smaller. Smart pick adds Similar edges (like the one picked), every Outside corner or every Inside corner of the shape."],
        ["Pipe shapes:", "Pipe has 12 section shapes to pick from: round, square, rectangle, rounded square, oval, half round, triangle, pentagon, hexagon, octagon, star (any number of points) and cross, each with its own sizes and a Turn angle, solid or hollow with an even wall, and as an open channel too."],
      ]),
      sec("New in version 3.0.6.13", [
        ["Feature labels are the same every time:", "faces, edges and holes are numbered by where they are on the body (top to bottom, front to back, left to right, then biggest first), not by the order the geometry engine lists them. Everyone who builds the same design, such as a tutorial project, sees the same names (A-F1 is the same face for the whole class), on any computer, at any performance setting, and wherever the body has been moved or turned. Which tags show still depends on the zoom and the Fewer ↔ More slider, but a feature's name doesn't change."],
      ]),
      sec("New in version 3.0.6.12", [
        ["Feature labels, lighter and smarter:", "they start with the biggest features only and name more as you zoom in toward smaller ones, so only a handful of tags are worked out at a time. A Fewer ↔ More slider on the labels bar sets how many; it starts at Fewer, as if on a slower computer, and the performance setting (Normal, High, Ultra) sets how far it can go."],
      ]),
      sec("New in version 3.0.6.1", [
        ["Feature labels:", "small floating tags name every body, face, edge and hole in the view (A · Box 1, A-F3 for a face, A-E2 for an edge, A-H1 ⌀5 for a hole with its size), so a teacher can point out exactly where to edit and a student can say exactly what they mean. Hover a tag to light up its feature; click it to flash it. Tags behind other faces stay hidden, and a bar picks which kinds show. Theme menu (◐) → Feature labels, under High contrast; Beginner and Advanced."],
        ["X-Ray:", "in Advanced → Inspect, next to Section Analysis. Walls in front of the point the view turns around fade as the view moves, so you can see inside a design and work there: zoom toward a spot inside and the walls in the way go see-through, and clicks pass through them, so faces, edges and holes behind can be picked, sketched on and changed with any tool. Depth sets how far in front things fade. Only the view changes."],
      ]),
      sec("New in version 3.0.6", [
        "Game Studio has the Theme and Performance menu (◐ in its top bar), like the other modes: Match my device, Light, Dark or High contrast, and Auto, Normal, High or Ultra drawing. A choice made there applies across the whole app.",
      ]),
      sec("New in version 3.0.5", [
        "A broken step no longer breaks the whole body: when an earlier change means a later step can't be made (a fillet whose edge has moved, a hole whose face is gone), that step is skipped, everything after it still builds, and it is marked with a red ! in the timeline. Double-click it to fix it or delete it. While you edit, the panel warns you if your change would break a later step.",
        "Finish sketch shows what to do next: a small bar with Extrude, Cut in, Revolve and Edit sketch, with your shapes already picked. Extrude from the ribbon also starts with the shapes of the sketch you just finished.",
        "Several shapes in one sketch are picked the way they are drawn: a circle inside a rectangle is a hole in the plate, a separate square comes along too. Click any profile to pick just that one instead.",
        "Small gaps closed for you: when a line nearly meets another (a near miss while drawing, up to about 1% of the sketch's size), Finish sketch joins them so the shape is closed and ready to extrude.",
      ]),
      sec("New in version 3.0.4", [
        "Picking profiles like Fusion 360: in Extrude (and Revolve, Sweep) a click inside a shape you drew picks the whole shape, even where the face's projected outline or a construction line splits it into pieces; the hover shows exactly what a click will take. Sketch profiles behind a face no longer take a click meant for the face.",
        "A slow body that is still being built (shown see-through meanwhile) can now be clicked: its faces work for Sketch, Shell, Extrude and the other tools instead of the click falling through to a body behind it.",
        "Orthographic view: clicks always reach the face you see, even zoomed right in (before, a click could land on a face behind it).",
        "STL and 3MF files are watertight for slicers: flat zero-thickness leftovers of cuts (the stray see-through sheets some bodies showed) are removed, pieces of a body that only touch are fused, and the seams where two faces meshed a shared curved edge differently are closed. No more open edges, non-manifold edges or reversed faces from these.",
        "Shell on busy bodies (patterns, text, many holes, swept sides): the hollow is made in seconds with the distance-field method, keeping the outside exact, instead of minutes of trying (and often stopping with \"took too long\"). Shell also gets more time before it is stopped.",
      ]),
      sec("New in version 3.0.3", [
        "Hide or show everything at once: the eye in the Bodies and Sketches headers of the browser hides every body (or sketch), and shows them all again.",
        "Picking faces from underneath (and anywhere) is more reliable: a slow body that is still being built (shown see-through) no longer lets a click fall through to a body behind it; you are told to wait instead. Where two bodies have a face in the same place (flush bottoms), the selected body wins, otherwise the larger face, so the same click always picks the same face.",
        "Symmetric extrude: a negative total distance, or the arrow dragged into the body, now cuts (Automatic chooses Cut), and the dialog shows how far it goes each way.",
        "Insert SVG / DXF on a face: drag the drawing on the face to move it, type where it goes, nudge it with the arrow buttons, turn it, or re-center it.",
        "Wrap SVG / DXF on a curved face (Insert → Wrap, or select a curved face and insert an SVG or DXF): the drawing is laid round the surface like a label round a can, raised or cut in, sized, shifted, turned and mirrored. Round a cylinder it bends exactly with the surface; on spheres, fillets and other curved faces it follows the curve in small pieces. It is a feature in the timeline: double-click to edit.",
      ]),
      sec("New in version 3.0.2", [
        "Insert SVG, Image or DXF onto a face: select a flat face of a body first, then Insert. The picture or drawing is placed in a new sketch on that face, sized to fit and centred. With nothing selected you are asked to pick a face (or use the workplane).",
        "Game Maker particle effects: fire, smoke, snow, rain, bubbles, fireflies, fountains, sparkles and portals, plus bursts for coins, hits, jumps, landings, defeats, explosions and wins. Add the new Particle emitter behaviour to anything, turn on Weather in the Game tab, or switch effects off for slower devices.",
        "Game Maker logic: new rule triggers (every N seconds, counter reaches, key pressed, enemy defeated, player hurt, player jumps, random chance), new actions (play effect, effect on tag, counter add/set, teleport, toggle, screen shake, slow motion, gravity) and an \"Only if\" condition on any rule.",
        "New Effects and Logic asset groups: campfire, torch, smoke vent, snow and rain clouds, bubbles, fireflies, sparkle fountain, fountain spray, portal swirl, teleporter pads, invisible trigger zones, lever, saw blade and treasure pile.",
      ]),
      sec("New in version 3.0.1", [
        ["Smart Remove (Advanced → Modify):", "click any face of a hole, pocket, bump, pin, tab, notch, rounded or bevelled edge and it is removed, with the body healed: no booleans to set up. It works out the whole feature on its own (a hole with its countersink, a boss with its rounded base) and says what it found. Options: remove the whole feature or just the picked faces, feature size (small, medium, large) and method (Automatic, Exact: rebuild the faces around it, or Fill / cut: extend the flat faces next to it). It is a feature in the timeline, so it can be edited or undone."],
        ["Browser panel:", "Bodies, Sketches, Construction and Joints fold away with a click on their heading (remembered on this device)."],
        ["Isolate:", "a new button next to each body's eye shows only that body (or all the selected bodies). Click it again, or Show all, to see everything. It only changes the view: nothing in the design is hidden or changed."],
      ]),
      sec("New in version 3.0", [
        ["Game Studio:", "a game engine built into JumpStart 3D (the 🎮 Game button). Drag and drop characters, blocks, items and goals into a 2D or 3D world, give them behaviours (player, enemy, collectible, moving, locked door, switch, ball, score zone…) and press ▶ Play. Simple \"when … do …\" rules add story and challenge."],
        ["24 complete templates:", "RPG, action, adventure, platformer, sports, racing and puzzle games in 2D and 3D, each in the style of a popular kind of game (a block world, a dungeon crawler, a 3D star-hopping platformer, an arena brawler, basketball, street racing, a haunted manor, a maze chase, road crossing, cave exploring, tower climbing, top-down RPG and racing, and more). Filter them by genre or 2D / 3D. All are original."],
        ["51 tutorials with XP and trophies:", "Beginner, Intermediate, Advanced and Remix tracks teach game design step by step (planning, cameras, mood, difficulty, checkpoints, bosses, waves, power-ups, storytelling, polish). Steps tick themselves off; finished tutorials give XP and unlock trophies, saved on this device only."],
        ["116 free assets:", "characters, items, blocks, nature, buildings, sports gear and vehicles, all drawn by code so games stay small and work offline. Import your own too: pictures, model files, and designs from Beginner, Advanced, Chisel and Architect (walk through your Architect house!)."],
        ["Smooth character animation:", "characters are rigged automatically, so legs, arms, heads and wings move in step with their speed, blend between walk and run, tuck in the air and squash on landing; 2D sprites step, bob and lean."],
        ["Play anywhere:", "keyboard, game controllers (detected when plugged in) and on-screen touch controls on iPad and phones, with nothing to set up."],
        ["Save and export:", "save and open game projects; export a single HTML file that plays in any web browser, even offline, or a desktop package ready for Steam (with a step-by-step README)."],
        ["Motion capture:", "in Chisel → Animate → Puppet Animator, record 5 seconds of yourself with a web camera. A rig follows your body and the moves become an animation for your own character, which can go straight into Game Studio."],
      ]),
      sec("New in version 2.9.9.9.21", [
        ["Undo, one step at a time:", "pressing Undo while a tool's window was open closed the tool (throwing away its preview) and also undid the step before it, so it went back two. Now the first Undo just closes the tool and says so; the next Undo takes back the last step."],
        ["Metal textures:", "the Texture tool has a new Metal group with 21 finishes: perforated metal (round holes, square holes and slots), expanded metal mesh, bar grating, riveted panels, engine-turned (jeweled), sandblasted, galvanized spangle, chain mail, weld beads, louvered vents, heat-sink fins, file teeth, cast iron, straight knurl and spun rings, plus hammered, brushed and corrugated metal and diamond tread plate moved in from other groups."],
        ["More textures:", "triangles, zigzag, concentric circles and stepped squares (Geometric), and bee honeycomb (Nature)."],
        ["More face patterns:", "Pattern on face has 11 new patterns: squares, checkerboard, bricks, basket weave, octagons, stars, crosses, chevrons, waves, pills (rounded slots) and dots in rows. All can be raised or cut, and all but waves work on curved faces too. They also work as Architect finishes; hexagon, circle and triangle finishes there now repeat without a seam."],
      ]),
      sec("New in version 2.9.9.9.20", [
        ["Click an edge to measure it:", "in Advanced, with no tool open, an edge lights up as the pointer comes near it; click it and a small card shows its size. A straight edge: its length, how far it runs in X, Y and Z, and its angle to the ground. A circle: diameter, radius and circumference. An arc: radius, arc length, angle and the distance end to end. Other curves: their length. Click another edge to measure that one; click empty space or press Esc to close the card."],
      ]),
      sec("New in version 2.9.9.9.19", [
        ["Sketch sizes, easy to reach:", "when you go back to edit a sketch, every line, circle and arc that has no dimension shows its size in a small dashed tag (one for each pair of equal sides of a rectangle; none on construction lines). Click a tag to type a size: it becomes a dimension. One click on a dimension now opens its size box (it was a double-click); Shift-click a dimension to select it, then Delete to remove it."],
        ["Tool previews:", "the browser's own hover text no longer pops up over the preview; it is set aside while the pointer rests on a tool (the preview shows the same words) and comes back when you move away."],
        ["Extrude → Cut, more reliable:", "when the geometry engine can't make a cut at the first try (faces that line up exactly, a cut that only grazes a body), it now tries again with small tolerances, a tiny nudge and a repaired copy of the shapes. If it still can't, the message says what to change instead of “[object WebAssembly.Exception]”."],
      ]),
      sec("New in version 2.9.9.9.18", [
        ["Previews for tool options:", "inside a tool's window, rest the pointer on an option for 3 seconds to see what that variation does: Fillet or Chamfer; Constant, Chord, Variable and Freeform radius; Round all edges; Tangent chain; Add set; the chamfer types; Pattern's Rectangular, Circular and Path (Follow path or Same direction); Offset's Faces, Whole objects, Change the body and New body; Extrude's One side, Symmetric and Two sides; Join, Cut and Intersect; Hole's Simple, Counterbore, Countersink, Tapped and Through all; and Shell's Openings, Hollow, Inside, Outside and Both. The preview opens beside the tool's window, never over it."],
      ]),
      sec("New in version 2.9.9.9.17", [
        ["MechLab, 50 tutorials:", "MechLab now has 50 tutorials (13 Easy, 13 Proficient, 12 Advanced, 12 Expert): the 27 principles, 16 practice tutorials that give the simulators new goals (balance the moments, design a wheelchair ramp, a bench vise, a clock train, a steering rack, a wiper linkage…), and 7 Build challenges, ending with a capstone that links a gear train to a rack. Lessons can have several questions, and all must be answered to master one."],
        ["XP and trophies:", "every checked step earns 10 XP, every question 15, and mastering a lesson a bonus (Easy 50, Proficient 75, Advanced 100, Expert 150; Build challenges 1.5×). Ranks run from Apprentice to Master Engineer, and 18 trophies mark milestones: lessons mastered, each level complete, the six simple machines, Gear Guru, Motion Converter, Bench Builder and XP totals. The trophy case is on the Tutorials page."],
        ["The six simple machines and moments:", "the lever, wheel and axle and pulley lessons use the Fulcrum, Effort (F_E) and Resistance (F_R) and show the moments (τ = d × F), with balance when the clockwise and counterclockwise moments are equal. Every simple machine shows its IMA, AMA and efficiency, with a friction setting. The Principles page groups them into the lever family and the inclined plane family."],
        ["More MechLab:", "the wheel and axle lets the effort go on the wheel (force) or the axle (speed); the screw uses threads per inch, pitch = 1 ÷ TPI and C = π d; a new IMA, AMA and efficiency lab; gear ratio shows GR = n_out ÷ n_in = d_out ÷ d_in = ω_in ÷ ω_out = τ_out ÷ τ_in; idler and compound trains explain shared shafts; belts slip under overload (on the bench too); chains turn the same way as meshed gears do not; new Bevel gears and Motion conversion lessons (rotary, linear, reciprocating, oscillating); and a Formulas tab with the whole formula sheet."],
        ["MechLab button:", "MechLab is now only in Advanced → Simulate (and the Tutorials window's MechLab tab)."],
        ["Tool previews:", "now appear after 3 seconds, always beside the tool and to the side of any open menu, so drop-downs never hide them. In Chisel, every brush and cut has a new preview showing a real block of clay being changed: built up, dug, smoothed, flattened, pulled, pinched, raked, masked, painted, holed, cut, sliced, hollowed and more."],
        ["Chisel level menu:", "Easy, Pro, Lathe, Chip carve and Stained glass no longer hang over Chisel's tools. The Chisel button shows its level (EASY ▾); click it for a small menu."],
        ["Notebook:", "the Notebook button is now at the bottom left (in the status bar) in Beginner and Advanced. Quick pictures: the 🖼 and 📋 buttons in the note box insert or paste a picture, and anything you've typed becomes its caption. Pictures can be pasted anywhere in the notebook."],
      ]),
      sec("New in version 2.9.9.9.16", [
        ["MechLab:", "a new studio for learning how machines work, made for grades 7 to 10 (Advanced → MechLab, Simulate → MechLab, Beginner → Makers, and Tutorials → MechLab). 25 basic principles, each with its own live simulator: the three classes of lever, the inclined plane, wedge, wheel and axle, fixed and movable pulleys, the screw, block and tackle, gear ratio, idler gears, compound gear trains, belts and pulleys, chain and sprocket, rack and pinion, torque and speed, work and efficiency, cams, crank and slider, worm gears, four-bar linkages, planetary gears, ratchet and pawl, and compound machines. Move the sliders and watch forces, speeds, ratios and directions change, with the idea in plain words, its formula and where you meet it."],
        ["MechLab tutorials:", "the principles as a course in four levels, Easy, Proficient, Advanced and Expert. Each lesson has steps the simulator checks as you do them, then a question; get both and the lesson is mastered (a star, kept between visits). Build challenges ask you to make a working machine on the Build bench."],
        ["MechLab Build bench:", "put a machine together: motors and hand cranks, gears (on two layers, so a big and a small gear can share an axle), pulleys and belts (open or crossed), sprockets and chains, racks and winches with a load. Parts snap onto axles and into mesh; run it to see every axle's speed and direction, rack speeds, and whether the motor is strong enough. Gears that overlap jam, and the bench says why."],
        ["Bring into JumpStart:", "a machine from the bench (or a principle's set-up) becomes real parts in your design, in a folder: gears from the gear library with their teeth meshing, pulleys, drums, axles and a base plate with a hole at every axle, with joints linked by the right ratios so Simulate → Motion study runs it. Then design around it."],
        ["Project Notebook:", "a small notepad for any project (the Notebook button at the top). Type notes, use the prompts (What I did, What I learned, A problem I solved, What I'd change, Next steps), snap a picture of the view, paste or drop in pictures and attach files. Pop it out into a presentation: slides are made from your notes and pictures, with layouts and themes to pick, a present mode, and downloads as a PDF, a slideshow page or pictures. It is kept with each design, so you can jump back into JumpStart and carry on."],
        ["Tool previews:", "in Beginner, Advanced and Chisel, rest the pointer on a tool for 4 seconds (3 from version 2.9.9.9.17) and a short animation shows what it does, with its description. Moving on closes it straight away, so it never gets in the way. Turn it off in ◐ → Help → Tool previews (on to start)."],
        ["Makers tab:", "Advanced now has a Makers tab between Inspect and Workshop, with one menu for Bin/Box Maker, Storage from Shape, Fasteners, Hinges, Gears, Puzzlefier, Layerscape, FlexiGen, Voxel Studio, Jump Brick Builder, Flower Studio, CosForge, Helmet Maker, Neon Sign Builder and Stained Glass. Simulate uses the same menu in place of its row of maker groups, which tidies the ribbon. Puzzlifier is now spelled Puzzlefier."],
        ["Fixed:", "on narrower windows the top bar could be wider than the window, so opening a menu near the edge slid the whole page sideways. The top bar now fits at every width."],
      ]),
      sec("New in version 2.9.9.9.15", [
        ["Puzzlefier:", "turn any object into a 3D puzzle (Advanced → Advanced Modify and Simulate → Makers, and Beginner → Makers). Cut it into blocks, jigsaw columns, layers (along X, Y or Z) or wedges, choose how many pieces and turn the cuts. The pieces lock with jigsaw knobs, dovetails or pegs, with a print clearance you set, and every lock goes together the same way, so the puzzle can always be built from the bottom up. Each piece is its own body in its own color (the original is hidden, not lost); Spread apart pulls them out, and Export 3MF or STL saves them."],
        ["Offset face, New body:", "a new Result choice makes the offset a body of its own and leaves the original alone: on faces, the slab between the face and its offset (pushed out: the added material; pulled in: the layer that would be cut away), and on a whole body, a grown or shrunk copy. Handy for skins, pads, gaskets, liners, covers and molds."],
        ["Pipe channel:", "a hollow pipe can now be a Channel: split lengthwise down the middle with one half taken away, like a marble run or ball track. Open on top (or bottom), level with the ground even where the path climbs or drops, or on the outside or inside of the bends. Closed rings are now made exactly too."],
      ]),
      sec("New in version 2.9.9.9.14", [
        ["Lattice on curved surfaces:", "a new Lattice shell choice (the default on a curved face): a solid body is hollowed to a skin you choose and the cells go through the skin only, following the surface, so a solid cylinder becomes a lattice vase or lamp shade with solid ends. A body already thin there (a tube, a shelled part) is left as it is. Cut right through is still there."],
        ["Lattice on spheres:", "balls, domes and hollow spheres get a geodesic lattice, even all over like a football: honeycomb (hexagons with twelve pentagons), triangles, circles or a square mesh, centered where you click and turned by Direction. Every rib stays the same width right through the skin, and on a dome the cells are trimmed cleanly at the frame round its edge."],
      ]),
      sec("New in version 2.9.9.9.13", [
        ["Views to 3D:", "add up to six pictures of an object (front, back, left, right, top, bottom): photos, scans or your own drawings, with or without dimensions. Each outline is traced into a sketch on the right plane (lines where it is straight, smooth curves where it bends, true circles for round holes), sized to the width, depth and height you type, or worked out from the pictures. Make the 3D object straight away, or make the sketches first, fix them with the sketch tools (the picture stays behind each one), then Build from my view sketches. The object stays linked to the sketches: change one and it follows. Advanced → Advanced Create, and Beginner → Draw."],
        ["Freehand sketch tool (H):", "draw with a finger, Apple Pencil or other stylus, or the mouse. Smart shapes turns a nearly straight stroke into a line, a round one into a circle, a rough box into a rectangle (with its constraints) and a few straight strokes into clean lines; anything else becomes a smooth spline you can reshape by its points. Light, Medium or Strong smoothing. Strokes that start or end on a point join it. In Tablet & Pencil mode, once the pencil is used, fingers move the view."],
        ["Freehand Router:", "cut a groove into any face, flat or curved, from any side, by drawing on it with a finger, pen or mouse. Ball (round bottom), flat or V / scalpel bit, any width and depth; the depth can stay the same, follow pen pressure, or taper from one depth to another. SMART clean-up evens out the hand and, on a flat face, makes true lines, circles and rectangles. Undo stroke, turn the view between strokes, edit it later from the timeline. Advanced → Advanced Modify, and Beginner → Shape it."],
        ["Freeform fillet:", "a new Freeform radius type: click along the picked edges to drop radius points, then drag each one along the edge or drag its handle (or type) to set the radius there. The fillet blends smoothly from point to point, round corners and along whole tangent chains, so one edge can be thin in one place and wide in another. Spread 3 or Spread 5 places points evenly. Constant, Chord length and Variable stay as they were."],
        ["Fillet refinements:", "when a fillet can't be made in one go, the edges that can be rounded are rounded and a note says which were left sharp and why (before, nothing was rounded); results that come out broken are caught and never kept; the radius type has a row of its own."],
        ["Circular pattern fixes:", "copies now go around a round edge or face you click (the side of a cylinder or cone, a circular edge, a round flat face), and features on a round body find its center line by themselves, so a ring of holes on a flange that isn't at the origin lands in the right place. Origin and the object's own center are still there, and a warning shows when every copy would land on top of the original."],
      ]),
      sec("New in version 2.9.9.9.12", [
        ["G-code made for each printer:", "Export G-code now writes each printer's own start, end and tool changes, under the model name its firmware and screen check (for example Snapmaker U1, Prusa MK4S, Creality K1). Before, every printer of a kind got the same generic start, and the file named the printer by JumpStart's own label, so a Snapmaker U1 said it wasn't the right machine."],
        ["Snapmaker U1:", "Snapmaker's PRINT_START and PRINT_END, feeding, flow calibration and nozzle cleaning for each head the print uses, its tool change (lift, heat the next head, swap, prime), the layer counter, and the filaments, colours, nozzles and flow types its screen reads, written the way OrcaSlicer writes them. Checked with Snapmaker's own Moonraker file reader."],
        ["Other printers:", "Prusa printers check the nozzle and (where the name is certain) the model with M862; MK3 printers level with G80. Voron calls PRINT_START (not START_PRINT), Creality K1 / K2 end with END_PRINT, Elegoo Centauri Carbon files carry the model line its firmware reads, and the Flashforge Adventurer 5M's G-code is centred on its bed (its 0, 0 is in the middle). Tool changers heat the next tool first, and Klipper printers get SET_VELOCITY_LIMIT instead of M201."],
        ["Pictures and details on the printer's screen:", "the G-code carries pictures of the plate in the sizes each printer's screen shows, and the time, layers and filament per colour at the end, like OrcaSlicer. Bed sizes now match the printers' official profiles (Bambu Lab P1S / X1 250 mm tall, Voron 2.4 350 325 mm, FLSUN QQ-S 260 mm)."],
      ]),
      sec("New in version 2.9.9.9.11", [
        ["Two new Beginner tutorials for the JumpStart 3D curriculum:", "Get it ready to print (Easy): build a small wall shelf, then use the 3D Print Sim like a maker: find the overhang, compare tree supports with Auto orient, set wall loops and layer height, read the time and filament, and save a 3MF project with every setting. Clearance test gauge (Proficient): a plate with five holes from 10.2 to 11.0 mm and a 10 mm peg, to find how much clearance your printer needs for parts that fit together."],
        ["Plant marker tutorial:", "the stake now sits at Y -22, so it overlaps the sign by 2 mm and joins it (at Y -24 it only touched)."],
      ]),
      sec("New in version 2.9.9.9.10", [
        ["Helmet Maker → Photos takes as many photos as you have:", "up to 24, from any angle: the front, the back, both sides, the corners in between, from above. Add several at once (or take them with the camera); each one's angle is guessed, and you set it with a tap (Front, Front-left, Left side … Top) or exactly with the Round the helmet and Camera height sliders."],
        ["A more accurate helmet:", "the photos together carve the helmet's shape (everything that looks right from every photo), and between them each slice is filled in smoothly from how far the helmet reaches in each photo, so it's round where the helmet is round and flat or pointed where the photos say so. In tests against a known helmet shape, eight photos round it came out about 40% closer than front, side and back alone (within 1.5% of its height), and twelve with some from above within 1.2%."],
        ["Auto-align and matching:", "photos from above are lined up and sized to what the others agree on, and a side photo marked as the wrong side is turned round. Same on both sides (on by default) counts each photo mirrored too, so one side photo covers both sides. Forgiving sets how far out a photo must be before it trims the helmet. After building, each photo shows how well it matches; a low match means its angle or cut-out needs a look."],
        ["Auto trace is more accurate:", "outlines are placed where the picture's edge really is, to a fraction of a pixel, instead of on the pixel steps (about three times closer on curves), and the picture is read bigger (up to 1400 pixels at High detail)."],
        ["Auto trace → Each colour:", "a logo or drawing with several colours is traced colour by colour (2 to 8 colours): each colour's shapes become their own outlines, ready to extrude to different heights or print in different filaments; the background colour is left out."],
      ]),
      sec("New in version 2.9.9.9.9", [
        ["3D Print Sim works like Orca Slicer:", "Save project (.3mf) keeps the plate as it prints (objects turned, scaled, moved and copied), every filament, the colour painting and every setting. Open it again here and it comes back exactly as you left it, brush strokes and all; open it in Orca Slicer or Bambu Studio and it has the objects, the painting and the settings under Orca's own names (layer height, walls, infill, supports, brim, seam, ironing and the rest)."],
        ["Export plate as STL:", "everything on the plate as one STL, placed as it prints. (STL has no colours or settings: save the project for those.)"],
        ["Opening a slicer project:", "3MF projects from Orca Slicer and Bambu Studio now bring their settings into the sim as well as their models and colours."],
        ["More Orca settings, in the same tabs:", "Quality: first layer height, seam position (Aligned, Nearest, Back, Random), ironing (type, flow, line spacing, speed) and wall generator. Strength: thin walls, top and bottom surface patterns, one wall on top. Support: top Z distance and raft. Others: skirt loops, distance and height, brim type (Auto, Mouse ear, Outer only, No brim), brim width and gap, plate type, print sequence, spiral vase and fuzzy skin."],
        ["In the G-code too:", "first layer height, seam position, ironing (;TYPE:Ironing), brims with mouse ears, skirt distance and height, and spiral vase (one wall climbing smoothly, no seam) are printed, timed and shown; the file ends with Orca's CONFIG_BLOCK of settings. Settings the sim can't draw are saved for Orca and say so."],
      ]),
      sec("New in version 2.9.9.9.8", [
        ["3D Print Sim: Open STL / 3MF:", "open model files straight into the sim to slice them, like a slicer, without adding them to your design (or drop them on the view). Several STL files are set out side by side. 3MF projects from Bambu Studio, Orca Slicer and PrusaSlicer keep their objects, their filament colours, each part's filament and their colour painting; plain 3MF files keep their colours. Back to my design returns to your own model."],
        ["Paint can:", "pour a filament over the area you click: it spreads over everything of that colour and stops exactly at other colours, even half way across a triangle. Outline a detail (an eye, a stripe, a logo) with the Brush, then pour inside it. It can also stop at sharp edges."],
        ["A more precise brush:", "Circle (now the default) paints only the surfaces facing you, so it no longer bleeds through ears, fins and thin walls; Sphere still paints right through. Sizes go down to 0.2 mm, and Alt + scroll changes the size as you paint."],
        ["Smart fill for rounded shapes:", "it stops at other colours, and can measure the angle from the spot you click so it stays on one side of an organic shape instead of running all the way round."],
        ["Painting is easier to fix:", "Ctrl+Z (or Undo) takes back the last stroke or fill, and Pick colour (or Ctrl-click) picks up the filament already on the model."],
      ]),
      sec("New in version 2.9.9.9.7", [
        ["All 40 new tutorials checked step by step:", "each one was followed through in the app, exactly as written, and every step that can tick itself does. Steps that didn't match the app were rewritten: Beginner's Fillet, Shell, Hinge, Mirror and Pattern are found under their menus (Shape it ▾, Arrange ▾), Shell uses Type: Openings, text becomes a hole with the Hole button, the Line tool draws one line at a time, and Extrude from a sketch picks the shape for you."],
        ["Some projects changed so they work for real:", "a Lighthouse (Paraboloid and a ring of window holes) instead of a second rocket, a Flower pot with a rolled lip, a Hollow egg (Chisel's Hollow keeps the inside closed), a Hex charm (Chisel's Sketch draws rectangles, circles and polygons) and a Fidget capsule (Expandable needs fewer rings on a small shape). The tablet stand's plane angle, the Advanced primitive sizes (Width, Depth, Height), the gear settings, the porch (drag its outline), the stairs (start on Level 1) and the roofs (Cover the whole level) now match the app."],
        ["Pipe:", "the Start from the other end option now appears as soon as you set Distance below 1."],
      ]),
      sec("New in version 2.9.9.9.6", [
        ["40 new tutorials:", "ten more in each section (Beginner, Advanced, Chisel and Architect), each built round tools the others didn't teach: the Pyramid, Gem, Arrow, Round roof and Paraboloid, Mirror, Copy and Paste, Fillet, Shell, Measure and Lock, Sketch and Extrude, the Hinge maker; Pipe and Sweep round bodies, Gears, Quick Hinge, Plane at angle, Offset face, Pattern on face, Split face and Appearance, Torus and 3D text; the polyhedron dice, Bunny, Fish, Tentacle and Cyclops aliens, Hollow, Sketch, Expandable, Torus knot and the Head; Floor hole, Stairs, Railing, Porch, Furniture, the Staging camera, Finishes, the Wall tool, Floor plan drawings and an island in the Landscape."],
        ["Pipe, like Fusion 360:", "Chain selection (one click takes the sketch curves, or the body edges that run on smoothly from the one clicked), click a face to run round its whole outer edge, Distance to go only part of the way (and from either end), and Section thickness for hollow pipes."],
        ["Around a body:", "Pipe and Sweep can follow any body's outline at the height you click, pushed out or in with Offset: rims, bands, bumpers and grips round mugs, bowls and odd shapes."],
        ["Sweep along nearly anything:", "click a face for its outline, take whole chains of edges in one click, and Snap the profile to the path so a profile drawn anywhere jumps to the start of the path, square to it. When the geometry engine can't sweep a tight or wobbly path, the sweep is now built another way instead of failing."],
      ]),
      sec("New in version 2.9.9.9.5", [
        ["3D Print Sim: color painting like Orca Slicer 2.5:", "new Brush (pick the size), Smart fill (fills a surface up to a sharp edge), Height range (a band all the way round, great for stripes), as well as Faces, Whole body and Erase. Hold Shift to erase with any tool. Paint stays on the part when you turn, scale or copy it, and the layer preview, filament use, changes and G-code follow it."],
        ["Mixed filaments:", "blend new colors from the filaments you have loaded, as in Orca Slicer 2.5. Pick two or three filaments and a ratio (or a gradient from bottom to top); the mix gets its own F number to paint or print with, and prints as its filaments in alternating layers. Recommended mixes and Decompose color (the closest mix to any color) help you choose."],
        ["Auto color mix:", "one click matches every body's color to the filaments loaded in the printer, and makes a mix when none is close (on a two-nozzle printer, a purple part becomes a red and blue mix)."],
        ["Process > Multimaterial:", "filament for walls, sparse infill and solid infill (Default prints with the object's own filament, as in Orca 2.5), prime tower on or off and its width, a flush multiplier and the table of flushing volumes between your filaments."],
      ]),
      sec("New in version 2.9.9.9.3", [
        ["Extrude picks exactly the face you click:", "its outline now comes from that face's own edges (and, if those don't close it exactly, from the face itself), not from every edge that happens to lie in the same plane, which made wrong or oversized outlines on designs with many cuts. A flat face left in pieces by earlier cuts or joins, with no edge you can see between them, is picked whole, like Fusion 360."],
        ["Faces win over hidden sketches:", "a sketch profile behind a body (say a sketch on the bottom face, seen from above) no longer takes the click from the face in front of it. A visible sketch lying right on a face is still picked first, as in Fusion 360."],
        ["The view stays put:", "clicking a face or profile in Extrude no longer tilts the camera, so your next click lands where you aimed. (It still tilts once when Extrude opens on a sketch you're looking straight down on.)"],
        ["Checked on a real design:", "on a real jig design with 20 sketches and 17 cuts, every visible flat face from six views (72 clicks) picks the right face, up from 21; faces pushed in 1 mm remove exactly their area."],
      ]),
      sec("New in version 2.9.9.9.2", [
        ["Extrude and Sketch on faces, like Fusion 360 and Inventor:", "click a flat face of a body (it turns blue), then press E to push or pull it straight away, or S to start a sketch on it."],
        ["Press and drag:", "in Extrude, press on a flat face (or a sketch profile) and drag: it pulls out or pushes in as you move, no hunting for the arrow. A click without dragging just picks it. The arrow is bolder, easier to grab along its whole length, and stands out even before you've dragged."],
        ["Several faces at once:", "click more faces of the same body on the same plane to add them (they all move together); click a picked face again to drop it. Clicking another body's face picks that one instead. Extruding up to a face is now only in Extent → To object, so a click never changes the extent by surprise."],
        ["Quicker sketching:", "snapping is worked out once per change instead of on every pointer move, crossings are found without testing every line against every other, and the sketch redraws only what follows the pointer. In a sketch with 2,500 lines, moving the Line tool went from almost a second per move to under a millisecond. Very big sketches show constraint badges only for what's selected."],
        ["Snappier picking:", "faces under the pointer are found without re-reading every body's recipe on each move, and Create sketch only redraws its highlight when the face under the pointer changes."],
      ]),
      sec("New in version 2.9.9.9.1", [
        ["Flower Studio, in pieces: everything snaps together.", "Stems and leaves are flat strips with a springy two-prong fork at each end that clicks through a slot (0.2 mm fit). Heads sit on a flat star and snap onto their stem; petal layers slide sideways onto the head's neck and a lip holds them. Stands and holders print upside down, the basket handle snaps into the rim."],
        ["No supports in pieces:", "every piece lies on a flat side and nothing hangs out more than 45 degrees (only short bridges over slots), so pieces print faster and cleaner. Stems lean at most 30 degrees and are spaced so each goes in on its own."],
        ["Miniature trees:", "a new tab in Flower Studio for model scenery and tabletop games: 22 trees (oak, maple, birch, beech, elm, willow, baobab, pine, spruce, fir, cedar, cypress, cherry blossom, apple, orange, palm, bushes, topiary, dead, spooky, crystal and a giant mushroom), lifelike or mechanical, in all four seasons, at 28 mm, 32 mm, 15 mm, 6 mm, OO, HO and N scales or any size, on round, square, hex or rocky bases. Make one tree or a grove."],
        ["Trees in pieces:", "the trunk stands on its base with branches leaning no more than 45 degrees; flat foliage layers (or conifer tiers and palm fronds) snap onto necks on the branches. No supports. Export as 3MF or STL with PDF instructions, or send to the 3D Print Sim."],
      ]),
      sec("New in version 2.9.9.9", [
        ["Assembly instructions (PDF):", "Flower Studio now saves a PDF with every 3MF export (and puts one in the STL .zip): what you'll need and the filament colours, how to print it, and each step with a picture of the flower or arrangement so far. There's also an Assembly instructions button."],
        ["Petals are always one piece:", "every petal is now one closed solid. A mechanical petal's rib and studs are part of its surface, and a snap-in petal and its tab are one shape (mechanical ones get two rivet holes), so a slicer can't split them into little parts. Checked on all 1,120 petal shapes."],
        ["3MF files load as whole pieces:", "each printable piece is one object made of its coloured parts (a whole flower is one object), so nothing comes apart when you move it in the slicer."],
        ["About:", "the lists of what's new show in full again."],
      ]),
      sec("New in version 2.9.9.8", [
        ["Flower Studio, snap-in petals:", "each petal prints flat (1.6 mm, no supports) with a two-prong tab; the flower's hub is a crown of slotted panels. Push a tab into its slot (0.2 mm bigger all round) until it clicks. Print petals in any colours, or replace one that breaks. Checked on every flower that can take them: each petal clears the hub and its neighbours."],
        ["Flower Studio, wreaths:", "choose Wreath as the container (or an Autumn, Spring or Robot wreath idea): a flat ring that prints lying down with a loop to hang it by, flowers snug on the ring and greenery lying along it, as a full ring or a crescent. In pieces, the ring has a socket for every stem and the flowers are spaced (and sized) so none touch as you push them in."],
      ]),
      sec("New in version 2.9.9.7", [
        ["Flower Studio → Print & export:", "print a flower (or a whole arrangement) whole, or in pieces that push together. Pieces lie flat on the plate the way they print best; stems have 3 mm pegs that go into sockets 0.2 mm bigger all round. Arrangements get a holder that drops into the container, with a socket for every stem."],
        "Export flowers as 3MF (each part in its own colour) or STL (one file, or one per piece in a .zip with how to put it together), or send them straight to the 3D Print Sim.",
        ["Hinged petals really swing now:", "the hinges were remade and checked flower by flower: 0.4 mm round every pin and knuckle, 0.5 mm between petals, nothing touching the hub. Every hinged petal swings at least 12° (most 25–60°)."],
        ["3D Print Sim:", "right on the Beginner toolbar. New printers: Prusa i3 MK3, MK3S, MK3S+, MK3.5, MK3.5S, MK3.9 and MK3.9S, and the FLSUN QQ-S / QQ-S Pro delta (round bed, G-code from the bed's centre)."],
        ["3D Print Sim:", "shells that overlap inside one part are joined into one solid (like Orca Slicer) instead of leaving gaps or walls inside."],
      ]),
      sec("New in version 2.9.9.6", [
        ["Search tools finds everything now:", "every Beginner menu item, the Chisel action figure builder, Flower Studio's flowers, print sim settings and the maker tools."],
        ["3D Print Sim follows Orca Slicer 2.5.1:", "sparse infill patterns (rectilinear, aligned, grid, triangles, cross hatch), the sparse infill smooth factor, and Space opens tool search."],
        ["New printer:", "Bambu Lab H3C with its 9-tool Swaptek changer (tool 9 takes 2.85 mm TPU)."],
        ["A tidier Beginner toolbar:", "similar tools sit in Draw, Arrange, Shape it, Check and Makers drop-down menus. Lattice and Expandable are now in Beginner too."],
        ["Flower Studio (Makers menu):", "62 flowers, realistic or mechanical, with fixed, hinged (print-in-place) or flexible petals, a bloom animation, and arrangements in vases and pots."],
        ["Sketch:", "the line tool draws one line, then stops. Press L again for the next one."],
        ["9 new project tutorials (25-35 min) for ages 7 to 13+:", "tic-tac-toe, rubber-band racer, bobble-head robot, Ferris wheel, stretchy ghost, honeycomb lantern, flower pot, robot bouquet and a basketball catapult."],
      ]),
      sec("New in version 2.9.9.5", [
        ["Smoother Expandable rings:", "the rings' surfaces are cleaned up: the outside of each ring now sits exactly on the original shape's surface (so a sphere stays a smooth sphere), the inside surfaces are smoothed and put back on their true positions, and stray specks from the shape's mesh are removed. The cut edges, lips and tabs come out clean instead of jagged."],
      ]),
      sec("New in version 2.9.9.4", [
        ["Patterns and lattices on curved faces:", "Pattern on face and Lattice now work on curved faces as well as flat ones: the sides of cylinders, tubes and cones, spheres and domes, fillets and freeform surfaces. The shapes follow the surface and wrap all the way round with no seam (the cell size is nudged so a whole number fits round). Turn the side of a tube into a honeycomb, circle or screen-mesh lattice, or raise hexagons on a sphere. Ribs and “lines between” stay for flat faces."],
      ]),
      sec("New in version 2.9.9.3", [
        ["Expandable fidget toys:", "the Expandable tool has new Motion choices: Slide, Twist (tabs on each ring run in spiral grooves in the next, so the rings screw out as you pull; set the twist per ring and the number of tabs) and Slide & spin (every ring also spins freely all the way round, like fidget rings)."],
        ["Parts that come apart:", "choose Stay together, Snap apart (a small ridge stops the rings; pull harder and they pop past it, and push back together the same way) or Come apart freely (the rings slide or unscrew right off)."],
        ["Fidget styles and more settings:", "one-click styles (Classic stretch, Slanted bands, Twist fidget, Spinner rings, Snap apart, Unscrew apart) and Ring heights (even, or taller toward the wide end). The simulation shows the twisting and spinning, and for rings that come apart the slider goes past 100% to take them apart."],
      ]),
      sec("New in version 2.9.9.2", [
        ["Search tools:", "a Search tools button in the top bar (or Ctrl+K / Cmd+K, or / when you aren't typing). Type what you want to do, like fillet, round edges, honeycomb, helmet or stretch, and press Enter to start the tool. It finds every tool in Advanced (Design, 3D Print Sim and Simulate), Beginner, Architect and Chisel's brushes and tools, and switches mode or workspace for you."],
        ["Expandable:", "Advanced → Modify → Advanced Modify → Expandable (and the Expandable tool in Chisel, Easy and Pro) turns a solid into a hollow stack of rings that slide out of each other and catch, printed in one piece, like the expandable ghosts. Choose the rings, wall, clearance, how far they stretch, tilted cuts for slanted bands, and an open or closed bottom. Its window plays a simulation of the rings stretching out and folding back (Play, a slider to stretch it by hand, and a cut-away view that shows the lips and feet), then adds the rings to the design."],
        ["Lattice:", "Advanced → Modify → Advanced Modify → Lattice turns a solid body into a honeycomb, triangle, circle or screen-mesh lattice right through it, inside a solid frame. Set the cell size, rib width, frame width, direction and whether cells are trimmed at the frame or only whole cells are kept. It stays editable in the timeline."],
        ["32 new helmets:", "the Helmet Maker has two new libraries inspired by today's popular cosplay builds (all original designs): Space explorers (16, from EVA and exploration helmets to void marines, knights and miners) and Future military (16, from drop troopers and recon to heavy siege and medic helmets), with six new visor shapes: Narrow V, Hexagon, Triangle, Twin lenses, Split slits, and Slit and grille."],
      ]),
      sec("New in version 2.9.9.1", [
        ["Honeycomb cells that lock together:", "separate honeycomb cells (Bin & Box Maker → Honeycomb → Separate cells) now join with Dovetail slides (rails on three sides slide into grooves on the next cell from the open end and stop flush) or Pegs (two pegs on three sides press into holes in the next cell), as well as Screw holes. The walls get thick enough to hold the grooves or holes, and Fit clearance sets how tight they are."],
      ]),
      sec("New in version 2.9.9", [
        ["Bin & Box Maker styles always show:", "the Style choices are a grid of buttons that wraps onto more rows, so Carousel, Round drawers, Swivel trays and Honeycomb are never cut off in a narrow window or on a phone or tablet."],
      ]),
      sec("New in version 2.9.8.9.9", [
        ["Chamfer by angle:", "Chamfer now has three types: Equal distance, Distance and angle (type the angle in degrees; 45° is the same as equal), and Two distances. The distance runs along the upper face at each edge; Flip measures it from the other face."],
        ["Bin & Box Maker → Carousel:", "wedge bins round a centre cup on a round tray, with hand holes, and a base the tray spins on."],
        ["Bin & Box Maker → Round drawers:", "round cases that stack (each one's foot sits in the case below), each with a curved drawer whose front is part of the cylinder and a round finger hole, and a top to close the stack."],
        ["Bin & Box Maker → Swivel trays:", "a tower of D-shaped trays that swing out of the front on a rod at the front-left corner, in a case with a rounded back, with a label panel on each tray."],
        ["Bin & Box Maker → Honeycomb:", "hexagon cells as honeycomb shelves lying on their side (open at the front) or upright cups, in one piece or as separate cells with a hole in each side to join them."],
        ["Storage from Shape:", "turn any solid into storage that keeps its outside: stacked bins that lock together with a lip (the top piece can be a lid, or open), or a case with shelves and drawers that pull out of the front, each drawer's front being the shape's own front with a finger hole. In Advanced (Simulate → Makers) and Beginner (Shape Storage)."],
      ]),
      sec("New in version 2.9.8.9.8", [
        ["Layerscape → 3D building kit → From my design:", "turn your own JumpStart 3D design into a building kit. Boxes become buildings with walls and a roof, cylinders and prisms become round towers, a cone or pyramid on top becomes a spire and a roof shape on top a pitched roof; anything else (a dome, a wedge, text...) is cut as stacked layers in wood or folded as a low-poly shell in card. It uses the selected objects, or all that are shown."],
        ["Looks:", "print it in each object's own colour, or as a stone castle, a brick town, modern glass or a cottage, with or without windows and a door, in wood (tabs, slots and living hinges) or card (fold and glue)."],
      ]),
      sec("New in version 2.9.8.9.7", [
        ["Layerscape → 3D building kits:", "build a printed model kit like the wooden and foam ones in toy shops: a castle with spires, a football stadium, a lighthouse and cottage, a cathedral, a city block, a cottage or a clock tower, every wall, roof and tower printed (stone, brick, slate, windows, crowds, scoreboard...)."],
        ["Wood or card:", "wood kits are cut on a laser with finger-jointed walls, tabs and slots, bendy living-hinge walls for round towers and stands, and cross-slotted spires; card kits are unfolded into nets with fold lines, numbered edges and glue tabs."],
        ["Layerscape → Low-poly papercraft:", "any template, your design or an STL / OBJ file becomes a faceted low-poly model (like the 4D card kits), each panel in the model's own colours, one colour or the picture's, numbered and unfolded into nets to print, cut, fold and glue."],
        ["Faster puzzle maker:", "switching between puzzle kinds shows the new tab straight away, models are measured once, and puzzles you've already made come back instantly."],
        ["Sketch → Line:", "finishing a line (closing it, Esc, Enter or a double-click) puts the Line tool down, so a stray click doesn't start another line. Press L or pick Line to draw the next one."],
      ]),
      sec("New in version 2.9.8.9.6", [
        ["Layerscape → Puzzle maker:", "a new mode at the top of Layerscape turns a picture or a 3D model into a puzzle you can laser cut, print on paper or 3D print."],
        ["Jigsaw puzzles:", "any picture (your photo or an example scene) as a jigsaw: rectangle, rounded, circle, egg, heart or star shaped, with the number of pieces, knob size and wobble you choose, and a frame tray to hold it."],
        ["3D slot-together puzzles:", "a model sliced into flat ribs that slot into each other, from a template, your JumpStart 3D design or an STL / OBJ file; put the open picture on the ribs if you like."],
        ["3D stacked-layer puzzles:", "the model cut into layers one sheet thick, with peg holes so the layers line up as you stack them."],
        ["Puzzle templates:", "22 ready-made models to puzzle: animals (dinosaur, whale, turtle, cat, teddy, penguin), holidays (heart, star, Christmas tree, snowman, pumpkin, ghost, egg, bunny, bell, gingerbread man, dreidel) and things (rocket, globe, house, tower, car)."],
        ["Every puzzle exports:", "a laser cut kit (.zip of SVG sheets), printable pages with the steps (.pdf), a 3D print kit (.3mf and STLs), or straight into your JumpStart 3D design as objects."],
        ["16 new example scenes:", "holiday scenes (Winter village, Halloween night, Valentine's garden, Easter meadow, Autumn harvest, Festival of lights, New Year fireworks, Lucky clover, Birthday party) and more (Coral reef, Arctic friends, Desert oasis, Outer space, Dinosaur valley, Camping night, City lights), sorted by category."],
      ]),
      sec("New in version 2.9.8.9.5", [
        ["Picture to 3D model, much closer to the real thing:", "each part of the subject gets its own round thickness (legs, arms, tails, stems and the body each as thick as they are wide), instead of one puffed-up outline. Presets for an animal, a person or figure, a plant or flower, a round object and flat art (a flat back with raised detail), and every setting to refine it: the cross-section (round, pillow, thin leaves, flat with a round edge, ridged), thickness, a maximum thickness, back depth, a flat back, surface detail from the picture's shading, smoothing, edge rounding and four levels of detail. A turning 3D preview shows the model before you make it."],
        ["More pictures:", "add a side, back and top picture of the same subject and the model is carved to match each view too (so a dog photographed from the side gets its real width from a front photo, and its four legs in the right places)."],
        ["A better cut-out:", "find the subject automatically, by tapping its colours (several for a multi-coloured subject), or by brightness; tap the background to tell it what to leave out; paint with Keep and Remove brushes; grow or shrink and smooth the edge; keep holes (handles, the gap between legs) and every piece if you want them."],
        ["Helmet Maker → Photos:", "a new step: take or choose up to 4 photos of a helmet (front, side, back and top) and the helmet's shape is built from them, sized to fit your head (it is only ever pushed outward, so it still fits). Set the head's height and position inside it, round or boxy, smoothing, a little extra size and how strongly the photos shape it. \"Visor from the front photo\" finds the dark visor and uses its shape. Then Visor, Details, Look and Cut & Join work as before."],
      ]),
      sec("New in version 2.9.8.9.4", [
        ["Color Lithophane Studio", "A new app in the 3D Print Sim (Color lithophane on its ribbon, or the Color lithophane button on its Plate card, in Beginner too). Open a photo and it becomes a full-colour lithophane printed with white, cyan, magenta and yellow filament (black too, if you like): a thin white plate, then under every colour pixel a stack of thin layers of those filaments whose mix sets its colour, then a white texture on top, thicker where the picture is darker, for the brightness and the detail. The colours are worked out the way light really passes through the plastic, from each filament's colour and its TD (transmission distance), so you can set your own filaments. See it lit from behind, the colour layers on their own, or the 3D parts. Choose the width, shape (rectangle, rounded, oval, heart, hexagon), a white frame, brightness, contrast and colour, dithering, layer height, how many colour layers, pixel sizes and the white's thickness; it shows the grams of each filament. Export a 3MF (one object with a part per filament, set up for Orca Slicer and Bambu Studio) or a ZIP of STLs with a preview and the settings, or press Print in 3D Print Sim."],
        ["Full-colour printing in the 3D Print Sim", "The lithophane goes straight onto the sim's plate with each part on its own filament (white, cyan, magenta, yellow in AMS slots 1 to 4) at its layer height and 100% infill. Slice it and the layers show the colours going down, the filament changes and purges are counted (with a prime tower), the time is worked out like Orca Slicer, and Export G-code saves a real multi-colour .gcode with the tool changes. Back to my design puts your own bodies back on the plate."],
        ["3D Print Sim looks like Orca Slicer", "The sim now has Orca Slicer's layout and teal accents: the settings down the left in Printer, Filament and Process cards, the Process settings in Quality, Strength, Speed, Support, Others and Objects tabs (new: 0.08 and 0.10 mm layers, top and bottom shell layers, and the printer's own speeds and accelerations), Prepare and Preview tabs and a Slice plate button on the ribbon, a dark textured PEI plate with a 10 mm grid, the plate number and the printer's name, the layer slider up the right with the layer number and height, a slider along the bottom for the moves within the layer, and a Line Type legend with the time and share of each kind of line, the total time and the filament."],
      ]),
      sec("New in version 2.9.8.9.3", [
        ["Jigs made of honeycomb", "The Jig Maker's honeycomb now covers the whole jig, not just patches inside it: every wall, side, floor, plate, cheek and ear is a honeycomb from edge to edge, with as many cells as fit, spread evenly so the frame round them is the same all round. Blocks that hold guide holes or a slot (dowel jig, drill guide, mortise guide, pocket-hole jig) get honeycomb pockets in their sides that stop short of the holes, so the guides stay true. Only the strips the saw, chisel or drill rides on stay solid. Cells in upright walls are pointy-topped, so they print without supports. Cell size (8 mm to start) and cell walls are at the bottom of the Jig Maker, and you can still turn the honeycomb off."],
      ]),
      sec("New in version 2.9.8.9.2", [
        ["Honeycomb jigs", "Every jig from the Jig Maker (Advanced → Workshop) is now a honeycomb inside: hexagonal holes through its walls, floors, blocks and plates, so it uses less plastic and prints faster while staying stiff. The faces that guide a saw, chisel or drill and the edges that locate on the board stay solid, with a solid rim round each honeycomb. Turn it off, or change the cell size and the cell walls, at the bottom of the Jig Maker."],
        ["Joint jigs", "Four new jigs for the joints on a woodworking joints chart. Dovetail: a marking template with the tails and half pins at 1:5, 1:6, 1:7 or 1:8 (or any slope), for your board's width and thickness and number of tails, and a saw guide leaning at the same slope. Box joint: a finger template (fingers and gaps the same width, 1/4 to 3/4 inch or mm) and an indexing key for a saw or router sled. Mortise & tenon: a guide that straddles the board with a slot for the chisel or router (centred or off centre) and a tenon gauge. Lap joint: a bridge across the board whose window guides the saw, chisel or router for the shoulders, and a step gauge for half the thickness."],
      ]),
      sec("New in version 2.9.8.9.1", [
        ["Layerscape: layered files", "Open picture in Layerscape now also opens layered files: Photoshop PSD and PSB (also saved by Procreate, Affinity, Photopea, Krita and GIMP), SVG (Inkscape, Illustrator and Figma layers or groups) and OpenRaster ORA (Krita, GIMP, MyPaint), or several pictures picked at once (one layer each, the first name at the back, so number them 01, 02…). A Layers found window lists every layer with a preview: choose Piece, Cross-slot piece, Backdrop or Leave out for each, put them in order with the arrows, and press Make pieces. The bottom layer that fills the picture becomes the backdrop and hidden layers are left out to start with. Each piece keeps all of its layer, even the parts hidden behind other layers, and the backdrop layers are used as they are, so nothing needs filling in. How far back each piece stands follows the layer order (top at the front). Photoshop groups come in as one piece, clipped layers join the layer under them, and layer masks and opacity count. The layers are saved with the project."],
        ["Layerscape models in JumpStart 3D", "Import (Beginner) or Insert → STL / 3MF / STEP model (Advanced) now takes a Layerscape 3D print kit: the .zip or the .3mf inside it. It comes in as one object per part, named and coloured from the picture. Kits made with this version come in put together as the finished diorama; older kits come in laid out flat as on the print plate."],
      ]),
      sec("New in version 2.9.8.9", [
        ["Layerscape updated", "The newest Layerscape replaces the one in 2.9.8.8.1: Undo and Redo buttons, Duplicate, Copy and Paste for pieces, move a selected piece anywhere on the deck by dragging it in the 3D view (Shift + drag to move only forward or back) or with the arrow keys, resize it with its corner handle or the [ and ] keys, and a Keyboard shortcuts list (press ?). It still keeps the diorama with your design, saves files through JumpStart 3D, and Add to my design puts the finished diorama in your design."],
      ]),
      sec("New in version 2.9.8.8.1", [
        ["Layerscape", "Turn a photo into a layered, slot-together diorama. Beginner: the Layerscape button in the toolbar (it takes the Helmet Maker's place there; the Helmet Maker is still in CosForge and in Advanced → Simulate). Advanced: Simulate → Layerscape. Paint, wand, lasso or horizon-select the pieces, check the build in a 3D preview, set the size, material thickness, kerf, stage and backdrop shapes, then export a laser cut kit (SVG sheets), printable art with an assembly guide (PDF) or a 3D print kit (3MF and STL). Comes with example scenes and its own tutorials."],
        ["Part of your design", "Layerscape keeps the diorama with your JumpStart 3D design, so it's there when you open the design again (it's saved when you press Save in Layerscape or go back to JumpStart 3D). Add to my design puts every part in your design, assembled as the finished diorama and coloured from the photo, ready to move, change and export. Its files save the same way as everything else in JumpStart 3D, on an iPad too, and it follows the app's light or dark look. It works offline."],
      ]),
      sec("New in version 2.9.8.8", [
        ["Helmet Maker", "A new guided mode in CosForge for building a contemporary sci-fi helmet (Helmet Maker in Beginner's toolbar, Simulate → Helmet Maker in Advanced, or the Helmet Maker button inside CosForge). Size: pick a head size or type the distance around the head, and for a closer fit front to back, ear to ear and chin to crown; choose room for padding (snug, comfort, foam pads or headset) and the shell thickness, and see the inside and outside sizes, whether it fits your printer, and whether a head gets through the bottom. Split front / back or Auto-cut to fit in one click. Style: a library of 12 new original helmets (Nova Explorer, Vector Racer, Orbit Pilot, Specter Recon, Titan Heavy, Cyber Runner, Drift Trooper, Aegis Guard, Abyss Diver, Mech Jockey, Stealth Ops, Astro Scout), plus every other sci-fi helmet, free to print; your size stays when you change style. Add a reference picture behind the head from the front or side to match a design. Visor: full, eye, wraparound, V, split eyes, T, slit, open or closed, sized with sliders, with an optional separate lens; or draw your own visor with a finger, mouse or Pencil, or trace one from a picture (auto trace, with Simplify and Make both sides match). Details: ear pods, antennas, a top crest, chin and cheek vents, side lights and a brow camera in one tap, plus panel lines, light lines, ridge, edge, texture, emblem and rivets. Look: colours and a finish (paint, gloss, matte, PLA, PETG, silk, rainbow or two-tone silk, chrome, brushed metal, gunmetal, titanium, gold, carbon fibre), glowing or metal accents and a tinted lens, then Render a photo-style picture and save it as a PNG. Form, Sculpt, Cut & Join and Export work as in CosForge."],
        ["13 new tutorials", "Beginner: an LED push-light lamp with its own laser-cut acrylic name panel (made for the round 69 mm push lights sold at dollar stores), an LED strip lamp (10 mm strips), a hanging lamp, a holiday ornament, a stacking bin set and a planter with a saucer. Advanced: the same three LED lamps built with sketches and features (including a traced picture engraved in the acrylic), a key rack with hooks, ribs and keyhole slots, a shelf bracket with gussets and countersunk holes, woodworking jigs, and a drawer cabinet with dovetail rails, plates and clips."],
        ["Laser cutting files", "Export → Laser cut (SVG) or (DXF) turns flat parts (an acrylic panel, a sign, a stencil) into files for a laser cutter: outlines and holes as red cut lines, recesses on top (text, pictures) as black engraving."],
        ["Pattern features", "Advanced Pattern features now repeats ribs (gussets) and keyhole slots too."],
      ]),
      sec("New in version 2.9.8.7.3", [
        ["Jig Maker", "Workshop → Jig Maker makes woodworking jigs ready to print. There are six kinds. A miter box has saw kerfs at 90°, 45° (both ways) and 22.5°, sized to your stock and saw, with optional ears to screw it down. A self-centring dowel jig fits over the board, with guide holes for 6, 8 or 10 mm or inch dowels, spacing you choose and an end stop. A pocket-hole jig has 15° guides for 1/2 to 1-1/2 inch boards and tells you where to set the bit's depth collar. A try square has a ruled blade in mm or inches and a 45° shoulder. Angle templates come with a fence for setting saws and marking. A drill guide has labelled holes and a V groove for round stock. Dowel and pocket-hole guides can be sized for steel bushings. Double-click a jig to change it later."],
      ]),
      sec("New in version 2.9.8.7.2", [
        ["Box Maker dovetail fit", "When boxes join with dovetail rails, stacked or side by side, choose how they fit. Snug leaves a 0.15 mm gap around each rail: a firm push, very little wobble. Normal (0.25 mm) slides easily on most printers. Loose (0.4 mm) slides freely, for printers that run tight or for PETG. Plates in grooves follow the fit you choose, so they still fit with their own Plate fit."],
      ]),
      sec("New in version 2.9.8.7", [
        ["Rib tool", "Advanced Create has a Rib tool for reinforcing parts. Click where the rib starts and where it ends on a flat face. Straight ribs stiffen a floor or wall. Gussets are triangles that brace a corner, so start one against the wall. You set the height, thickness and count, plus the spacing for several side by side. Double-click it in the timeline to change it later."],
        ["Keyhole slot", "Advanced Create has a Keyhole slot tool for hanging parts on screws. Click a flat face (usually the back) where the screw head goes in. Each keyhole has a round head hole and a slot running up from it, with a hidden channel behind a lip that the screw head hooks behind. There are sizes for M3 / #6, M4 / #8 and M5 / #10 screws or custom sizes, the slot can point up, down, left or right, and you can place several at once."],
        ["Box Maker: plates on all four sides", "One click puts joining plates on every side: over the rails on top and the right, and in the grooves underneath and on the left. Click it again to remove them all."],
      ]),
      sec("New in version 2.9.8.6", [
        ["Box Maker plates in grooves", "Box Maker now offers both kinds of joining plate. Plates over rails have dovetail grooves and slide over the open rails, on top of cases side by side or up the right side of a stack. Plates in grooves are new: they have dovetail rails and slide into the open grooves, under two cases side by side (lifting them 2.4 mm) or up the left side of a stack. Both kinds slide on from the back, stop at the front, use the same snug Plate fit (Tight, Snug or Loose) and print flat."],
      ]),
      sec("New in version 2.9.8.5", [
        ["Box Maker rail plates", "A new Rail plates option joins boxes using their open dovetail rails. A plate with two dovetail grooves slides on from the back over a rail of each of two boxes and stops flush with the front. Choose On top (across the tops of cases side by side, when they stack with dovetails), On the side (up the right side of a stack, when boxes join side by side with dovetails), or Both. The grooves fit snugly by default, with about 0.12 mm around each rail, so a plate slides on with a firm push and stays put. Plate fit lets you pick Tight (0.08 mm) or Loose (0.2 mm) to suit your printer. The plates are separate parts that print flat, grooves up."],
      ]),
      sec("New in version 2.9.8.4", [
        ["Box Maker lock clips", "When boxes join with dovetail rails (stacked cases, or bins and cases side by side), turn on Lock clips. Small plates press onto the backs across each dovetail join, with a peg in each box, so the boxes can't slide apart along the rails when you grab one. The clips are made as separate parts that print flat with their pegs up. Pull a clip off to slide the boxes apart."],
      ]),
      sec("New in version 2.9.8.3", [
        ["Box Maker door pins", "The pin on top of a Box Maker door is 0.8 mm shorter, so the door is easier to snap into the case, and both door pins have rounded tips."],
        ["3D-print filament appearances", "Appearance has a new 3D-print filament group: PLA, PLA matte, PETG, PETG translucent, TPU (flexible) and Silk PLA. Silk rainbow shows the colors running up the part in bands, repeating 1 to 4 times. Silk two-tone gradient fades from a bottom color to a top color that you pick. Like all appearances, these only change how parts look on screen and in rendered pictures."],
      ]),
      sec("New in version 2.9.8.2", [
        ["Seasonal & holiday textures", "The Texture tool has four new groups with 50 picture textures: Seasons (snowflakes, fall leaves, acorns, suns, spring flowers, rain, beach), Holidays (snowmen, Christmas trees, nutcrackers, candy canes, ornaments, gingerbread people, holly, reindeer, jack-o'-lanterns, ghosts, bats, spider webs, turkeys, Valentine hearts, Easter eggs and bunnies, shamrocks, fireworks, dreidels), Celebrations (birthday cakes, balloons, gifts, confetti, anniversary rings and hearts, graduation caps, baby) and Animals (squirrels, chipmunks, rabbits, birds, owls, deer, butterflies, fish, cats, paw prints, woodland mix). The pictures stand up from the surface and repeat seamlessly; use Tile size to make them bigger or smaller, Depth to set how far they stand up, and Engrave to cut them in instead."],
      ]),
      sec("New in version 2.9.8.1", [
        ["Box Maker door catch:", "small round bumps on the case beside the door's free edge hold the door shut, so it doesn't swing open by itself: it clicks closed and needs a little pull to open. Pick None, Light or Firm."],
        ["Fixed:", "the door stop strips added in 2.9.8 were being cut away with the inside of the case, so they weren't really there; they are now."],
      ]),
      sec("New in version 2.9.8", [
        ["Box Maker grids:", "set how many across as well as how many high, to build a grid of bins or cases (up to 8 × 8). Side by side they join with dovetail rails on the right side that slide into grooves in the next one's left side from the front and stop flush, or with pegs, or not at all. Each one is named by its place in the grid (A1, B2…)."],
        ["Doors open outwards only:", "a stop strip runs just behind the door along the case floor, ceiling and far side, so the door can't swing back into the box."],
      ]),
      sec("New in version 2.9.7.1", [
        ["Box Maker doors:", "pick the door's pull: a knob, a finger hole through the door, or a bar. The back of the door is now completely flat (the knob no longer pokes out the back, and the hinge pins are no thicker than the door), so it prints lying on its back; Laid out to print lays it that way."],
      ]),
      sec("New in version 2.9.7", [
        ["Box Maker fixes:", "placing a set no longer climbs onto its own drawers and cases and tips over; typing a size waits until you pause before rebuilding (no more flashing \"too small\" errors); the panel keeps your place when it redraws; making a set smaller (fewer cases, no lid, another style) now really removes the extra parts."],
        ["Box Maker sets in Beginner:", "a click picks the whole set (cases, drawers, bins, doors and lid) so it moves and deletes as one, the side panel shows it as one set with Edit in Box Maker (instead of a Group button that would have merged it), and double-clicking it opens the Box Maker to change it."],
      ]),
      sec("New in version 2.9.6", [
        ["Beginner toolbar:", "Neon Sign and Box Maker are on the Beginner toolbar now, in place of Chip Carve, Lathe and Stained Glass. Those three are still in Advanced (Design ribbon → Workshop, and the Simulate tab), and the Spinning top lathe tutorial has moved to the Advanced tutorials."],
      ]),
      sec("New in version 2.9.5", [
        ["Bin & Box Maker styles:", "besides open bins, make a case with a drawer (with compartments and a bar, knob or finger-notch pull), a case with a tilt-out bin that tips forward on two pins and stops at about 30°, or a case with a door that swings on pins top and bottom (hinged left or right)."],
        ["Stacking:", "make up to 8 units stacked one on another. Cases interlock with dovetail rails that slide into grooves under the case above and stop flush, or with pegs; open bins lock with a rim and foot. Show them assembled or laid out to print. Each case and each drawer, bin or door is its own body, and double-clicking any of them opens the maker again."],
      ]),
      sec("New in version 2.9.4", [
        ["Architect, Show:", "a menu next to See-through (or the A key) picks how the house is shown: this level with the others faded (as before), the whole house solid with nothing see-through, or cut away above this level, with no roof and no floors above, so you look down into the rooms."],
        ["Staging camera (C):", "stand inside the house at eye height. Drag to look around, walk with W A S D or the arrow keys (or the on-screen pad on a tablet), step with the wheel or a pinch, and double-click a floor to walk there. The level menu takes you up or down a floor. Pick a lens (extra wide to close) and an eye height (child, seated, standing, tall)."],
        ["Photos of the inside:", "Take photo (or Space) renders the view at the size you pick (this window, HD, 4K, square or portrait) without the grid or handles; photos collect in the panel to save as PNG pictures, one at a time or all at once."],
      ]),
      sec("New in version 2.9.3", [
        ["Neon Sign Builder projects:", "Save project keeps the whole sign (words, shapes, traced pictures, tubes, backing, printer and light show) in a file you can Open again; New starts fresh. Your last sign also comes back by itself the next time you open the builder in the same browser."],
        ["Undo, redo, cut, copy, paste and delete:", "buttons at the top and the usual shortcuts: Ctrl/⌘ Z, Ctrl/⌘ Shift Z or Ctrl Y, Ctrl/⌘ X, C, V, D (duplicate), S (save), O (open), Delete, and the arrow keys to nudge a part (Shift for 10 mm)."],
        ["Light show fix:", "the builder no longer freezes with Strobe (or other patterns) running: the glow is drawn in a few pieces instead of three per tube, at about 30 frames a second, and a steady sign isn't redrawn at all. Strobe now flashes at most 3 times a second, a safer rate for people sensitive to flashing light."],
      ]),
      sec("New in version 2.9.2", [
        ["Greenhouses (Architect → Furniture → Greenhouses):", "glass greenhouses 8' × 10' and 12' × 16', a hoop house, a Victorian conservatory, a lean-to that backs up to a wall and a cold frame, each with benches and plants inside, plus potting benches, seedling shelves, raised beds, a lemon tree, orchids, hanging baskets, a rain barrel, a wheelbarrow and a compost bin."],
        ["Luxury:", "a four-poster canopy bed, Chesterfield sofas, a chaise, crystal chandeliers, a white concert grand, a marble fireplace, a stone tub, a gold rain shower, a waterfall marble island, a pro range, a wine wall and wine fridge, a library wall with a ladder, home theater seats, a sauna, a pool, a fountain, a statue and gold mirrors. Finishes adds luxury picks (marble, black marble, chevron parquet, travertine, cut stone, mosaic, fluted, coffered, wainscot, walnut, copper and gold) and an All floors button."],
        ["Food & table:", "26 small things (place settings, pizza, a birthday cake, a turkey, sushi, a cheese board, wine and more) that sit on top of whatever table, counter or shelf you put them on, and move with the table when it moves."],
        ["People:", "men, women, children and a toddler standing, walking, waving and sitting, an older man with a cane and a person in a wheelchair, with a range of skin tones."],
      ]),
      sec("New in version 2.9.1", [
        ["Neon Sign Builder:", "Advanced → Simulate → Neon Sign Builder opens in its own window with a neon theme. Type words (the Neon '80s script and 11 more fonts, centre-line tubes or outlines, several lines), add shapes (hearts, stars, lightning, palm trees, cocktails and more) or trace an image."],
        ["Shells for LED strips:", "each line becomes a rounded, glass-tube-like shell sized for the LED strip you pick (neon flex 6 × 12 or 8 × 16, COB 5 or 8 mm, RGB 10 mm or RGBW 12 mm, or your own), with a snap-fit ridge and a warning where a bend is too tight for the strip."],
        ["Backing that the shells snap into:", "follows the design like acrylic, or a rounded rectangle, circle, oval, pill, arch, hexagon, cloud, speech bubble or a shape from your design, with grooves for the shells, wire holes and hanging holes."],
        ["Bigger than the bed:", "pick your printer: a big sign is cut into pieces that each fit, with dovetail joints in the backing. Export the shells and backing as STL or 3MF, all at once or piece by piece."],
        ["Light show:", "turn the sign on in a dark room: any colour or RGB, steady, breathe, blink, old neon flicker, chase, one at a time, writes itself on, strobe, rainbow and colour wave."],
      ]),
      sec("New in version 2.9.0", [
        ["Stairs and steps:", "Architect → Stairs (K): straight, L-shaped with a landing, U-shaped (switchback), spiral, grand and outdoor steps, with or without a railing. They climb to the level above and cut its floor for you; Q turns them."],
        ["Floor openings:", "Architect → Floor hole (H): drag across the floor of the 2nd or 3rd floor (or any level) to cut an opening: a stairwell or a two-storey hall. Floors with openings go to Beginner and Advanced with the holes cut."],
        ["Railings:", "Architect → Railing (J): wood or black metal balusters, glass panels, cable rail, modern bars, colonial spindles, wrought iron or a pipe handrail, at 36\" or 42\". Stairs and porches use the same styles."],
        ["Porches:", "Architect → Porch (Y): drag a porch beside the house. It gets a deck, posts (square, round columns, craftsman, slim metal or log), beams, a railing, steps down at the front and its own roof (shed, gable, hip or flat) that is separate from the house's roof."],
        ["Arched doors:", "arched interior, front and double doors and arched openings (4' and 8') with round-topped frames and leaves, in Architect and in the Floor Planner."],
        ["Floor Planner:", "a third floor; floor openings; L-shaped, U-shaped and spiral stairs and outdoor steps; a Railings and a Porches catalog; arched doors and round archways; all of these go across to Architect, Beginner and Advanced. Its side panels can be dragged anywhere (Move …) and docked again."],
        ["Movable panels:", "drag the Architect panel by its title bar (or its ⠿ grip, or the arrow keys on the grip) to anywhere over the view; double-click the title bar (or Home) puts it back."],
      ]),
      sec("New in version 2.8.2.9", [
        ["Floor Planner houses everywhere:", "in the Floor Planner, 🏠 Use this house in ▾ (top right, and under the 3D view) takes the house into Architect, Beginner or Advanced. Every floor becomes a level, the room outlines become walls (shared walls become one), doors, windows and openings are cut into their walls, furniture becomes the matching piece from Architect's catalog, and the roof goes over the top floor, with roofs of their own on rooms that stick out below it."],
        ["Architect, Beginner or Advanced:", "in Architect the house is ready to edit, furnish, landscape or flood-test. Beginner and Advanced get it as shapes (walls, doors, window frames, floors and roofs on each level), scaled to fit the build plate, and it stays in Architect with its furniture. Sending again replaces the house in Architect (after asking); Undo brings the old one back."],
      ]),
      sec("New in version 2.8.2.8", [
        ["No more jumping:", "adding or removing an animal (or picking a region) no longer sends the Architect panel back to the top. The panel, and the animal list in it, stay where you scrolled to, and the button you pressed keeps the focus. The same goes for every other Architect panel that redraws itself."],
      ]),
      sec("New in version 2.8.2.7", [
        ["Animals from around the world:", "Landscape → Animals now has 94 animals in eight regions: Pets & farm, North America, Tropical rainforest, African savanna, Asia, Europe, Australia, and Arctic & Antarctic. Each region lists its animals, birds, water animals and fish, and the region tabs show how many are in the yard."],
        ["New animals:", "horses, cows, sheep, goats, pigs and chickens; black bears, moose, coyotes, skunks, bald eagles and hummingbirds; toucans, macaws, parrots, spider monkeys, jaguars, sloths, capybaras, tapirs, dart frogs, iguanas and piranhas; lions, cheetahs, elephants, giraffes, zebras, wildebeest, hippos, warthogs, meerkats, ostriches, flamingos, crocodiles and tilapia; giant and red pandas, tigers, snow monkeys, peacocks, cranes, mandarin ducks and koi; red deer, hedgehogs, badgers, wild boar, wolves, European robins, storks and trout; kangaroos, koalas, wombats, platypuses, dingoes, kookaburras, cockatoos, emus and barramundi; polar bears, arctic foxes, reindeer, emperor penguins, snowy owls, seals and arctic char."],
        ["How they live:", "elephants and giraffes eat leaves from the trees, pandas eat bamboo, koalas and sloths stay up in the trees, monkeys and red pandas climb onto the roof, flamingos, storks and cranes wade in the shallows, hummingbirds drink from flowers, eagles catch fish, and the hunters (lions, tigers, wolves, dingoes…) stalk the animals that run from them. The Ohio backyard mix button is gone: add the animals you want from each region."],
      ]),
      sec("New in version 2.8.2.6", [
        ["Full color (CMYK) printing:", "in the 3D Print Sim, Full color (CMYK) mixes any color from cyan, magenta, yellow, black and white filament (4, 6 or 8 layers to a mix): the walls change ink layer by layer and the skins line by line, so each body comes out as its own color. It shows each body's mix, the filament changes and the grams purged, and the G-code changes tools to match."],
        ["Animals in Architect:", "Landscape → Animals: pets (a cat and a dog) and Ohio wildlife (white-tailed deer, cottontails, chipmunks, gray and fox squirrels, red fox, raccoon, groundhog, opossum, cardinals, blue jays, robins, goldfinches, mourning doves, a woodpecker and a red-tailed hawk), plus mallards, Canada geese, bullfrogs, box turtles and fish (largemouth bass, bluegill, catfish and yellow perch) in the ponds. They walk over the hills, stop to eat grass and plants, climb trees and the house, fly from perch to perch and run from the dog and the fox. Real size, or ×2 and ×3 to spot them."],
        ["Roofs keep the rain out:", "the flood test now checks the roof. Rain falls straight into a house with no roof, or where the roof doesn't reach over the walls or a level has none of its own, and a pitched roof flatter than 2 in 12 leaks; the water shows on the floor. Fix it puts a roof over the whole house."],
      ]),
      sec("New in version 2.8.2.5", [
        ["Action figures in Chisel:", "under Action figures, pick Hero, Heroine, Kid, Chibi, Robot, Alien or Mannequin, set the height, build, head size, shoulders and arm and leg length, and get a figure of 15 parts joined by 14 snap-fit ball joints (neck, shoulders, elbows, wrists, waist, hips, knees and ankles). Each part is its own sculpt to shape and paint."],
        ["Joints that print:", "every ball sits in a socket a little bigger than it (Tight 0.1, Standard 0.15 or Loose 0.25 mm), behind a mouth narrower than the ball so it snaps in and holds a pose, and the parts never touch at rest. Lay out to print puts the parts side by side on the floor; figure parts keep their full detail in the design and in exported files."],
        ["Ball joint kit:", "a ball on a peg, a housing and a socket cutter, to join parts you sculpt yourself (with Combine → Join and Subtract)."],
        ["12 Chisel tutorials:", "Tutorials now has a Chisel tab: pebble pet, monster head, snowman, mountain, cat, alien, an animated dog, a bird, a planet, and three for action figures (a first figure, a custom one, and one jointed from scratch). Show me points at the tools inside Chisel."],
      ]),
      sec("New in version 2.8.2.4", [
        ["Gears:", "Advanced → Insert → Gears (also in Workshop and Simulate): accurate involute spur gears, gear pairs, ring gears with a pinion, rack and pinion, and planetary sets (sun, planets and ring), in module sizes 0.8-3 with any number of teeth, 14.5°, 20° or 25° pressure angle, round, D-shaft, hex or keyway bores, hubs and lightening holes. Backlash for printing is built in."],
        ["Gears move:", "each gear gets a joint linked to its neighbour by the tooth ratio, so Simulate → Motion study turns the whole train (and slides the rack) from any one gear, and checks the teeth for collisions."],
        ["Folders in the Browser:", "+ Folder puts the selected bodies in a folder. Drag bodies onto a folder (or out of it), drag a folder into another folder, open and close it, double-click to rename, hide or show it all at once, and click it to select everything in it. Ctrl+G groups the picked bodies in a group folder (picked together in the view); Ctrl+Shift+G ungroups."],
        ["Copy and place sketches:", "select a sketch in the Browser, Ctrl+C then Ctrl+V (or Copy & place…), and click any flat face, plane or the ground to put a copy there, turned by Spin. Place as many as you like."],
      ]),
      sec("New in version 2.8.2.3", [
        ["Furniture in Architect:", "a new Furniture tool (U) with over 200 things to place in the rooms: sofas, beds, dressers and desks, kitchen cabinets, sinks, ranges and fridges, toilets, vanities, tubs and showers, washers and dryers, lamps, rugs, plants, outdoor and garage things, stairs and more, in 15 groups with a search box. Everything in the Floor Planner's catalog is there at the same sizes."],
        ["It finds the wall:", "beds, sofas, cabinets, toilets, tubs and other things that stand against a wall turn and back up to the nearest wall by themselves (hold Shift to put one anywhere). Q turns a piece, arrow keys nudge it, and each piece can be recoloured, duplicated or deleted."],
        ["Furniture on the plan and in the print:", "the Floor plan drawing (PDF, SVG, DXF) draws the furniture from above, and Export puts it in the 3MF, OBJ or STL with the house and landscape."],
      ]),
      sec("New in version 2.8.2.2", [
        ["Clearance picks bodies:", "click or tap bodies while Clearance is open to choose which ones to check (again to drop one), drag a box around several, or click them in the Browser. The chosen bodies stay highlighted."],
        ["Safari:", "the downloaded app also opens in older Safari on iPad and Mac (before 16.4). Built shapes saved in a project file or remembered by the browser are found again in any browser, Safari and Chrome alike."],
        ["Tablet & Pencil mode:", "turn it on from the Customize menu under Device, or the Tablet & Pencil mode button in About."], // jumpstart-3d: Customize replaces the theme icon
        ["Slow bodies show sooner:", "while a very slow body builds (many curved cuts or offset curved faces), it is shown see-through as it was a step or two earlier, usually within seconds, and the finished shape takes its place when it is ready. Save once it has built: the saved file carries the built shape, so it opens in seconds on any computer or iPad."],
      ]),
      sec("New in version 2.8.2.1", [
        ["Tablet & Pencil mode:", "for iPad and other tablets, in the Customize menu under Device. The Apple Pencil works like a precise mouse: tap to pick, draw sketch lines, drag handles and selection boxes, and on iPads with pencil hover, shapes light up as the pencil comes near. Fingers move the view: one finger orbits, two pan and pinch to zoom, and a tap still picks; a hand resting on the screen while you draw is ignored. A two-finger tap undoes, a three-finger tap redoes and a long press opens the right-click menu. Keys on the left of the view stand in for a keyboard: Undo, Redo, Shift (the next pick adds to the selection; tap twice to keep it on), Delete, Esc, OK and Fit. It uses the Tablet layout with bigger buttons, and turning it off brings back your layout. Tablets suggest it the first time."], // jumpstart-3d: Customize replaces the theme icon
      ]),
      sec("New in version 2.8.2.0", [
        ["Step through the timeline:", "the Advanced timeline has ⏮ ◀ ▶ ▶ ⏭ buttons. Step back and forward to see the design as it was after any step (later steps are dimmed and the current one is outlined), click a step to jump to it, or press Play to watch the design being built step by step. Only the view changes: your design isn't touched, and opening a tool or exporting goes back to the finished design."],
        ["Slow bodies no longer stop:", "a body with many curved cuts or offset curved faces builds in the background with no time limit (a slower computer just takes longer), and you can keep working meanwhile. Stop and Why so slow? appear in the status bar while it builds, and About → Slow bodies has tips for making such bodies quicker."],
      ]),
      sec("New in version 2.8.1.9", [
        ["Designs open faster:", "a body with several cuts in a row has them all cut in one step instead of one after another (the spiral fidget cone's five spiral cuts: 30 s down to 15 s). A body that took a while to build is remembered in this browser, so the design opens in about a second the next time, and a saved project file carries the built shape of slow bodies (10 s or more), so it opens quickly on any computer. While a slow body builds, the bottom bar shows its name and how long it has taken. Bodies with many offset curved faces get enough time to finish instead of stopping with \"stalled the geometry engine\"."],
        ["Ribbon:", "Offset face and Clearance are in Advanced Modify (Q still opens Offset face). Chip Carving and the Lathe are in the Workshop menu at the right end of the Design ribbon."],
      ]),
      sec("New in version 2.8.1.8", [
        ["Clearance:", "a quick tool for parts that move (Advanced Modify → Clearance). It finds every pair of bodies that touch or overlap (a wheel on its axle, a pin in a hinge, a ball in its socket, a lid in its box) and cuts a small gap into one of each pair, so they print loose instead of fused. Choose Snug (0.2 mm), Normal (0.3 mm) or Loose (0.5 mm), or type your own; untick pairs that should stay joined, and pick which part gets the gap (the bigger one by default). Each gap is a feature in the timeline that you can edit or delete."],
        ["Offset face on a whole body:", "drag a box around a body to pick every face at once. The whole body then grows or shrinks by the distance, with rounded outside corners when it grows, and holes shrink or grow to match. Click faces as before to offset only some of them."],
      ]),
      sec("New in version 2.8.1.7", [
        ["Smoother, more accurate STL and 3MF files:", "exports used to reuse the light mesh drawn on screen, so curves came out as visible flat facets in the slicer. Each body is now meshed again from its exact shape just for the file. Choose the quality in Open/Export: Standard (within 0.05 mm, smaller files), Fine (within 0.02 mm, the default) or Extra fine (within 0.008 mm, largest files). Curves follow the true shape about three times more closely, the files stay closed (watertight) for slicers, and textures are still applied. STEP files are exact, as before."],
      ]),
      sec("New in version 2.8.1.6", [
        ["10 bigger tutorials:", "for Advanced mode, each making two or more parts with many tools, about 18-28 minutes. Advanced: Birdhouse with a lift-off roof, Round keepsake box (split into box and lid), Headphone stand with a cable clip, Fidget cone with spinning rings, Robot with plug-in arms. Expert: Link bracelet that prints already linked, Toy car with spinning wheels, Electronics case with a screw-on lid, Chess king and queen, Spiral fidget cone that spins on a base."],
        ["Pattern → Features:", "any face made by a revolve or a sweep (twisted ones too) can now be clicked to pick that feature, like in Fusion 360, and the feature's real outline is highlighted. Twisted sweeps along a straight line are built as exact helical sweeps: much faster, so a circular pattern of spiral cuts (a spiral cone) builds in seconds instead of minutes, and bodies with several curved cuts get more time before the engine gives up."],
        ["Revolve:", "points typed a hair off the axis (from rounded lengths and angles) are put onto the axis, so the outline revolves instead of failing."],
      ]),
      sec("New in version 2.8.1.5", [
        ["3D Sketch lines:", "a long hand-drawn line now always becomes a round tube that follows what you drew. Before, the geometry engine could turn some lines into a flat, twisting band with fins or lumps; each tube is now checked against the line, tight hooks are smoothed only where they are, and a tube built straight from the line is used if the engine's is off."],
        ["Pattern on a path:", "Put the object on the path (on when the object is away from the path) moves it to the nearer end of the path, and the copies run along the whole line, like beads on a string. Go the other way starts from the far end. Turn it off to keep the object where it is, with every copy the same distance from the path."],
      ]),
      sec("New in version 2.8.1.4", [
        ["Layouts:", "five ways to arrange the tools, in the Customize menu under Layout: Default (tools across the top), Big buttons (bigger buttons with names), Clean (a slim column of icons on the left; hover for names), Classic CAD (a labelled tool palette down the right side) and Tablet (big tools along the bottom, near your thumbs). Every tool is in every layout, and the choice is remembered on this computer."], // jumpstart-3d: his "Simplified" layout reads "Big buttons" in our build
        ["Save downloads a file:", "Save (or Ctrl+S) now also downloads the project file (.json) to your Downloads, so work isn't lost when a Chromebook clears the browser at sign-out. Open it again with Open/Export → Open a project file. Turn it off in Open/Export → Download a file on every Save. The Floor Planner's 💾 Save also downloads its plan file (turn it off in 📂 My plans)."],
        ["Pinned Constraints:", "while sketching in Advanced, Pin (next to Constraints on the toolbar) puts every constraint button on the workspace as a small palette. Drag it by its title bar to wherever you like, switch between names and icons only (⤡), and ✕ to put it away. It stays pinned, where you left it, for your next sketches."],
      ]),
      sec("New in version 2.8.1.3", [
        ["Floor Planner tutorials:", "ten step-by-step projects built into the Floor Planner itself (🎓 Tutorials in its top bar, so they also work when it's opened in its own tab), in the same style as the JumpStart 3D tutorials: your first room, a small apartment, L-shapes and curved walls, a furnished bedroom, kitchen and dining, outside the house, a 3D walk-through, a two-story house, a small shop and the classroom Be an Architect job. Show me points at the button to use, steps tick themselves off, and the checklist shows your progress. Its animated tour is still there as Quick tour."],
        ["Saving in the Floor Planner:", "💾 Save (or Ctrl+S) saves the whole plan (every floor, room, item, finish and the roof) in one click: the first time you name it Last name, First name, Plan name. 📂 My plans opens, copies and deletes saved plans, saves a plan to a file to take to another computer, and opens one again. The planner also keeps your last plan by itself and offers to continue it next time."],
        ["3D Print Sim objects:", "arrange the plate like Orca Slicer. Click an object on the plate (or its name under Objects) to pick it, Shift-click to pick more, and drag it to move it. Turn it by any angle around X, Y or Z, lay it on a face, scale it (type a % or use ½× / 2×) and make copies (Duplicate, as many as you like, each set in a free spot). Arrange packs everything neatly; Reset undoes it all. These changes live only in the sim: your bodies are never moved, scaled or copied in the design. The slicing, layers, times, filament and G-code use the plate as you set it."],
        ["Advanced ribbon:", "Design has a Workshop group at the right end with Fasteners, Chip Carving and Lathe. Stained Glass is on the Simulate tab."],
      ]),
      sec("New in version 2.8.1.2", [
        ["Floor Planner:", "Architect has a Floor Planner (right end of its toolbar) that opens in its own window. It's the Blueprint Floorplanner: sketch rooms on graph paper (1 block = 1 ft) with rectangles, lines and arcs; see every side's length and each room's square feet; add doors, windows, stairs and openings; furnish and finish rooms in Design 2D (furniture, rugs, floors, wall treatments, exterior brick, stone and siding, roofs, porches, dormers, outdoor items, business and garage items, custom signs); add a second floor or a basement; walk through it in Real Space 3D; and download the plan as PNG, JPEG or PDF. Education mode adds a calculator and client jobs. Its own 3D engine is built in, so it works offline."],
      ]),
      sec("New in version 2.8.1.1", [
        ["3D Print Sim times:", "print times are now worked out the way Orca Slicer does it. Every move is timed with the printer's speeds and accelerations from Orca's own 0.20 mm profiles (Bambu Lab, Creality K1 and K2, Ender-3, Prusa MK4S, CORE One and MINI, Elegoo, Flashforge, Snapmaker U1, Voron), and corners slow down by the printer's jerk or square corner velocity. Travel moves are timed too, and short layers slow down so they can cool. The old estimate was nearly twice too long. The saved G-code now carries the same speeds and per-feature accelerations (M204), skips needless retractions inside infill, and spaces top and bottom skins one line apart so they come out solid."],
        ["Fonts:", "42 more fonts for the Text tools, in groups: bold sans, rounded, serif and slab, script and handwriting, fun and cartoon, tech and games, stencil, and old style (Old English, Wild West, typewriter…). All are open-licence fonts, credited in About."],
        ["Quick Hinge:", "add a hinge in a few clicks, without FlexiGen (Advanced → Create → Advanced Create, Insert, Simulate → Makers, or Beginner's Hinge button). Choose print-in-place (prints already assembled), a pin hinge (1.75 mm filament, an M2 or M3 screw, or a printed pin) or a living hinge, with size presets, knuckles, clearance and screw holes. Lay it on any face, spin it, then Join a leaf to your part."],
        ["Architect:", "opens in feet and inches (switch to metric there and it remembers). While drawing a wall, a box by the cursor shows its length and angle. Start typing to change them (12 = 12 ft, 12 6 = 12' 6\"), press Tab for the angle and Enter to place it. Rooms, floors and roofs take a width and depth the same way."],
        ["Beginner:", "CosForge, Chip Carve and Lathe moved to the right end of the toolbar, next to Stained Glass."],
        // jumpstart-3d: the community single file is not stored compressed (his standalone.py change is not ported), so his "Smaller file" note is left out
      ]),
      sec("New in version 2.7.10", [
        ["CosForge:", "two new themes of detailed, original costume templates: Space Opera (a full Galactic Trooper suit with vents and joints, plus a bounty hunter helmet, chest, shoulder and gauntlet, a starfighter pilot helmet and life-support vest, a dark knight lord helmet, breath mask, chest armor and gauntlets, a forest scout helmet, protocol droid head and torso plating, and a hard-light shield) and Superhero Armor (a full Reactor powered-armor suit with glowing core, plus a shield hero helmet, chest and star shield, thunder god helm, cuirass and bracers, panther suit mask, chest and gauntlets, heavy armor helmet, chest and shoulders, and a valkyrie winged helm and circlet). Inspired by film and comic styles; no film or comic designs are copied."],
        ["Square mission lamp:", "a new Stained Glass shade: a four-sided, craftsman-style shade with a square tapered column base. Its Mission design pattern gives tall cream strips, an amber top band and diamond, and a lower band of green stripes, orange chevrons, amber diamonds and a green X on each side. It works with the snap-fit kit, painting, the other piece patterns and all the exports."],
        ["Bulb fittings:", "Stained Glass lamps can take real lamp hardware. Pick an E26 medium socket (the standard North American bulb), E27, E12 candelabra, or a harp or 1/8 IPS / M10 lamp rod, and a fitter plate is made for it: a collar sized for the socket's shade ring (40.5 mm for E26, adjustable), with spokes out to a ring on the shade's rim. Put it at the top (a spider, to hang the shade or set it on a harp or rod) or at the bottom (the socket stands on the base and the bulb points up). The lamp base gets a 10.5 mm hole down the middle for the rod and cord, and the view shows where the socket and bulb go. The fitter exports with the other parts."],
        ["Stained Glass:", "its button now sits at the far right of the ribbons (Design and Simulate) and of Beginner's toolbar."],
      ]),
      sec("New in version 2.7.9", [
        ["Stained Glass Studio:", "a new studio in its own window (Advanced's Create group and Simulate → Makers, Beginner's toolbar and Chisel). Turn the selected object into a glass statue, or make a Tiffany-style lamp from a dome, cone, bell, tulip, lantern, globe or vase shade (with a lamp base). Cut it into Tiffany pieces, panels, diamonds, bricks or rings; set the glass thickness (thinner lets more light through), the frame width and thickness, and the frame look (lead, copper foil, brass, black, silver); paint the pieces with glass colours or whole palettes; see it lit from inside, cathedral or opalescent."],
        ["Picture to stained glass:", "open a PNG, JPG or SVG picture: it is reduced to a few glass colours, its dark outlines become the lead lines, and big areas are cut into simple pieces a glass cutter could make. Make a flat panel (rectangle, circle or oval, arch, or the picture's own outline) or wrap the picture around a lamp shade."],
        ["Snap-fit stained glass kits:", "the frame prints as one part with a ledge under the glass and a divider between the pieces; every glass piece prints on its own, in any colour, and clicks into its own opening under small snap bumps (with a fit clearance you set). Export every part as its own STL (with a numbered piece map), one STL per colour, 3MF with every part coloured, or OBJ, or add it to the design."],
        ["3D Print Sim exports G-code:", "set the printer's G-code style (Marlin, Klipper, Prusa or Bambu Lab), nozzle and bed temperature, fan, speed (Silent to Ludicrous), skirt, brim, retraction and Z hop, then Export G-code: a real .gcode file with the walls, infill, skins, supports, travel moves, cooling, progress and the feature comments Orca Slicer uses, ready to copy to the printer's SD card or USB stick or send with its app."],
        ["Picture on a face:", "Insert → Image on a face: click a flat face of a body and the picture is put on it, sized to fit, ready to trace by hand or with Auto trace (tick Auto trace it after placing), then extrude, emboss or cut."],
        ["Architect windows:", "33 more windows: colonial, double hung, farmhouse, craftsman, prairie and diamond grilles, awning, hopper, clerestory, floor-to-ceiling, triple and double casements, glass block, arch-top, half-round, Palladian, octagon and porthole, and 14 stained glass windows (rose, gothic arch with tracery, church lancet, wheel, Tiffany floral, leaded diamonds, prairie, sunburst, art deco, mosaic, porthole, octagon, Victorian transom, entry sidelight). They send to Beginner and Advanced with their frames, muntins and lead."],
        ["CosForge:", "four new traditional themes with full suits of armor and detailed helmets: Medieval Plate (close helm, great helm, bascinet, sallet, barbute, armet with plume, and every plate down to the sabatons), Roman Legion, Ancient Greek and Norse."],
        ["Fasteners:", "now also in Advanced Create (Advanced Create → Fasteners)."],
      ]),
      sec("New in version 2.7.8", [
        ["Sketch inside a body:", "when a sketch plane runs through a body (a sketch on an offset plane inside a box, say), the part of the bodies between you and the plane is sliced away, like Fusion 360's Slice, so the sketch can be seen and drawn on. It stays on while you Extrude from the sketch (the view isn't changed back), and the Slice checkbox in the Sketch palette turns it on or off. A circle extruded inside a body now joins that body instead of being lost inside it."],
        ["Sketches tidy themselves:", "a sketch used by a feature (also a sketch you showed again to use once more) is hidden once the feature is made, and while you edit a sketch, other sketches on the same plane are not drawn on top of it."],
        ["Sweep like Fusion 360:", "the path can be sketch curves, a 3D Sketch line or body edges (picked one by one, joined end to end); an optional Guide rail turns the profile to follow a second curve and, with Scale on, grows or shrinks it to keep touching the rail; the path and rail sketches stay visible while you pick."],
        ["Joining many bodies:", "Combine (Join) and patterns fuse many bodies in one go and check the result, so a ring of 64 ribs joined to a hollow planter no longer disappears (a piece that can't be fused is kept rather than lost)."],
        ["Fasteners library:", "Insert → Fasteners (and Simulate → Makers): hex bolts, socket head, button head, flat head and set screws, wood screws, threaded rod, hex, nylon lock and square nuts, flat and split washers, heat-set inserts and dowel pins, in metric (M2 to M20) and inch (#4 to 1/2\") sizes and standard lengths, with optional modeled threads. Point at a round hole to drop the part into it, lined up; the panel shows the clearance and tap drill sizes. Double-click it later to change it."],
        ["Bin & Box Maker:", "Simulate → Makers: small part bins and organisers with a grid of square, round or hex compartments, walls, floor, corner radius, finger scoops, label lips, a stackable foot and a lid with fit clearance. Double-click the bin later to change it."],
        ["Pattern on a 3D line:", "Pattern on path can follow a 3D Sketch line, with the copies turning to follow it, and can hide the line afterwards."],
        ["Architect plants:", "51 more trees, shrubs, flowers, garden pieces and rocks for the landscape (magnolia, jacaranda, ginkgo, olive, Japanese maple, giant redwood, cedar, poplar, acacia, baobab, coconut and date palms, bamboo, citrus trees, topiary, lilac, holly, sunflowers, poppies, a vegetable bed, corn, pumpkins, bonsai, a bird bath, logs, stumps and more), with a new Garden group."],
        ["CosForge:", "a new Military theme (combat and pilot helmets, field respirator, plate carrier, duty belt, guards, pads and boots: protective gear only) and 16 more Sci-Fi parts (helmets, exo-suit armor, hover pack, holo bracer, grav boots and a hard-light shield). CosForge has no firearms or other weapons."],
      ]),
      sec("New in version 2.7.7", [
        ["Shell for any shape:", "Shell and Hollow now work on complex shapes: shapes with holes through them, branches and bosses, joined shapes, free-form and organic bodies, tori, and curved openings (open a round side, not just a flat end). When the exact offset can't make the wall, a new distance-field method builds it from the distance to the kept faces, so it works on any closed shape; flat and round shapes keep their own surface exact. It takes a few seconds."],
        ["Shell options:", "pick opening faces on several shapes at once (each gets its own shell); Hollow can add 1, 2 or 4 drain holes through the bottom (for resin and powder printing) with the size you set; and Method (Auto, Exact offset, Slices, or Any shape with Normal or Fine detail) lets you choose how the wall is made. Auto tries them in turn."],
      ]),
      sec("New in version 2.7.6", [
        ["Shell on lofts:", "Shell and Hollow now work on lofted shapes that the offset engine couldn't handle, such as a loft from a hexagon on one plane to a circle on an offset plane. When a shape has free-form sides, the wall is built from slices across the shape (each slice's outline is offset in its own plane and the slices are lofted back together), with Inside, Outside or Both and openings on flat ends. It is also much quicker to give an answer."],
        ["Tangent chain fix:", "Shell's Tangent chain no longer takes every face of a curved (lofted) body: curved faces' directions were compared wrongly, which also hid some real edges between curved faces in the view."],
      ]),
      sec("New in version 2.7.5", [
        ["Chip Carving:", "a new woodcraft simulator (Simulate → Woodcraft, Advanced's Create group, Beginner's toolbar and Chisel). Carve a board, a round plate, a log or a shape from your design, in basswood, butternut, white pine, mahogany, cherry, black walnut, hard maple or red oak (harder woods cut less deep). Knives: corner chips (three-corner, four-corner and diamond) that pop out as real chips, V-cut lines, curved sweeps with a stop cut, and a stab knife; plus a pencil and eraser for layout lines, layout guides (square or triangle grid, rosette, border band) and a sanding block. A pen's pressure sets how deep each cut goes and its tilt the blade angle; with a mouse or finger the Pressure slider does. Fingers can carve or, once a pen is used, move the view. A raking light shows the facets. Add the carving to your design or export STL, 3MF or OBJ."],
        ["Roland MDX-50:", "CAM Studio has Roland MDX-50 profiles (with the 5-tool changer, and with the ZCL-50A rotary axis) and a Roland NC code post processor for MDX-series mills."],
      ]),
      sec("New in version 2.7.4", [
        ["Sketch line style:", "choose how thick sketch lines are (Hairline, Thin, Medium, Thick or Extra thick) and their colour (the theme's own colour, or black, white, blue, red, green, orange, purple, yellow or cyan) in the Customize menu, under Sketch lines. It applies in Advanced, Beginner and Chisel and is remembered. The new default, Thin, is thinner than before."], // jumpstart-3d: Customize replaces the theme icon
        ["Shell → Hollow:", "the Shell tool now has two types. Openings removes the faces you click (an open box or cup); Hollow makes the whole model hollow inside, closed all round, with a 2 mm wall to start that you can change (quick picks 1, 2, 3 and 5 mm). Hollow works on the selected shapes, or click shapes to add them."],
        ["Shell and Fillet in Beginner:", "Beginner's toolbar has Fillet (click edges or a face, or Round all edges of the shape) and Shell (Hollow to start). The shape's panel lists its fillets and shells with Edit and Remove, plus Round edges and Make hollow buttons. Fillet and Chamfer in Advanced have the all-edges button too."],
        ["Hollow in Chisel:", "a new Hollow tool (in Easy and full Chisel) makes a sculpted model hollow inside with the wall thickness you choose."],
      ]),
      sec("New in version 2.7.3", [
        ["No more stray planes:", "fixed flat \"planes\" that could appear across a model after an extrude, offset or cut and couldn't be removed. They were a drawing fault on some round faces (a cylinder band, for example), not part of the solid; those faces are now checked and redrawn correctly, on screen and in exports. Files that showed them look right as soon as they are opened."],
        ["Pattern features, like Fusion 360:", "with Objects set to Features, click a face of a cut, boss, hole or text on the model to pick that feature (click again to unpick), or click it in the timeline. The whole body is no longer selected: picked features are outlined in blue and marked in the timeline, and the feature under the pointer is outlined in orange. Ticking features in the list still works."],
      ]),
      sec("New in version 2.7.2", [
        ["Thinner sketch lines:", "sketch lines are now about half as thick, in the sketch editor and on the model, so small or narrow profiles are easier to see and click when you extrude, revolve or pick a profile. Selected and highlighted lines stay a little bolder."],
      ]),
      sec("New in version 2.7.1", [
        ["Modern Sci-Fi armor:", "a new CosForge style with 27 original templates to build from: Vanguard, Interceptor, Sentinel, Strike Team and Flight helmets, a Night Watch cowl and a visor mask; Vanguard, Hex Core and Tactical chest pieces; back plates and a Jet Pack Mk II; pauldrons, arm guards, bracers, a Pulse Gauntlet and hand plates; thigh plates, knees, greaves, boots and toe caps; a collar, belt, hip plates and an Energy Shield. Add the whole Vanguard set at once."],
        ["Sharper shapes:", "the new templates start with angled form cages (keeled chests, jutting jaws, ridged limbs) that you can keep reshaping in the Form step."],
        ["Light lines:", "panel lines and emblems can glow in the accent colour (Surface details → Light lines and Glowing emblem), and 3MF exports keep the colours for multi-colour printing. A new angled-eyes helmet opening, too."],
      ]),
      sec("New in version 2.7", [
        ["CosForge Form tool:", "a new Form step puts a control cage over any costume part, like the form tools in CAD. Pick points, edges, faces, rows or columns (Shift adds), then drag the arrows (X, Y, Z, or yellow to push and pull along the surface) or the white ball, or use Pull out, Push in, Move, Scale, Rotate, Flatten and Make smooth. Symmetry keeps left and right matched, soft selection blends the edit into nearby points, and the cage can be smooth or creased, with fewer or more points or subdivided. The outline, details, add-ons, cuts and joints all follow the new shape."],
        ["26 more templates:", "Recon Helmet, Space Bubble Helmet, Jet Pack, Power Gauntlet, Armored Collar, Armored Hand Plate and Riot Shield (Sci-Fi); Dragon Helm, Dragon Pauldron, Dragon Gauntlet, King's Crown, Knight Hand Plate, Gorget and Wing Back Plate (Fantasy); High Collar, Lightning Helm, Star Gauntlet and Hero Shield (Comic Hero); Respirator Mask, Clockwork Gauntlet, Riveted Collar and Riveted Plate Pauldron (Steampunk); Menpo Face Guard, Nodowa Throat Guard, Horned Kabuto and Tekko Hand Guard (Samurai). Almost 100 templates in all."],
        ["New part types:", "collars (gorgets) that sit on the shoulders around the neck, and a lower-face mask style."],
      ]),
      sec("New in version 2.6", [
        ["CosForge:", "a new cosplay costume designer that opens in its own window (Simulate → CosForge in Advanced, or the CosForge button in Beginner). Enter the wearer's measurements and a mannequin is built to match, in an arms-down, A or T pose."],
        ["Costume templates:", "over 70 parts in Sci-Fi, Fantasy, Comic Hero, Steampunk and Samurai styles, plus plain forms: helmets with visors, slits or cowls, masks, crowns, chest and back plates, belts, tassets, pauldrons, arm guards, bracers, hand plates, thigh plates, knee guards, greaves, boot covers, toe caps and shields. Add one part or a whole set."],
        ["Shape and sculpt:", "every part is a form you can change: coverage, openings, edges (rolled, trimmed, flared), ridges, panel lines, hex plates, dragon scales, overlapping plates, muscles, emblems and rivets, plus add-ons like horns, spikes, fins, ears, wings, gems, antennas, goggles and thrusters. Sculpt with bulge, push, emboss, engrave and smooth brushes."],
        ["Fit to the body:", "parts follow the body when the measurements change. Move, turn and size them, and check the fit: the inside turns green, orange or red, and helmets warn when the head won't fit through."],
        ["Cut and join:", "cut parts anywhere with flat cuts, or let Auto-cut split them until every piece fits your printer (eight bed sizes). Joints go on the inside of each cut: pegs, snap clips, slide-in dovetails or magnet cups."],
        ["Export or keep editing:", "save pieces as STL (a .zip of pieces), 3MF with colours or OBJ, as worn or laid out ready to print, or add them to your design to edit in the other modes. Import your own STL or 3MF parts, or objects from your design, to fit and cut them too. The costume is kept with the design."],
      ]),
      sec("New in version 2.5.1", [
        ["CAM Studio machines:", "48 machine profiles, grouped from desktop and hobby routers, benchtop and knee mills, pro and shop routers, to industrial nesting routers, vertical machining centers and lasers, plus 7 with a 4th (rotary) axis. Your own machines can now have a rotary axis and a tool changer."],
        ["Industrial G-code:", "new Fanuc-style and Haas-style posts: program number, G54, tool changes with length offsets (G43 H), coolant, and a safe return home at the end."],
        ["More materials and bits:", "steels, stainless, cast iron, titanium, 7075 aluminium, copper, acetal, polycarbonate and carbon fiber; carbide end mills up to 3/4\", a face mill, bull and ball noses, a chamfer mill and a tap drill."],
        ["No more freezing:", "CAM Studio now works out the toolpaths, G-code and the whole cutting simulation in the background, so the window keeps responding while it works and you can keep changing settings. Scrubbing and replaying are spread over frames too. While it works, the model stays on screen with a progress bubble, and 4th-axis jobs are about ten times faster."],
      ]),
      sec("New in version 2.5", [
        ["Log cabins:", "new Log cabin wall types in Architect: round logs (8\", 10\" or 250 mm) that cross past each corner, and hewn square logs (6\", 8\" or 200 mm) with chinking between them. Pick one before drawing, or turn any wall into logs with Build as. They go to Beginner and Advanced as real logs you can print."],
        ["Simulate:", "a new Simulate tool in Architect (press S) with the weather, moving water and a flood test. Run a rainstorm (light to hurricane, 1 hour to a day): rain runs off the roof, soaks into the ground (grass and gravel soak it up, paving doesn't) and flows downhill. Or let a river or the sea rise from the edges of the land. It shows where the water collects, whether it gets above the floor at each door, and can fix it by raising the house on ground that slopes away."],
        ["CAM Studio 4th axis:", "Setup → 4th axis (rotary) mills round parts: the stock is a bar held between a chuck and a tailstock that turns (A axis) while the bit cuts from above, so handles, chess pieces, figures and cylinders are carved all the way around. Rotary roughing and finishing, a turning simulation, and G-code with A moves for grblHAL / FluidNC, LinuxCNC and Mach3, with four new machines that have a rotary axis."],
        ["Roofs:", "a roof now always sits on top of the walls under it, even if the walls are raised later or made taller. A roof that covers the whole level follows the walls when they move or grow. Drag a roof to move it (it snaps to the outside of the walls), nudge it with the arrow keys, type its center, or click Fit to walls."],
        ["Wall colour:", "pick a colour for the walls when you raise them (nine quick colours or any colour), and walls now have dark outlines so light walls are easy to see."],
        ["Floor plans:", "the Floor plan button saves the plan as a drawing: PDF or SVG on Letter, Tabloid, A4 or A3 at a standard scale (1/4\" = 1', 1:50…), or DXF at full size for CAD. Solid walls, door swings, windows and dimensions, one level or all of them."],
        ["7 new Architect tutorials:", "a round-log cabin, a square-log workshop, a corner café, landscape basics, a pond garden, a flood test, and a house and landscape ready to 3D print (12 Architect tutorials in all)."],
      ]),
      sec("New in version 2.4", [
        ["Architect:", "the mode is now called Architect. Going back to Beginner or Advanced brings the house along by itself, scaled down to fit the standard 256 × 256 mm build plate, and the camera goes back to the home view near the origin. Back in Architect it is full size again."],
        ["Landscape:", "make the ground around the house, then raise hills, dig valleys, smooth and flatten it, dig ponds, lakes and streams that fill with water, paint 22 kinds of ground (grass, meadow, dry grass, moss, beach, dune and desert sand, gravel, river stones, stone and brick paths, slate, rock, clay, mud, mulch, flower beds, snow, paving…), and place 39 trees, shrubs, grasses, flowers and stones (oak, willow, cypress, blue fir, cherry blossom, apple, aspen, palms, cactus, boxwood, lavender, roses, hydrangea, ferns, pampas grass, cattails, wildflowers, tulips, lily pads, boulders, rock piles, stepping stones, pebbles…). The landscape stays in Architect; only the house goes to the other modes."],
        ["Weather and water:", "a weather simulator (sunny, cloudy, rain, thunderstorm with lightning, snow, fog) with wind that sways the plants, and moving water with waves on ponds and lakes. Each can be turned on or off; they are only for looking at."],
        ["Finishes:", "give walls, roofs and floors a colour and a texture from the library (brick, siding, stucco, stone, shingles, slate, metal roofing, wood and more), and walls a raised or cut face pattern. They become real texture layers and face patterns when the house goes to Beginner or Advanced."],
        ["Export:", "export the house with its landscape (ground, water, trees), scaled down together to fit the build plate, as 3MF or OBJ with colours, or STL."],
      ]),
      sec("New in version 2.3", [
        ["CAM Studio:", "Advanced → Simulate → CAM Studio plans how a CNC router, mill or laser cuts your design and simulates it, cut by cut: roughing, finishing, facing, cutouts with tabs, laser cutting and engraving. Basic mode asks a few questions (machine, material, bits, quality) and works out feeds and speeds; Pro mode shows every operation and setting, with your own machine and bit profiles. Machines from a desktop 3018 to a 4'×8' router and a laser; flat, ball, bull-nose, V-bits, drills and laser heads. It warns about crashes and too-deep cuts, estimates the time, saves G-code for GRBL, LinuxCNC, Mach3 or Marlin, and can send it over USB to GRBL and Marlin machines (Chrome or Edge). Built with openly published methods (drop-cutter toolpaths as in OpenCAMLib, height-field simulation as in CAMotics)."],
        ["Architect:", "a feet-and-inches / metric switch in the toolbar (with standard wall sizes and grid for each), and 5 step-by-step tutorials, from a garden shed to a two-story house ready to 3D print."],
      ]),
      sec("New in version 2.2", [
        ["Architect:", "a new mode for houses and buildings. Draw a floor plan with Wall (corner by corner, typing exact lengths like 12' 6\") or Room, then raise the walls to the height you need. Put in doors and windows from a catalog of common sizes (interior, front, double, sliding patio, bifold, garage; single hung, slider, casement, picture, transom, round) by pointing at a wall, or type exact positions on the wall's own grid. Click a wall to edit it and the rest of the building turns see-through. Add gable, hip, shed, pyramid, barrel or flat roofs with slope and overhang presets, floors and more levels, then Send to design: the building becomes editable shapes in Beginner or Advanced at a scale you choose (1:24, 1:48, 1:50, 1:87, 1:100, 1:200 or full size)."],
      ]),
      sec("New in version 2.1.3", [
        ["Pattern on face:", "a new tool in Beginner (Face pattern) and Advanced (Decorate → Pattern on face). Click a flat face and raise or cut hexagons, diamond plate, screen mesh, circles, triangles, knurl or ribs into it, or the lines between them. Set the pattern size, gap, height or depth, direction (angle), border and an offset; keep whole shapes or trim them at the edge. It is a real feature, not a texture: it stays editable (timeline in Advanced, the shape panel in Beginner) and follows the face when the shape is resized."],
        ["26 new textures:", "new Wood, Building and Fabric groups: oak, knotty pine, fine grain, end grain, floor planks, bamboo, weathered wood; roof shingles, slate roof, fish-scale shingles, clapboard siding, barrel roof tiles, corrugated metal, floor tiles, tread plate; blue jean (denim), canvas, burlap, corduroy, quilted, window screen, rope; plus leaf veins, pineapple, rough rock and golf ball dimples. Each starts at a tile size that suits it."],
      ]),
      sec("New in version 2.1.2", [
        ["Voxel Studio:", "Advanced → Simulate → Voxel Studio opens in its own window and turns the selected objects (or all of them) into cubes, 16 to 64 across, solid or hollow. Paint single faces or whole cubes, fill flat areas, pick colors, add and remove cubes (with left-right mirroring), undo and redo, then export STL or a colored 3MF, or add it to the design (one part per color)."],
        ["Moving things:", "the arrow keys now move objects the way they look on screen, whichever way the camera is turned and however the object is rotated: Left and Right go across the screen, Up and Down go away and toward you (or up and down when you look from the side), and Ctrl+Up/Down always goes straight up and down. In Beginner, Advanced and the Move tool; , and . turn by 1° after picking a rotation arc."],
      ]),
      sec("New in version 2.1.1", [
        ["20 new tutorials:", "10 more for Beginner (bookmark, plant marker, cookie cutter, tic-tac-toe, trinket tray, Tower of Hanoi, phone amplifier, marble maze, box with a lid, pencil box) and 10 more for Advanced (washers, luggage tag, spring toy, plant pot, cable organizer, gear spinner, chess rook, bangle, bolt and nut, press-fit box), from Easy to a new Expert level."],
      ]),
      sec("New in version 2.1", [
        ["3D text:", "Advanced → Create → 3D text: text that lies on any face or the workplane and reads upright. Drag it anywhere and it follows the faces, snapping to face centers and the grid; turn Snap off (or hold Alt while dragging) to move it freely. Arrow keys nudge it, Across / Up place it exactly, Center puts it in the middle, and Angle and Turn spin it."],
        ["Emboss text:", "drag the text across the body to move it (the letters update as you go), with the same snapping, Across / Up offsets from the face center, a Center button and arrow-key nudging."],
        ["Sketch text:", "dragging keeps where you grabbed it, and the text's middle snaps to the face center, the origin, points, shape centers and the grid (hold Alt while dragging to move it freely). New Center on face buttons and arrow-key nudging."],
      ]),
      sec("New in version 2.0", [
        ["3D Sketch:", "draw lines in 3D on a body, a virtual sphere, egg or cube, or in the air, with a split screen: turn the camera with one hand while you draw with the other (touch, pen, mouse or trackpad). Freehand or nodes, undo and redo; every line becomes a solid tube."],
        ["Lathe:", "turn a body (or a copy of it) or a square or round blank on a virtual wood lathe: pick the speed, a foot pedal (Space) that you hold or that stays on, seven chisels you can twist, flying chips, then hollow it out and add it to the design or export STL, 3MF or OBJ. In Beginner, Advanced and Chisel."],
        ["Jump Brick Builder:", "in Advanced → Simulate, rebuild objects out of printable stud-and-tube building bricks (classic 8 mm or jumbo 16 mm) with a parts list and layer-by-layer building steps, built in place or laid out on print beds."],
        ["Also:", "a 256 × 256 mm Beginner workplane, path patterns in Advanced, imperial threads, and two new Lathe tutorials."],
      ]),
      sec("Four modes", [
        ["Beginner:", "drag-and-drop shapes, solids and holes, grouping, align, mirror, pattern and drop to workplane, like Tinkercad."],
        ["Advanced:", "sketch-based, parametric modeling with a feature timeline, like Fusion 360."],
        ["Chisel:", "3D sculpting with brushes, like digital clay, in Easy (big, simple tools for kids and first-timers) or Pro (30 brushes, masking, cuts and more)."],
        ["Architect:", "floor plans, walls, doors, windows and roofs for houses and buildings, a landscape with water and trees, sent to Beginner or Advanced as editable shapes (scaled to fit the build plate) or exported with the landscape."],
        ["Switch any time:", "your design carries over between modes."]]),
      sec("Beginner tools", [
        ["Shapes:", "box, cylinder, sphere, cone, pyramid, wedge, torus, tube, hemisphere, prism, text, star, heart, roof, round roof, paraboloid, gem, spring, capsule and arrow, each as a solid or a hole."],
        ["Handles:", "drag to resize, lift and rotate; press Tab to type width, depth, height and lift."],
        ["Text:", "change the font, curve it along an arc, or wrap it onto another shape's surface."],
        ["Also:", "sketch and extrude, import SVG/DXF drawings, textures, measure, lock, multi-select and the 3D Print Sim."]]),
      sec("Advanced modeling", [
        ["Sketching:", "lines, rectangles, circles, arcs, polygons, splines, text, trim, offset, dimensions and constraints (coincident, horizontal/vertical, parallel, perpendicular, tangent, concentric, equal)."],
        ["Create:", "extrude (including straight from a face), revolve, sweep, loft (any number of profiles, to a point, closed, or along a centerline), pipe, coil, mirror, primitives, construction planes."],
        ["Hole:", "simple, counterbore, countersink and tapped holes with standard screw sizes."],
        ["Threads:", "modeled ISO threads with a print offset for 3D-printed parts."],
        ["Modify:", "fillet, chamfer, offset face, shell, combine, split body, split face, pattern, move/copy, scale and align."],
        ["Decorate:", "surface textures (including your own pictures), patterns raised on or cut into flat faces, emboss or deboss text on flat and curved faces, and appearances (colors and materials)."],
        ["Inspect:", "measure distances, angles and sizes."]]),
      sec("Chisel sculpting", [
        ["Your design is there:", "bodies from Beginner and Advanced show up ready to sculpt. Sculpt, cut or move one and it becomes a sculpt; undo brings the original back. Copy sculpts a copy instead."],
        ["Brushes:", "build, clay, inflate, carve, crease, pinch, smooth, flatten, move, snakehook, twist, mask and paint, with falloff, alpha, symmetry and radial symmetry."],
        ["Stylus:", "pen pressure (Wacom, Apple Pencil, Surface Pen) changes brush size and strength; the eraser end carves."],
        ["Sketch and extrude:", "the same rectangle, circle and polygon sketch tools as Advanced, on an origin plane or a model's face, then extrude a new body, or join or cut. New bodies stay real CAD, editable in Advanced."],
        ["Move:", "exactly like Beginner: drag on the workplane with grid snapping and snap guides, size handles, lift arrow, rotation arcs, Tab to type sizes."],
        ["Cut and select:", "hole punch, lasso, box and plane cuts; window or crossing selection like the other modes. Easy mode has a simple Combine tool (join, cut away, keep the overlap)."],
        ["Files:", "sculpts show in Beginner and Advanced as meshes; export STL or OBJ (with painted colors) in millimeters."]]),
      sec("Simulate", [
        ["3D Print Sim:", "30+ printer profiles (Bambu Lab, Creality, Elegoo, Flashforge, Prusa, Snapmaker), multi-color printing with AMS-style switchers, dual nozzles and tool changers: paint faces with a filament per toolhead and watch the tool changes (changes, purge waste, prime tower), supports, layer-by-layer preview, print time, and strength maps."],
        ["Simulate:", "joints and motion, stress tests, and printed-part strength by filament and print orientation."],
        ["CosForge:", "design cosplay costumes on a mannequin built from your measurements, with themed templates you can shape, reshape with a control cage (Form), sculpt, fit, cut into printable pieces with joints, and export or add to your design."],
        ["FlexiGen:", "turn one object into a print-in-place articulated flexi model with six joint styles, then export STL or 3MF. It works on a copy, so your design is never changed."],
        ["Render:", "photo-style pictures with studio, sun, spotlight, overcast or three-point lighting, light color and direction, your own background picture, and Low to Ultra high quality, saved as PNG."]]),
      sec("Files and saving", [
        ["Export:", "STL, OBJ, 3MF and STEP: everything, or only the bodies you select. Sketches as DXF (one, or all) for laser cutters and other CAD."],
        ["Section analysis:", "in Advanced → Inspect, cut the view with a plane to see inside your design, with hatched cut faces. The design itself never changes."],
        ["Import:", "STL and 3MF meshes (repaired automatically) and STEP models in both modes, SVG and DXF drawings, and pictures to trace: drag their handles to scale, stretch and turn them, scale one from a length you know, or Auto trace a picture into outlines ready to extrude."],
        ["Drop a file:", "in Beginner or Advanced, drag an STL, 3MF, OBJ, STEP, SVG or DXF file from your computer onto the page. It opens like the Import button, and a model lands on the build plate, selected."], // jumpstart-3d: drop import
        ["Mesh to STEP:", "in Advanced → Simulate, convert an STL or 3MF mesh into a STEP solid with real flat, round and curved faces, then open it in JumpStart 3D to edit it with CAD tools."],
        ["Saving:", "designs are kept in this browser after every change. Save (or Ctrl+S) makes a new version each time: \"Lopez, Maria, Keychain v1\", v2, v3…, and STL and project files carry the same name and number. Optional Crash recovery keeps numbered backups (\"… autosave v1\", v2…) and offers them back if the app closes unexpectedly."]]), // jumpstart-3d: the Autosave button is labelled Crash recovery
      sec("Viewing", [
        ["Lighting:", "realistic shading and shadows (sun button), light, dark or high-contrast themes, orthographic view and the view cube."],
        ["Projection & animation:", "Projector (a second window that shows your objects on black, for a projector or second screen), Media (pictures and videos on objects: facing view, wrap around, all sides or ball), and Picture to 3D model (puffs a picture's subject up into a rounded, printable solid with the picture painted on), and in Chisel: ready-made characters (people, heads, animals, aliens), textures, a History strip, and the Puppet Animator (rig, pose, keyframes up to 10 seconds, an animation library, a virtual set with your own background, MP4 export)."],
        ["Performance:", "Auto, Normal (slower computers), High (most laptops and Chromebooks) or Ultra (powerful computers, sharpest) in the Customize menu: lighter modes draw fewer pixels and simpler shadows, with every tool and export unchanged. Auto picks a mode for the computer and steps down if things get slow."], // jumpstart-3d: Customize replaces the theme icon
        ["Tutorials:", "fifty-one step-by-step projects (nineteen in Beginner, twenty in Advanced, twelve in Architect, marked Easy, Proficient, Advanced or Expert, 5-15 minutes each), from a name keychain and a rocket to a chess pawn, a wall hook, a box with a drawer and a candy jar with a screw-on lid. Each step shows which tool to use, how and when, with a short animation, and ticks itself off when it's done."], // jumpstart-3d: tutorials count
        ["Mesh detail:", "Normal, Fine, Extra fine or a custom level up to 32× in the Customize menu: how finely curved surfaces are divided into triangles, in the view and in STL, OBJ and 3MF exports. STEP is exact at every level. The menu shows the triangle count of your design and estimates it for other levels; above 500,000 it asks first, because building can take minutes."], // jumpstart-3d: Customize replaces the theme icon
        ["Help:", "press ? for every keyboard shortcut; right-click a shape for copy, paste, duplicate and delete."]]),
      // the author's credit from v1.93.8 stays in this community build (see NOTICE.md)
      el("p", { class: "ab-credit" }, "Based on the JumpStart original"),
      el("p", { class: "ab-credit-sub" }, "Created with Vibe Coding Assistance"),
      el("p", { class: "ab-credit-sub" }, "Community build maintained by Max Sikorski · ",
        el("a", { href: "https://github.com/MaxSikorski/jumpstart-3d", target: "_blank", rel: "noopener" }, "github.com/MaxSikorski/jumpstart-3d")),
      // jumpstart-3d: what the community build adds
      el("p", { class: "ab-credit-sub" }, "Community build adds: named parameters across sketches, features and Beginner shapes, an editable Pattern, CSV parameters, OBJ export, Mesh detail."),
      // jumpstart-3d: agent setup
      el("p", { class: "ab-credit-sub" }, "Have an AI agent set up the MCP server for itself: tell it \"Read https://raw.githubusercontent.com/MaxSikorski/jumpstart-3d/main/mcp/AGENT-SETUP.md and set it up for me.\""),
      // the open-source libraries and fonts inside the app, with their licenses (they ask for this notice)
      el("section", { class: "ab-oss", id: "ab-oss" },
        el("h3", {}, "Open-source credits"),
        el("p", { class: "ab-oss-note" }, "JumpStart 3D is built with these open-source libraries and fonts. Thank you to their authors."),
        el("ul", {}, ...CREDITS.map((c) => el("li", {},
          el("b", {}, c.name), c.ver ? " " + c.ver : "", ": ", c.use,
          el("div", { class: "ab-oss-meta" }, c.copy, " · License: ", c.lic, " · ", el("a", { href: c.url, target: "_blank", rel: "noopener" }, "project page")),
          c.src ? el("div", { class: "ab-oss-meta" }, c.src) : null))),
        el("details", { class: "ab-oss-texts", id: "ab-licenses" },
          el("summary", {}, "Full license texts"),
          ...[["MIT License: three.js", "mit-three"], ["MIT License: replicad", "mit-replicad"], ["MIT License: opentype.js", "mit-opentype"], ["ISC License: Flatbush", "isc"], ["GNU Lesser General Public License 2.1: Open CASCADE Technology / opencascade.js / replicad-opencascadejs", "lgpl"], ["SIL Open Font License 1.1: Poppins, Liberation, IBM Plex, Barlow", "ofl"],
            ["Apache License 2.0: Manifold", "apache-manifold"], ["Boost Software License 1.0: Clipper2 (inside Manifold)", "bsl-clipper2"]] // jumpstart-3d: the two texts licenses.js adds for the mesh-boolean engine
            .map(([t, k]) => el("div", { class: "ab-lic" }, el("b", {}, t), el("pre", {}, LICENSE_TEXTS[k]))))),
      // jumpstart-3d: use the same community build label as the splash.
      el("div", { class: "ab-update" }, el("span", { class: "ab-ver", id: "ab-ver" }, "Version " + BUILD_LABEL),
        el("a", { class: "btn", href: "https://github.com/MaxSikorski/jumpstart-3d/releases", target: "_blank", rel: "noopener" }, "What's new"),
        el("a", { class: "btn", href: "https://github.com/MaxSikorski/jumpstart-3d/issues", target: "_blank", rel: "noopener" }, "Report a bug or idea"))));
  back.append(modal);
  document.body.append(back);
  back.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); back.remove(); } }); // jumpstart-3d: closing the dialog must not change the selection or sketch tool
  modal.querySelector(".xbtn").focus();
};
app.showShortcuts = function () {
  const rows = (title, list) => el("section", { class: "keys-sec" }, el("h3", {}, title), el("dl", {}, ...list.flatMap(([k, d]) => [el("dt", {}, ...k.split(" ").map((x) => el("span", { class: "kbd" }, x))), el("dd", {}, d)])));
  const back = el("div", { class: "modal-back", onclick: (e) => { if (e.target === back) back.remove(); } });
  const modal = el("div", { class: "modal", role: "dialog", "aria-label": "Keyboard shortcuts" },
    el("header", {}, el("h2", {}, "Keyboard shortcuts"), el("button", { class: "xbtn", "aria-label": "Close", html: ICON.close, onclick: () => back.remove() })),
    el("div", { class: "mbody keys-grid" },
      rows("Sketching (both modes)", [["L", "Line"], ["R", "Rectangle (last type used; ▾ for 2-point, 3-point, center)"], ["C", "Circle"], ["A", "Arc"], ["P", "Polygon"], ["Shift T", "Text"], ["Enter / dbl-click", "Finish a spline"], ["T", "Trim"], ["D", "Dimension"], ["X", "Construction line"], ["S", "Select"], ["E", "Finish and extrude"], ["Tab", "Next typed value"], ["Esc", "Stop / finish sketch"]]),
      rows("Advanced", [["L R C", "Start a sketch with that tool"], ["Arrows", "Nudge the selection, the way it looks on screen (Ctrl ↑↓: up / down)"], ["S", "Create sketch (on the face you clicked, if any)"], ["E", "Extrude (pushes or pulls the face you clicked, if any)"], ["Press + drag a face", "In Extrude: pull it out or push it in"], ["Shift R", "Revolve"], ["Q", "Offset face (press pull)"], ["H", "Hole"], ["F", "Fillet"], ["Shift C", "Chamfer"], ["M", "Move / copy"], ["A", "Align"], ["P", "Pattern"], ["B", "Combine"], ["T", "Texture"], ["I", "Measure"], ["Shift F", "Fit all"], ["Drag right / left", "Window / crossing select"]]),
      rows("Beginner", [["L R C", "Sketch a line, rectangle or circle"], ["E", "Extrude"], ["A", "Align"], ["P", "Pattern"], ["M", "Mirror"], ["H", "Make hole"], ["S", "Make solid"], ["D", "Drop to workplane"], ["T", "Texture"], ["F", "Fit all"], ["Arrows", "Nudge by the snap step, the way it looks on screen (Shift ×10, Alt finer)"], ["Alt while dragging", "Move freely: no grid, objects or faces for a moment"], ["Ctrl ↑↓", "Lift / lower by the snap step"], [", .", "Turn 1° after a rotation arc (Shift 15°)"], ["Ctrl G", "Group (Shift: ungroup)"], ["Ctrl D", "Duplicate"], ["Tab", "Type sizes on the selected shape (Shift Tab: back)"], ["I", "Measure"]]),
      rows("Architect", [["W", "Wall (click each corner)"], ["R", "Room (drag corner to corner)"], ["E", "Raise walls"], ["D", "Door"], ["N", "Window"], ["O", "Roof"], ["G", "Floor"], ["T", "Finishes (textures, colours, patterns)"], ["L", "Landscape (ground, water, plants)"], ["S", "Simulate (weather, flood test)"], ["Arrows", "Nudge the selected roof, door or window"], ["V", "Select"], ["0-9 Enter", "While drawing a wall: type its exact length (12' 6\" or 3600)"], ["Enter", "Finish the walls you are drawing"], ["Shift", "Draw at any angle"], ["Alt", "Turn snapping off for a moment"], ["P", "Plan view / 3D"], ["X", "See-through on or off"], ["Delete", "Delete the selection"], ["Esc", "Stop drawing, back to Select"]]),
      rows("Chisel (Pro)", [["D", "Standard brush"], ["C", "Clay"], ["S", "Smooth"], ["T", "Flatten"], ["G", "Move brush"], ["N", "Snakehook"], ["Q", "Mask"], ["J", "Paint"], ["M", "Select & move"], ["[ ]", "Brush size"], ["Shift drag", "Smooth"], ["Alt drag", "Invert brush"], ["Ctrl drag", "Mask"], ["X", "Mirror X"], ["F", "Frame"], ["Drag right / left", "Window / crossing select (Select & move)"], ["Tab", "Type sizes (Select & move)"], ["R C P", "Rectangle, circle, polygon (Sketch)"], ["E", "Extrude the sketch"], ["Esc", "Cancel the shape / sketch"]]),
      ...(IS_MAC ? [rows("Mac trackpad", [["Option drag", "Orbit"], ["Option Shift drag", "Pan"], ["Pinch", "Zoom"], ["Two-finger scroll", "Zoom"], ["Control click", "Right-click menu (drag to orbit)"]])] : []),
      rows("Everywhere", [["G", "Show or hide the grid (not in Architect or Chisel)"], [", .", "After using a rotation arc or ring: turn 1° (Shift: 15°)"], ["Shift drag", "On a rotation arc or ring: turn by any angle (otherwise 15° steps)"], ["Turn − +", "In the status bar: turn the selected shape by the chosen step (15, 5, 1, 0.5 or 0.1°); the , and . keys use that step too"], ["Ctrl C", "Copy"], ["Ctrl V", "Paste"], ["Ctrl A", "Select all"], ["Right-click", "Copy, paste, duplicate, delete"], ["Ctrl Z", "Undo"], ["Ctrl Shift Z", "Redo"], ["Ctrl L", "Lock / unlock"], ["Ctrl S", "Save"], ["Shift S", "Snapping on / off"], ["Del", "Delete"], ["Home", "Home view"], ["?", "This list"]])));
  back.append(modal);
  document.body.append(back);
  back.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.stopPropagation(); back.remove(); } }); // jumpstart-3d: closing the dialog must not change the selection or sketch tool
  modal.querySelector(".xbtn").focus();
};

// E: extrude from anywhere. From inside a sketch it finishes the sketch and
// starts the extrude with that sketch's shape picked.
app.quickExtrude = function (opts = {}) {
  const sk = app.sketcher.active;
  if (sk && app.sketcher.state) app.sketcher.done();
  if (app.command) app.command.cancel();
  if (sk) app.exitSketch(true); // keep the Slice while extruding (it ends with the command)
  app.advanced.extrude(sk ? { sketch: sk, ...opts } : {});
  if (app.sketchSlice.on && !app.command) app.setSketchSlice(false);
};
// Beginner: as soon as a sketch has a new closed shape, Extrude opens on it (already 10 mm up,
// with the big arrow); Cancel goes back to the sketch to keep drawing
app.onShapeClosed = function (skId, regionKeys) {
  // jumpstart-3d: direct edit. Beginner no longer opens Extrude by itself: finish the sketch, then click the shape (or press E)
  if (app.mode === "beginner") {
    if (app.sketcher.active === skId && !app.shapeClosedTold) { app.shapeClosedTold = true; app.toast("Shape closed. Finish the sketch, then click the shape to extrude it (or press E now)."); }
    return;
  }
  if (app.mode !== "beginner" || app.sketcher.active !== skId) return;
  setTimeout(() => {
    if (app.mode !== "beginner" || app.sketcher.active !== skId) return;
    app.quickExtrude({ regionKeys, backToSketch: true });
  }, 0);
};

app.select = function (ids) {
  app.sel = [...new Set(ids)];
  app.pivot && app.pivot.selection(app.sel); // jumpstart-3d: pivot. a different set of bodies starts from its middle again
  // (a face picked with the last click: forgotten when the selection changes)
  if (app.selFace) { app.selFace = null; app.scene.state.faces = new Map(); }
  app.scene.setSelected(app.sel);
  app.refreshUI("select");
};
app.selected = () => app.sel.map((id) => findBody(store.view, id)).filter(Boolean);

app.fit = function () {
  if (app.mode === "arch") { app.vp.fit(app.arch.box()); return; }
  const box = app.sel.length ? app.sel.reduce((b, id) => b.union(app.scene.bodyTightBox(id) || new THREE.Box3()), new THREE.Box3()) : app.scene.allBox();
  app.vp.fit(box.isEmpty() ? null : box);
};

app.undo = function () {
  if (app.mode === "chisel") { app.chisel.undo(); return; }
  if (app.simLock) { app.toast("Undo is off in the 3D Print Sim: it doesn't change your design."); return; }
  // one press, one step: with a tool open, Undo first closes the tool (dropping its preview);
  // the next press undoes the last step (doing both at once took two steps back)
  if (app.command) {
    const name = (document.querySelector("#cmd header h4")?.textContent || "the tool").trim();
    app.command.cancel();
    if (store.preview) store.setPreview(null);
    const top = store.undoStack[store.undoStack.length - 1];
    app.toast(`Closed ${name}.` + (top ? ` Undo again to undo ${top.label.toLowerCase()}.` : ""));
    return;
  }
  if (store.preview) { store.setPreview(null); return; }
  const l = store.undo();
  if (l) app.toast("Undid " + l.toLowerCase());
};
app.redo = function () {
  if (app.mode === "chisel") { app.chisel.redo(); return; }
  if (app.simLock) return;
  if (app.command) { app.command.cancel(); if (store.preview) store.setPreview(null); return; }
  const l = store.redo();
  if (l) app.toast("Redid " + l.toLowerCase());
};

app.refreshUI = function (kind) {
  $("btn-undo").disabled = !store.undoStack.length;
  $("btn-redo").disabled = !store.redoStack.length;
  const nameEl = $("docname");
  if (document.activeElement !== nameEl) nameEl.value = store.doc.name;
  { const v = app.projects ? app.projects.version() : 0, ve = $("docver"); ve.hidden = !v; ve.textContent = "v" + v; ve.title = v ? `Saved ${v} time${v > 1 ? "s" : ""}: the next Save makes v${v + 1}` : ""; }
  if (app.mode === "arch") app.arch.refresh(kind);
  else if (app.mode === "beginner") {
    if (app.sketcher.active) { app.advanced.sketchUI(kind); $("inspector").hidden = true; }
    else {
      // the sketch palette belongs to sketch editing only
      $("palette").hidden = true;
      app.beginner.refresh(kind);
    }
  } else app.advanced.refresh(kind);
  app.status();
};

// "Rebuilding": after a few seconds it names the body being built and how long it has taken,
// so a slow body (spiral cuts, many offset faces) shows it is still working
function busyText() {
  const k = app.kernel, b = $("busy");
  if (!b) return;
  const nameOf = (list) => list.map((it) => (store.doc.bodies.find((x) => x.id === it.id) || {}).name).filter(Boolean);
  const tm = (at) => { const s = Math.round((Date.now() - at) / 1000); return s >= 60 ? Math.floor(s / 60) + " min " + String(s % 60).padStart(2, "0") + " s" : s + " s"; };
  const parts = [];
  const since = Math.min(k && k.inflight && k.inflightAt ? k.inflightAt : Infinity, ...((k && k.helpers) || []).filter((h) => h.inflight).map((h) => h.at));
  if (k && k.building() && Date.now() - since > 4000) {
    const names = nameOf(k.buildingNames());
    const engines = k.helpers.filter((h) => h.inflight).length + (k.inflight ? 1 : 0);
    parts.push("Building " + (names.length ? names.slice(0, 2).join(", ") + (names.length > 2 ? "…" : "") + " · " : "") + tm(since) + (k.queue.size ? ` · ${k.queue.size} more` : "") + (engines > 1 ? ` · ${engines} engines` : ""));
  }
  // a very slow body building in the background engine (the rest of the design is usable)
  if (k && k.slow && k.slow.inflight) {
    const names = nameOf(k.slow.inflight);
    parts.push((names.length ? names[0] : "A slow body") + " is building in the background · " + tm(k.slow.at) + (k.slow.queue.size ? ` · ${k.slow.queue.size} more` : ""));
  }
  // jumpstart-3d: a hollow on a curved shape can take a minute; say so after 3 s instead of only "Rebuilding"
  const hollowing = (its, at) => !!its && Date.now() - (at || 0) >= 2900 && its.some((it) => JSON.stringify(it.node).includes('"t":"shell"')); // (in any engine)
  if (k && (hollowing(k.inflight, k.inflightAt) || (k.helpers || []).some((h) => hollowing(h.inflight, h.at)))) parts.unshift("Hollowing: on a curved shape this can take a minute");
  b.textContent = parts.length ? parts.join(" | ") : "Rebuilding";
  const slowNow = !!(k && k.slowNow && k.slowNow()) && !b.hidden;
  const st = $("busy-stop"), hp = $("busy-help");
  if (st) st.hidden = !slowNow;
  if (hp) hp.hidden = !slowNow;
  b.title = k && k.slow && k.slow.inflight ? "This body has many curved cuts or offset curved faces, so it takes several minutes the first time. It is remembered afterwards, and saved project files carry it, so it opens quickly next time." : "";
}
setInterval(() => { if (app.kernel && (app.kernel.building() || (app.kernel.slow && app.kernel.slow.inflight))) busyText(); }, 1000);
// a very slow body: Stop, and tips for making it quicker
setTimeout(() => {
  const st = $("busy-stop"), hp = $("busy-help");
  if (st) st.onclick = () => { app.kernel.stopSlow(); app.toast("Stopped. That body isn't shown until it is built: open the design again (or change the body) to build it."); };
  if (hp) hp.onclick = () => app.showSlowHelp();
}, 0);
app.showSlowHelp = () => {
  const tips = [
    ["Why it's slow:", "every curved cut (sweep, twisted sweep, loft, revolve) and every curved face you Offset is one heavy calculation for the geometry engine, and they are done one after another. A body with 5 spiral cuts plus 24 offset spiral faces is about 30 of them."],
    ["It only happens once:", "the built body is remembered in this browser, and a project file saved after it has built carries it, so the design then opens in a few seconds, on any computer. Let it finish once, then Save."],
    ["Making clearance between moving parts:", "try Advanced Modify → Clearance before offsetting many curved faces: it cuts the other part, grown by the gap, out in one step. On very complex free-form parts (like spiral cuts) the engine may not be able to grow the part; Clearance then says so, and offsetting the faces is the way."],
    ["Fewer, simpler features:", "offset a few big faces rather than many small ones; pattern a cut rather than making each copy by hand; fillet or shell before adding spiral cuts, not after; and keep twisted sweeps to the turns you need."],
    ["Keep working meanwhile:", "a very slow body builds in a second engine, so the rest of the design can be changed while it builds. Stop ends it; opening the design again starts it again."],
  ];
  const box = document.createElement("div");
  box.className = "modal-back"; box.id = "slow-help";
  box.innerHTML = '<div class="modal" role="dialog" aria-label="Slow bodies" style="max-width:560px"><header style="display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid var(--line-2)"><h3 style="margin:0;flex:1;font:600 16px/1 var(--f-label);letter-spacing:.08em;text-transform:uppercase">Slow bodies</h3><button class="xbtn" aria-label="Close">✕</button></header><div style="padding:12px 16px 16px;display:flex;flex-direction:column;gap:9px;font-size:13px;line-height:1.45"></div></div>';
  const body = box.querySelector(".modal > div");
  for (const [h, t] of tips) { const p = document.createElement("p"); p.style.margin = "0"; const bb = document.createElement("b"); bb.textContent = h + " "; p.append(bb, t); body.append(p); }
  const close = () => box.remove();
  box.querySelector(".xbtn").onclick = close;
  box.addEventListener("click", (e) => { if (e.target === box) close(); });
  document.body.append(box);
};

app.status = function () {
  const busy = app.scene && (app.scene.busy() || app.kernel.building() || app.kernel.queue.size || (app.kernel.slowBusy && app.kernel.slowBusy()));
  // jumpstart-3d: a STEP row already describes this active build.
  $("busy").hidden = !busy || !app.kernel.ready || app.stepProgress.represented();
  busyText();
  let hint = "";
  if (app.mode === "arch") hint = app.arch.hint();
  else if (app.sketcher.active) hint = app.sketchHint();
  else if (app.command) hint = app.command.hint ? app.command.hint() : "";
  else if (app.directEdit && app.directEdit.hint()) hint = app.directEdit.hint(); // jumpstart-3d: direct edit
  else if (app.mode === "beginner" && app.beginner && app.beginner.hint && app.beginner.hint()) hint = app.beginner.hint(); // jumpstart-3d: grok move. the pivot drag and Simple's Move say what a drag does
  else if (app.mode === "beginner") hint = app.vp.touchMode ? "Drag shapes onto the workplane. Drag empty space to orbit, two fingers to pan and zoom." : (IS_MAC ? "Drag shapes onto the workplane. Option-drag (or two-finger click and drag) to orbit, Option+Shift-drag to pan, pinch or scroll to zoom." : "Drag shapes onto the workplane. Right-drag to orbit, Shift+right-drag or middle-drag to pan, scroll to zoom.");
  else if (app.sel.length === 1 && !app.isLocked(app.sel[0])) hint = "Drag the white handles to scale the body. Double-click a body or timeline item to edit it.";
  else hint = app.vp.touchMode ? "Start with Sketch, or add a primitive. Drag to orbit, two fingers to pan and zoom, double-tap to edit." : (IS_MAC ? "Start with Create Sketch, or add a primitive. Drag across empty space to select (right: window, left: crossing). Option-drag orbits, Option+Shift-drag pans, pinch zooms." : "Start with Create Sketch, or add a primitive. Drag across empty space to select (right: window, left: crossing). Right-drag orbits, middle-drag pans.");
  const errs = [...app.scene.errors.entries()].filter(([id]) => findBody(store.view, id));
  if (errs.length && !app.sketcher.active) {
    const b = findBody(store.view, errs[0][0]);
    hint = `${b.name}: ${errs[0][1]}`;
    $("hint").style.color = "var(--danger)";
  } else $("hint").style.color = "";
  $("hint").textContent = hint;
  const sel = app.selected();
  if (sel.length === 1 && app.scene.views.get(sel[0].id)?.data) {
    const box = app.scene.bodyTightBox(sel[0].id);
    const s = box.getSize(new THREE.Vector3());
    $("selinfo").textContent = `${showLen(s.x)} × ${showLen(s.y)} × ${showLen(s.z)} ${getUnit()}`;
  } else $("selinfo").textContent = sel.length > 1 ? `${sel.length} selected` : "";
};
app.sketchHint = function () {
  const t = app.sketcher.tool, st = app.sketcher.state;
  const typing = " Type a number to set it exactly, Tab for the next value.";
  return {
    line: st ? "Click where the line ends (or type its length and angle)." + typing + " Then press L for the next line." : "Click to start a line.",
    rect: st ? "Click the opposite corner." + typing : "Click the first corner.",
    rectc: st ? "Click a corner." + typing : "Click the center.",
    freehand: app.vp.touchMode ? "Draw with your finger or pen. Smart shapes turns a straight stroke into a line, a round one into a circle, a rough box into a rectangle; other strokes become smooth curves you can reshape by their points. Start or stop on a point to join it." : "Drag to draw. Smart shapes turns a straight stroke into a line, a round one into a circle, a rough box into a rectangle; other strokes become smooth curves you can reshape by their points. Start or stop on a point to join it.",
    spline: st ? `Click more points (${st.fit ? st.fit.length : 1} so far). Click the first point to close it; double-click, Enter or Esc to finish.` : "Click the first point of the spline.",
    rect3: st ? (st.step === 1 ? "Click the end of the first side." + typing : "Click to set the width." + typing) : "Click the first corner.",
    circle: st ? "Click to set the size." + typing : "Click the center.",
    arc3: st ? (st.step === 1 ? "Click the end point." : "Click a point on the arc.") : "Click the start point.",
    arcc: st ? (st.step === 1 ? "Click the start point (sets the radius)." : "Click the end point, counter-clockwise.") : "Click the center.",
    polygon: st ? "Click to set the radius." + typing : "Click the center.",
    shape: st ? "Click to set the size." + typing : "Pick a shape in the palette, then click where its middle goes.", // jumpstart-3d: the Shapes tool had no hint
    point: "Click to place a point (holes can use sketch points).",
    trim: "Click a segment to cut it back to the nearest intersections.",
    dim: "Sketch dimension: click a line, circle or arc (or two points or lines for a distance or angle), click again to place it, then type the value. Double-click a dimension to change it.",
    mirror: app.sketcher.mirrorHint(), // jumpstart-3d: sketch mirror
    // jumpstart-3d: Fusion-style. An empty sketch, including projected face edges, needs a drawing hint.
    select: app.sketcher.sketch && !app.sketcher.sketch.ents.some((x) => !x.proj)
      ? "Pick a tool to draw: Line (L), Rectangle (R), Circle (C), or another in the Create group."
      : "Click a line, circle or arc to type its size. Drag to move shapes, double-click a dimension to change it. Delete removes, X toggles construction. Pick a tool above to draw more.",
  }[t] || "";
};

// ------------------------------------------------------------------ shared UI helpers
app.toast = function (msg, kind = "", action) { // jumpstart-3d: save failures can offer a project download
  if (kind === "err") app.lastError = String(msg); // jumpstart-3d: report (the last error is carried into the report)
  const t = el("div", { class: "toast " + kind }, msg);
  if (action) t.append(el("button", { class: "btn", type: "button", style: { pointerEvents: "auto", marginLeft: "8px" }, onclick: action.run }, action.label)); // jumpstart-3d: actionable toast
  $("toasts").append(t);
  // a toast with a button in it stays long enough to press it
  const act = !!t.querySelector("button"); // jumpstart-3d: also our own action button
  setTimeout(() => t.remove(), act ? 9000 : kind === "err" ? 5200 : 2600);
};

// numeric field with expression parsing, arrows to step
// press the open dialog's OK button once the latest preview has been worked out
app.submitCommand = function () {
  const def = app.command;
  if (!def || def.noEnter || def.okLabel === "Cancel" || def.okLabel === "Done") return false;
  const ok = document.getElementById("cmd-ok");
  if (!ok) return false;
  // the preview may still be rebuilding after a change (OK is greyed out meanwhile):
  // wait for it, then press OK if the result is good
  if (ok.disabled) {
    if (!(def.valid ? def.valid() : true)) return false;
    const t0 = performance.now();
    const wait = () => {
      if (app.command !== def) return;
      const b = document.getElementById("cmd-ok");
      if (b && !b.disabled && !app.scene.busy()) { b.click(); return; }
      if (def.buildError || performance.now() - t0 > 30000) return;
      setTimeout(wait, 120);
    };
    setTimeout(wait, 120);
    return true;
  }
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const b = document.getElementById("cmd-ok");
    if (app.command === def && b && !b.disabled) b.click();
  }));
  return true;
};
// fields that hold a length (shown and typed in the chosen units); the rest are angles, counts, factors…
const LEN_FIELD = /^(em-size|em-depth|ex-dist2?|ed-val2?|hole-(dia|depth|cbd|cbh|csd|p\d)|pl-d|ins-[hw]|img-w|th-len|of-d|sh-th|mv-d\d|pr-(w|d|h|tube|pos\d)|pr-x-(wall|r|c)|pt-s\d|pal-(imw|imx|imy|px|py|x|y|size|len|ax|ay|bx|by|dia|cx|cy|r)|insp-(s\d|size|h|w|d|pos\d)|pp-(size|wall)|cl-(d|h|pitch|size|o\d))$/;
app.numField = function ({ value, onCommit, step = 1, min = -Infinity, max = Infinity, id, unit = "mm", angle = false, live = false, len, expr }) {
  const isLen = !angle && (len != null ? len : !!(id && LEN_FIELD.test(id)));
  // shown in the current units; the value handed back is always mm
  const show = (v) => (isLen ? showLen(v, 3) : fmt(v, 3));
  const parseLength = (txt) => (isLen ? parseLen(txt) : parseLengthMM(txt));
  if (isLen && getUnit() === "in") step = step >= 1 ? 25.4 / 16 : 25.4 / 64;
  // jumpstart-3d: parameters. Passing expr (the saved expression text, or null) lets the field hold a parameter expression:
  // onCommit(v, text) gets the trimmed text, or null for a plain number. Without expr (undefined) the field is unchanged.
  let bound = expr || null;
  const read = (txt) => {
    const v = parseLength(txt);
    if (expr === undefined || isFinite(v)) return { v, text: null };
    return { v: evalExpr(txt, exprScope(store.view), { unit: isLen ? getUnit() : "mm", angle }), text: txt.trim() };
  };
  // phone number pads in "decimal" mode have no minus key, so only use them where negatives aren't allowed
  const inp = el("input", { class: "num" + (bound ? " fx" : ""), type: "text", inputmode: min >= 0 ? "decimal" : null, value: bound || show(value), id, spellcheck: "false", autocomplete: "off" }); // jumpstart-3d: parameters
  let last = value, own = false;
  // (a value set from elsewhere while the field still has focus, like a slider or a drag after
  // typing, replaces the typed text, so leaving the field doesn't put the old typed value back)
  const give = (v, text) => { own = true; try { onCommit(v, text); } finally { own = false; } };
  const commit = () => {
    const { v, text } = read(inp.value);
    if (!isFinite(v) || v < min || v > max) { inp.classList.add("bad"); return; }
    inp.classList.remove("bad");
    delete inp.dataset.dirty; // jumpstart-3d: fix. committed text is not half-typed; the inspector would put it back after its redraw and commit it again on blur
    if (Math.abs(v - last) > 1e-12 || text !== bound) { last = v; bound = text; give(v, text); } // jumpstart-3d: parameters
    inp.value = bound || show(v); // jumpstart-3d: parameters
    inp.classList.toggle("fx", !!bound); // jumpstart-3d: parameters
  };
  inp.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") {
      commit(); inp.select();
      // Enter in a tool's dialog applies the change, like pressing OK
      if (!inp.classList.contains("bad") && inp.closest("#cmd")) app.submitCommand();
    }
    else if (e.key === "Escape") { inp.value = bound || show(last); inp.blur(); } // jumpstart-3d: parameters
    else if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      const cur = parseLength(inp.value);
      const s = (e.shiftKey ? 10 : e.altKey ? 0.1 : 1) * step * (e.key === "ArrowUp" ? 1 : -1);
      inp.value = show(Math.max(min, Math.min(max, (isFinite(cur) ? cur : last) + s)));
      commit();
    }
  });
  if (live) inp.addEventListener("input", () => { const { v, text } = read(inp.value); if (isFinite(v) && v >= min && v <= max) { inp.classList.remove("bad"); inp.classList.toggle("fx", !!text); last = v; bound = text; give(v, text); } }); // jumpstart-3d: parameters
  inp.addEventListener("change", commit);
  inp.addEventListener("focus", () => inp.select());
  inp.setValue = (v) => { // jumpstart-3d: parameters; and typed text that already says this value ("12.", "w/2") stays as typed
    const typing = document.activeElement === inp && (own || Math.abs(read(inp.value).v - v) < 1e-9);
    last = v; bound = null; inp.classList.remove("fx");
    if (!typing) inp.value = show(v);
  };
  void unit; void angle;
  return inp;
};

// jumpstart-3d: parameters. resolve(text) can replace the length parser; onOk also gets the typed text
app.promptValue = function ({ at, label, value, onOk, onCancel, unit = getUnit(), resolve }) {
  const vpEl = $("viewport");
  vpEl.querySelector(".prompt")?.remove();
  const inp = el("input", { class: "num", value, type: "text", inputmode: "decimal", id: "prompt-value" });
  const box = el("div", { class: "prompt", style: { left: Math.min(at[0] + 12, vpEl.clientWidth - 160) + "px", top: Math.min(at[1] + 12, vpEl.clientHeight - 50) + "px" } }, el("span", {}, label), inp);
  vpEl.append(box);
  inp.focus();
  inp.select();
  let done = false;
  const close = (ok) => { if (done) return; done = true; box.remove(); app.vp.canvas.focus(); if (!ok && onCancel) onCancel(); };
  inp.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Enter") { const v = resolve ? resolve(inp.value) : parseLength(inp.value, unit); if (isFinite(v)) { close(true); onOk(v, inp.value); } else inp.classList.add("bad"); }
    if (e.key === "Escape") close(false);
  });
  inp.addEventListener("blur", () => setTimeout(() => box.isConnected && close(false), 150));
};

// ------------------------------------------------------------------ keyboard
import { initEscapeKey } from "./escapekey.js"; // jumpstart-3d: Escape and dialogs (imported here, not at the top, so the JumpStart original's import list merges cleanly)
// jumpstart-3d: keyboard access. true from a mouse press until the next key press: a button focused this way still hands Tab to the size box (:focus-visible cannot tell, the browser has already seen the key)
let focusByMouse = false, keyAfterMouse = false;
document.addEventListener("pointerdown", () => { focusByMouse = true; }, true);
document.addEventListener("keydown", () => { keyAfterMouse = focusByMouse; focusByMouse = false; }, true); // keyAfterMouse: this key is the first one since the press
function onKey(e) {
  if (app.escapeLayer && app.escapeLayer(e)) return; // jumpstart-3d: Escape and dialogs
  if (app.mode === "chisel") return; // Chisel has its own keys (in its frame)
  const tag = (e.target.tagName || "").toLowerCase();
  if (tag === "input" || tag === "select" || tag === "textarea") return;
  if (document.querySelector(".modal-back")) return;
  // the 3D Print Sim never changes the design: only view keys work there
  if (app.simLock) {
    if (e.key === "Home") { app.vp.setView("home", app.scene.allBox()); return; }
    if (e.key === " ") { e.preventDefault(); app.advanced.printSim && app.advanced.printSim.togglePlay(); return; }
    if (["Delete", "Backspace", "Enter"].includes(e.key) || ((e.ctrlKey || e.metaKey) && /^[zyxcvdgal]$/i.test(e.key))) e.preventDefault();
    return;
  }
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && k === "z") { e.preventDefault(); e.shiftKey ? app.redo() : app.undo(); return; }
  if (mod && k === "y") { e.preventDefault(); app.redo(); return; }
  if (mod && k === "s") { e.preventDefault(); app.projects.saveVersion(); return; }
  if (e.key === "?") { e.preventDefault(); app.showShortcuts(); return; }
  if (!mod && e.shiftKey && k === "s" && !app.sketcher.active) { e.preventDefault(); app.setSnap(!app.snapOn); return; }
  if (app.mode === "arch") { if (app.arch.key(e)) e.preventDefault(); return; }
  if (app.sketcher.active) {
    if (app.sketcher.typeKey(e)) return;
    if (/^[0-9.\-]$/.test(e.key) && !app.sketcher.input.root.hidden) return;
    if (e.key === "Escape") { if (!app.sketcher.escape()) app.exitSketch(); e.preventDefault(); return; }
    if (e.key === "Enter") { if (app.sketcher.state) app.sketcher.commitTyped(); else app.exitSketch(); return; }
    if (e.key === "Delete" || e.key === "Backspace") { app.sketcher.deleteSelection(); e.preventDefault(); return; }
    if (/^Arrow/.test(e.key) && !mod && app.sketcher.nudge(e)) { e.preventDefault(); return; }
    const map = { l: "line", r: "rect*", c: "circle", a: "arc3", p: "polygon", h: "freehand", t: "trim", d: "dim", s: "select" };
    if (!mod && (k === "e" || k === "q")) { e.preventDefault(); app.quickExtrude(); return; }
    if (!mod && e.shiftKey && k === "t") { app.sketcher.setTool("text"); return; }
    if (!mod && map[k]) { app.sketcher.setTool(map[k]); return; }
    if (!mod && !e.altKey && !e.shiftKey && k === "g") { app.setGridShown(app.gridOff); return; } // jumpstart-3d: the Grid button's tooltip names this key
    if (!mod && k === "x") { app.sketcher.toggleConstruction(); return; }
    if (!mod && !e.shiftKey && k === "m") { app.sketcher.setTool("mirror"); return; } // jumpstart-3d: sketch mirror
    if (k === "f" && e.shiftKey) { app.fit(); return; }
    return;
  }
  // typing a number while a tool is open goes straight into its main value (Extrude's distance)
  if (app.command && app.command.typeInto && !mod && /^[0-9.\-]$/.test(e.key)) {
    const inp = app.command.typeInto();
    if (inp && inp.isConnected) { inp.focus(); inp.select(); return; } // the key then lands in the field
  }
  // Enter applies the open tool (unless a dialog button has focus; Enter presses that button)
  if (e.key === "Enter" && app.command && !e.target.closest?.("#cmd button")) { e.preventDefault(); app.submitCommand(); return; }
  if (e.key === "Escape") {
    if (app.command) { app.command.cancel(); return; }
    app.select([]);
    return;
  }
  if (e.key === "Home") { app.vp.setView("home", app.scene.allBox()); return; }
  if (!mod && k === "e" && !e.shiftKey && !e.altKey) { e.preventDefault(); app.quickExtrude(); return; }
  if (!mod && !e.altKey && !e.shiftKey && k === "g") { e.preventDefault(); app.setGridShown(app.gridOff); return; } // jumpstart-3d: the Grid button's tooltip names this key
  // the open tool can use the arrow keys (Move / Copy moves with them, and turns with , and .)
  if (app.command && app.command.arrowKey && /^Arrow/.test(e.key) && app.command.arrowKey(e)) { e.preventDefault(); return; }
  if (app.command && app.command.turnKey && (e.code === "Comma" || e.code === "Period") && app.command.turnKey(e)) { e.preventDefault(); return; }
  // jumpstart-3d: keyboard access. Tab (type a size on the selected shape) goes to the shape only while the view or the page has the focus, or a button the mouse just clicked; a button the keyboard reached, and anything in the import note, keeps Tab as the browser moves it
  if (e.key === "Tab" && e.target !== app.vp.canvas && e.target !== document.body && e.target !== document.documentElement && (e.target.closest?.("#toasts") || !keyAfterMouse)) return;
  const handled = app.mode === "beginner" ? app.beginner.key(e) : app.advanced.key(e);
  if (handled) e.preventDefault();
}

if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
else boot();

// Our addition: the app and its document store on window, as the author's app/test/dbg.js
// exposed them for his Playwright scripts. The regression tests in test/ drive both builds through these.
window.__app = app; window.__store = store; window.__findBody = findBody;

// jumpstart-3d: scripting bridge. window.JS3D, documented in BRIDGE.md; does nothing until a script calls it.
initBridge(app);
initCodeCad(app); // jumpstart-3d: Code CAD. the Code CAD… menu entry and app.codeCad; nothing runs until Build or Update
initRunScript(app); // jumpstart-3d: run script. the Run script… menu entry; runs a chosen .js file with JS3D in scope
initChat(app); // jumpstart-3d: chat inside the app. the AI button and panel; idle until clicked
initReport(app); // jumpstart-3d: report. Report a problem (Open/Export menu and About); the app sends nothing
initShareLink(app); // jumpstart-3d: share link. Share link… and Import shared link (Open/Export menu); the link stays in the address, nothing is uploaded
