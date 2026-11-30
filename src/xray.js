// X-Ray: everything in front of the point the view turns around goes see-through, and stays
// see-through as the view moves, so you can look (and work) inside a design: zoom toward a
// spot inside a part and the walls in the way fade. Faded walls let clicks through, so faces,
// edges and holes behind them can be picked, sketched on and changed with any tool. Depth sets
// how far in front of that point things fade. Nothing in the design changes; only the view.
// The fade is a fine screen-door pattern (no sorting of see-through layers, so depth stays right).
import * as THREE from "three";

const PREF = "jumpstart3d.xray.depth";

export function initXRay(app, vp, scene) {
  const U = { xrOn: { value: 0 }, xrTz: { value: 0 }, xrA: { value: 0 }, xrB: { value: 1 } };
  const minMesh = { value: 0.16 }, minLine = { value: 0.45 };
  let on = false, depth = 0.02;
  try { const d = parseFloat(localStorage.getItem(PREF)); if (isFinite(d)) depth = Math.max(-0.5, Math.min(0.5, d)); } catch (e) {}
  let cut = 0, band = 1; // in view units, from the focus point toward the eye

  // ---- the shader change, added to every body material (it does nothing while X-Ray is off)
  const VERT = "varying float vXrZ;\n";
  const FRAG = `uniform float xrOn; uniform float xrTz; uniform float xrA; uniform float xrB; uniform float xrMin; varying float vXrZ;
float xrBayer(vec2 p) { int x = int(mod(p.x, 4.0)), y = int(mod(p.y, 4.0)); int i = x + y * 4;
  float m[16] = float[16](0., 8., 2., 10., 12., 4., 14., 6., 3., 11., 1., 9., 15., 7., 13., 5.); return (m[i] + 0.5) / 16.0; }
`;
  function patch(m, isLine) {
    if (!m || m.userData.xrWrap === m.onBeforeCompile) return;
    const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
    const wrap = function (sh, r) {
      if (prev) prev.call(this, sh, r);
      Object.assign(sh.uniforms, U, { xrMin: isLine ? minLine : minMesh });
      sh.vertexShader = VERT + sh.vertexShader.replace("#include <project_vertex>", "#include <project_vertex>\n  vXrZ = mvPosition.z;");
      sh.fragmentShader = FRAG + sh.fragmentShader.replace("#include <clipping_planes_fragment>", `#include <clipping_planes_fragment>
  if (xrOn > 0.5) { float xa = mix(1.0, xrMin, smoothstep(xrA, xrB, vXrZ - xrTz)); if (xa < 0.999 && xa <= xrBayer(gl_FragCoord.xy)) discard; }`);
    };
    m.onBeforeCompile = wrap;
    const k0 = prevKey && prevKey !== THREE.Material.prototype.customProgramCacheKey ? prevKey : null;
    m.customProgramCacheKey = function () { return (k0 ? k0.call(this) : "") + "|xr" + (isLine ? "L" : "M"); };
    m.userData.xrWrap = wrap;
    m.needsUpdate = true;
  }
  function patchAll() {
    for (const v of scene.views.values()) {
      if (v.mesh) for (const m of [].concat(v.mesh.material)) patch(m, false);
      if (v.edges) patch(v.edges.material, true);
    }
  }

  const cadMode = () => (app.mode === "beginner" || app.mode === "advanced") && !(app.gameStudio && app.gameStudio.isOpen);
  const live = () => on && cadMode();
  // where the fade starts, worked out before each frame from the camera
  vp.afterRender.add(() => {
    const L = live();
    U.xrOn.value = L ? 1 : 0;
    if (!L) return;
    patchAll();
    const cam = vp.camera; cam.updateMatrixWorld();
    const tz = vp.view.target.clone().applyMatrix4(cam.matrixWorldInverse).z;
    const s = Math.max(1, vp.view.dist);
    cut = depth * s; band = 0.06 * s;
    U.xrTz.value = tz; U.xrA.value = cut; U.xrB.value = cut + band;
  });
  // is this world point in the faded part (so a click goes through it)?
  function faded(p) {
    if (!live()) return false;
    const cam = vp.camera;
    const z = p.clone().applyMatrix4(cam.matrixWorldInverse).z;
    return z - U.xrTz.value > cut + band * 0.5;
  }
  // clicks pass through faded walls: every pick of a body's faces goes through Mesh.raycast
  const orig = THREE.Mesh.prototype.raycast;
  THREE.Mesh.prototype.raycast = function (rc, out) {
    if (!live() || !(this.userData && (this.userData.bodyView || this.userData.base))) return orig.call(this, rc, out);
    const tmp = [];
    orig.call(this, rc, tmp);
    for (const h of tmp) if (!faded(h.point)) out.push(h);
  };
  scene.xrayFaded = faded;

  // ---- the chip in the view: on, how deep, off
  const chip = document.createElement("div");
  chip.className = "xray-chip"; chip.id = "xray-chip"; chip.hidden = true;
  chip.innerHTML = `<span class="dot"></span><b>X-Ray</b><label title="How far in front of the point the view turns around things go see-through">Depth <input type="range" id="xray-depth" min="-50" max="50" step="1" value="${Math.round(depth * 100)}"></label><span class="xr-hint">Zoom toward a spot to see inside; faded walls let clicks through</span><button class="xbtn" id="xray-off" title="Turn X-Ray off" aria-label="Turn X-Ray off">✕</button>`;
  const host = document.getElementById("section-chip");
  if (host) host.after(chip); else vp.labels.parentElement.append(chip);
  chip.addEventListener("pointerdown", (e) => e.stopPropagation());
  chip.querySelector("#xray-depth").addEventListener("input", (e) => { depth = -(+e.target.value) / 100; try { localStorage.setItem(PREF, String(depth)); } catch (er) {} vp.request(); });
  // (the slider reads "deeper" to the right: further right fades more)
  chip.querySelector("#xray-depth").value = String(Math.round(-depth * 100));
  chip.querySelector("#xray-off").onclick = () => set(false);

  function set(v) {
    on = !!v;
    chip.hidden = !on;
    for (const b of document.querySelectorAll('[data-tool="xray"], #ad-xray')) { b.classList.toggle("on", on); b.setAttribute("aria-pressed", on); }
    if (on) patchAll();
    vp.request();
    if (on && app.toast) app.toast("X-Ray on: things in front of the view's center fade. Zoom toward what you want to reach; you can click through the faded walls.");
  }
  return { get on() { return on; }, set, toggle: () => set(!on), faded, get depth() { return depth; }, setDepth(d) { depth = Math.max(-0.5, Math.min(0.5, d)); chip.querySelector("#xray-depth").value = String(Math.round(-depth * 100)); vp.request(); } };
}
