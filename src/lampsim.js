// Lamp Maker's "Light it up" view: the lamp in a room (on a desk, on the floor, clamped to a
// table or hung from the ceiling) with the bulb switched on. A real light at the bulb casts
// shadows, so the shade throws a pool of light (and patterns cut in the shade show on the walls);
// the shade glows a little. Turn round it in 3D, dim it, change the light colour and the time of
// day, and save a picture.
import * as THREE from "three";
import { el } from "./util.js";

const COLORS = [["warm", "Warm (2700K)", "#ffc98a"], ["soft", "Soft white (3000K)", "#ffd9a8"], ["neutral", "Neutral (4000K)", "#fff1de"], ["day", "Daylight (6500K)", "#eef4ff"], ["red", "Red", "#ff5a4a"], ["green", "Green", "#5dff7a"], ["blue", "Blue", "#5a8bff"], ["purple", "Purple", "#c06bff"]];
const TIMES = [["night", "Night"], ["evening", "Evening"], ["day", "Day"]];

// parts: [{ geometry (world mm), color, glow (the shade) }], lamp: lampParts() result placed in the
// world by M (a THREE.Matrix4), so the light and the room line up with the parts
export function openLampSim(parts, lamp, M) {
  document.getElementById("lamp-sim")?.remove();
  const st = { on: true, bright: 70, color: "warm", time: "evening", glow: true };
  const wrap = el("div", { id: "lamp-sim", role: "dialog", "aria-modal": "true", "aria-label": "Light it up", style: { position: "fixed", inset: "0", zIndex: "3000", background: "rgba(10,14,20,.6)", display: "flex", alignItems: "center", justifyContent: "center" } });
  const box = el("div", { style: { width: "min(1180px,97vw)", height: "min(760px,94vh)", background: "var(--panel,#fff)", color: "var(--text,#1b2330)", borderRadius: "12px", display: "flex", overflow: "hidden", boxShadow: "0 12px 40px rgba(0,0,0,.35)", flexWrap: "wrap" } });
  const side = el("div", { style: { width: "270px", minWidth: "230px", padding: "14px", overflowY: "auto", borderRight: "1px solid var(--line,#d6dbe3)", display: "flex", flexDirection: "column", gap: "9px", fontSize: "13px", maxHeight: "100%" } });
  const view = el("div", { style: { flex: "1", minWidth: "300px", position: "relative", background: "#111", touchAction: "none", height: "100%" } });
  box.append(side, view); wrap.append(box);
  // jumpstart-3d: the room has the keyboard while it is open: letters don't start tools behind it, and closing gives the focus back
  const before = document.activeElement;
  wrap.tabIndex = -1; wrap.style.outline = "none";
  wrap.addEventListener("keydown", (e) => e.stopPropagation());
  document.body.append(wrap); wrap.focus();

  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  view.append(renderer.domElement);
  renderer.domElement.style.cssText = "width:100%;height:100%;display:block";
  renderer.domElement.id = "lamp-sim-canvas";
  const scene = new THREE.Scene();
  // the room is built in metres (lights fall off the real way); the lamp's parts are in mm
  const world = new THREE.Group(); world.scale.setScalar(0.001); scene.add(world);

  // ---- where things are (mm, the lamp's own frame placed by M)
  const Mi = M.clone();
  const at = (p) => new THREE.Vector3(...p).applyMatrix4(Mi);
  const lampBox = new THREE.Box3();
  for (const p of parts) { p.geometry.computeBoundingBox(); lampBox.union(p.geometry.boundingBox); }
  const lc = lampBox.getCenter(new THREE.Vector3()), ls = lampBox.getSize(new THREE.Vector3());
  // the room: floor at 0, walls behind and to the left, ceiling at 2500
  const room = lamp.room, CEIL = 2500, TABLE = 740;
  // move the lamp into the room: on a desk, on the floor, clamped to a table, from the ceiling
  let lift = 0;
  if (room === "desk") lift = TABLE - lampBox.min.z;
  else if (room === "floor") lift = -lampBox.min.z;
  else if (room === "clamp") lift = TABLE - at([0, 0, lamp.tableZ]).z;
  else lift = CEIL - (lamp.ceilZ != null ? at([0, 0, lamp.ceilZ]).z : lampBox.max.z);
  const shift = new THREE.Vector3(-lc.x, -lc.y, lift);
  const lampG = new THREE.Group(); lampG.position.copy(shift); world.add(lampG);
  const mats = [];
  for (const p of parts) {
    const glow = !!p.glow;
    const m = new THREE.MeshStandardMaterial({ color: p.color, roughness: glow ? 0.9 : 0.5, metalness: p.metal ? 0.6 : 0.05, side: THREE.DoubleSide, emissive: new THREE.Color(0), emissiveIntensity: 1 });
    m.userData.glow = glow; mats.push(m);
    const mesh = new THREE.Mesh(p.geometry, m);
    mesh.castShadow = true; mesh.receiveShadow = !glow;
    lampG.add(mesh);
  }
  // the room's pieces
  const roomG = new THREE.Group(); world.add(roomG);
  const plane = (w, h, color, rough = 0.85) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ color, roughness: rough })); m.receiveShadow = true; return m; };
  const R = 2000;
  const floor = plane(2 * R, 2 * R, "#8a6a4b", 0.7); roomG.add(floor);
  const back = plane(2 * R, CEIL, "#d9d2c6"); back.rotation.x = Math.PI / 2; back.position.set(0, 900, CEIL / 2); roomG.add(back);
  const left = plane(2 * R, CEIL, "#cfd6d9"); left.rotation.set(Math.PI / 2, Math.PI / 2, 0); left.position.set(-1300, 0, CEIL / 2); roomG.add(left);
  const ceil = plane(2 * R, 2 * R, "#f1efe9"); ceil.rotation.x = Math.PI; ceil.position.z = CEIL; roomG.add(ceil);
  const boxM = (w, d, h, color, x, y, z, rough = 0.6) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, d, h), new THREE.MeshStandardMaterial({ color, roughness: rough })); m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true; roomG.add(m); return m; };
  if (room === "desk" || room === "clamp" || room === "ceiling") {
    // a table (under a hanging lamp too, like a dining table), with legs
    const tw = 1300, td = 700, tt = room === "clamp" ? Math.max(10, lamp.o.tableT || 25) : 30;
    let tx = 0;
    if (room === "clamp") tx = at([lamp.clampEdge || 0, 0, 0]).x + shift.x + tw / 2;
    if (room === "ceiling") { /* hanging over the middle of the table */ }
    const top = boxM(tw, td, tt, "#a77b52", tx, 0, TABLE - tt / 2, 0.55);
    for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) boxM(50, 50, TABLE - tt, "#7d5a3a", tx + a * (tw / 2 - 60), b * (td / 2 - 60), (TABLE - tt) / 2);
    if (room !== "clamp") { boxM(160, 220, 18, "#e9e4da", tx + 260, -90, TABLE + 9, 0.9); boxM(70, 70, 95, "#c9534a", tx - 300, 60, TABLE + 47, 0.4); }
    void top;
  } else {
    // a chair beside a floor lamp
    boxM(560, 560, 420, "#6b7f91", 520, 120, 210, 0.8);
    boxM(560, 110, 520, "#6b7f91", 520, 380, 680, 0.8);
  }
  // a hanging lamp's cable (not a printed part): from the canopy down to the holder
  if (lamp.cable) {
    const a = at(lamp.cable.a).add(shift), b = at(lamp.cable.b).add(shift), len = a.distanceTo(b);
    if (len > 1) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(lamp.o.cableD / 2 || 3, lamp.o.cableD / 2 || 3, len, 10), new THREE.MeshStandardMaterial({ color: "#222", roughness: 0.6 }));
      c.position.copy(a.clone().add(b).multiplyScalar(0.5)); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); c.castShadow = true;
      world.add(c);
    }
  }
  // ---- the light
  const lt = lamp.light;
  const bulbP = lt.kind === "strip" ? at(lt.a).add(at(lt.b)).multiplyScalar(0.5) : at(lt.p);
  bulbP.add(shift);
  const dir = new THREE.Vector3(...lt.d).transformDirection(Mi).normalize();
  const amb = new THREE.HemisphereLight(0xdfe8ff, 0x3a2f28, 0.2); amb.position.set(0, 0, 1); scene.add(amb);
  const sky = new THREE.DirectionalLight(0xffffff, 0); sky.position.set(-1.2, -1.5, 2.2); scene.add(sky);
  let key;
  if (lt.kind === "spot" || lt.kind === "flood") {
    key = new THREE.SpotLight(0xffffff, 1, 0, lt.kind === "spot" ? 0.42 : 1.05, 0.5, 2);
    key.target.position.copy(bulbP.clone().add(dir.clone().multiplyScalar(1000)).multiplyScalar(0.001)); scene.add(key.target);
    key.shadow.mapSize.set(1024, 1024);
  } else {
    key = new THREE.PointLight(0xffffff, 1, 0, 2);
    key.shadow.mapSize.set(1024, 1024);
  }
  key.position.copy(bulbP.clone().multiplyScalar(0.001));
  key.castShadow = true; key.shadow.bias = -0.002; key.shadow.radius = 3;
  key.shadow.camera.near = 0.02; key.shadow.camera.far = 8;
  scene.add(key);
  // the bulb you can see (a glowing ball, or a glowing column for an LED strip)
  const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  let bulbMesh;
  if (lt.kind === "strip") {
    const a = at(lt.a).add(shift), b = at(lt.b).add(shift), len = a.distanceTo(b);
    bulbMesh = new THREE.Mesh(new THREE.CylinderGeometry(lt.r + 1.5, lt.r + 1.5, len, 24, 1, true), bulbMat);
    bulbMesh.position.copy(a.clone().add(b).multiplyScalar(0.5));
    bulbMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
  } else if (lt.kind === "bulb") {
    bulbMesh = new THREE.Mesh(new THREE.SphereGeometry(lt.r * 0.95, 24, 16), bulbMat);
    bulbMesh.position.copy(bulbP);
  } else {
    bulbMesh = new THREE.Mesh(new THREE.CircleGeometry(lt.r * 0.95, 32), bulbMat);
    bulbMesh.position.copy(bulbP.clone().sub(dir.clone().multiplyScalar(lt.kind === "spot" ? 2 : 1)));
    bulbMesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir);
  }
  world.add(bulbMesh);
  // a soft halo round the bulb
  const halo = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 128;
    const g = c.getContext("2d"), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, "rgba(255,255,255,0.9)"); gr.addColorStop(0.25, "rgba(255,255,255,0.35)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    s.scale.setScalar(Math.max(140, lt.r * 6)); s.position.copy(bulbP); world.add(s); return s;
  })();

  const apply = () => {
    const col = new THREE.Color((COLORS.find((c) => c[0] === st.color) || COLORS[0])[2]);
    const k = st.on ? st.bright / 100 : 0;
    // about a 60 W-like LED at full: candela in metres
    key.color.copy(col); key.intensity = (lt.kind === "spot" ? 14 : lt.kind === "flood" ? 6 : lt.kind === "strip" ? 4 : 5) * k * k;
    key.visible = k > 0;
    bulbMat.color.copy(k > 0 ? col.clone().lerp(new THREE.Color(0xffffff), 0.55) : new THREE.Color(0x9a9a9a));
    halo.visible = k > 0; halo.material.color.copy(col); halo.material.opacity = 0.35 + 0.65 * k;
    for (const m of mats) { if (m.userData.glow) { m.emissive.copy(col); m.emissiveIntensity = st.glow ? 0.55 * k : 0; } }
    const t = st.time;
    amb.intensity = t === "day" ? 2.6 : t === "evening" ? 1.1 : 0.22;
    amb.color.set(t === "day" ? 0xeef4ff : 0xb8c4e0);
    sky.intensity = t === "day" ? 2.2 : 0;
    scene.background = new THREE.Color(t === "day" ? "#bcd3ea" : t === "evening" ? "#2a3142" : "#07090d");
    renderer.toneMappingExposure = t === "day" ? 0.9 : 1.0;
    draw();
  };

  // ---- camera: turn round the lamp
  const cam = new THREE.PerspectiveCamera(42, 1, 0.01, 50);
  cam.up.set(0, 0, 1);
  const hanging = room === "ceiling";
  const lampMid = new THREE.Vector3(0, 0, hanging ? (TABLE + lampBox.min.z + lift) / 2 : lampBox.min.z + lift + ls.z * 0.5).multiplyScalar(0.001);
  let az = -1.9, el2 = hanging ? 0.12 : 0.3, dist = hanging ? 2.6 : Math.max(1.3, Math.min(5, Math.max(ls.x, ls.y, ls.z) * 0.001 * 4.2));
  const place = () => {
    cam.position.set(lampMid.x + dist * Math.cos(el2) * Math.cos(az), lampMid.y + dist * Math.cos(el2) * Math.sin(az), Math.max(0.15, Math.min(2.4, lampMid.z + dist * Math.sin(el2))));
    cam.lookAt(lampMid);
  };
  let pending = 0;
  const draw = () => { if (pending) return; pending = requestAnimationFrame(() => { pending = 0; renderer.render(scene, cam); }); };
  const resize = () => { const w = view.clientWidth || 600, h = view.clientHeight || 400; renderer.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); draw(); };
  const pts = new Map(); let pinch0 = 0;
  view.addEventListener("pointerdown", (e) => { pts.set(e.pointerId, [e.clientX, e.clientY]); view.setPointerCapture(e.pointerId); if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  view.addEventListener("pointermove", (e) => {
    const p = pts.get(e.pointerId); if (!p) return;
    if (pts.size === 2) { pts.set(e.pointerId, [e.clientX, e.clientY]); const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch0) dist = Math.max(0.3, Math.min(6, dist * (pinch0 / d))); pinch0 = d; place(); draw(); return; }
    az -= (e.clientX - p[0]) * 0.008; el2 = Math.max(-0.6, Math.min(1.35, el2 + (e.clientY - p[1]) * 0.006));
    pts.set(e.pointerId, [e.clientX, e.clientY]); place(); draw();
  });
  const up = (e) => { pts.delete(e.pointerId); pinch0 = 0; };
  view.addEventListener("pointerup", up); view.addEventListener("pointercancel", up);
  view.addEventListener("wheel", (e) => { e.preventDefault(); dist = Math.max(0.3, Math.min(6, dist * Math.exp(e.deltaY * 0.001))); place(); draw(); }, { passive: false });
  const ro = new ResizeObserver(resize); ro.observe(view);

  // ---- the panel
  const close = () => { cancelAnimationFrame(pending); ro.disconnect(); for (const p of parts) p.geometry.dispose(); renderer.dispose(); renderer.forceContextLoss(); wrap.remove(); document.removeEventListener("keydown", onKey, true); if (before && before.isConnected) before.focus(); }; // jumpstart-3d: the graphics context goes at once (phones allow only a few); focus back
  const onKey = (e) => { if (e.key === "Escape") { e.stopPropagation(); close(); } };
  document.addEventListener("keydown", onKey, true);
  const seg = (id, opts, val, fn) => { const s = el("div", { class: "seg", id }); const paint = (v) => { for (const b of s.children) b.setAttribute("aria-pressed", String(b.dataset.v === v)); }; for (const [v, label] of opts) s.append(el("button", { type: "button", "data-v": v, onclick: () => { fn(v); paint(v); } }, label)); paint(val); return s; };
  const lab = (t) => el("div", { style: { fontWeight: "600", marginTop: "4px" } }, t);
  const onBtn = el("button", { class: "btn primary", id: "ls-on", type: "button", onclick: () => { st.on = !st.on; onBtn.textContent = st.on ? "Turn off" : "Turn on"; apply(); } }, "Turn off");
  const bright = el("input", { type: "range", id: "ls-bright", min: 5, max: 100, value: st.bright, oninput: () => { st.bright = +bright.value; apply(); } });
  const csel = el("select", { class: "num", id: "ls-color", onchange: () => { st.color = csel.value; apply(); } }, ...COLORS.map(([v, l]) => el("option", { value: v, selected: v === st.color }, l)));
  const glow = el("label", { class: "check" }, el("input", { type: "checkbox", id: "ls-glow", checked: st.glow, onchange: (e) => { st.glow = e.target.checked; apply(); } }), "The shade glows (thin, light plastic)");
  const pic = el("button", { class: "btn", id: "ls-pic", type: "button", onclick: () => {
    renderer.render(scene, cam);
    const a = document.createElement("a"); a.download = "lamp.png"; a.href = renderer.domElement.toDataURL("image/png"); a.click();
  } }, "Save a picture");
  side.append(
    el("div", { style: { fontSize: "16px", fontWeight: "700" } }, "Light it up"),
    el("div", { class: "hint" }, "Drag to look round the lamp; pinch or scroll to come closer."),
    onBtn, lab("Brightness"), bright, lab("Light colour"), csel, lab("Time of day"), seg("ls-time", TIMES, st.time, (v) => { st.time = v; apply(); }), glow,
    el("div", { class: "hint", style: { marginTop: "4px" } }, "Patterns cut in the shade throw their shapes on the walls. Printed plastic softens near hot bulbs: use LED bulbs (they stay cool)."),
    pic, el("button", { class: "btn", id: "ls-close", type: "button", onclick: close }, "Close"));
  resize(); place(); apply();
  return { close, state: st, scene, renderer, draw: () => renderer.render(scene, cam), light: key };
}
