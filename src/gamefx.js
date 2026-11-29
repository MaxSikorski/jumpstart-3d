// Particle effects for Game Studio games: sparkles, poofs, hits, dust, confetti, explosions,
// magic, hearts, and continuous emitters (fire, smoke, snow, rain, bubbles, fireflies, fountain).
// One pooled THREE.Points per blend mode, drawn with a tiny shader (per-particle size, colour
// and fade), so hundreds of particles cost two draw calls. THREE is passed in.

// p: count (burst) or rate per second (emitter); life [min, max] s; speed [min, max]; up: extra
// upward speed; g: gravity (+ pulls down); size [start, end]; cols: colours picked at random;
// add: additive blending (glows); spread: emitter area radius; drag: slows each second (0..1)
export const FX = {
  sparkle: { name: "Sparkle", n: 16, life: [0.4, 0.8], speed: [1.5, 4], up: 2, g: 4, size: [0.35, 0], cols: ["#fff6b0", "#ffd84a", "#ffffff"], add: true },
  coin: { name: "Coin twinkle", n: 10, life: [0.3, 0.6], speed: [1, 3], up: 2.5, g: 3, size: [0.3, 0], cols: ["#ffe066", "#fff6c8"], add: true },
  poof: { name: "Poof", n: 14, life: [0.35, 0.6], speed: [1.5, 3.5], up: 0.8, g: -0.5, size: [0.45, 0.9], cols: ["#ffffff", "#e8e8f0", "#d8d8e4"], drag: 0.9 },
  hit: { name: "Hit", n: 12, life: [0.2, 0.4], speed: [3, 6], up: 0, g: 0, size: [0.3, 0], cols: ["#ff5a3c", "#ffb020", "#ffffff"], add: true },
  dust: { name: "Dust", n: 8, life: [0.3, 0.55], speed: [0.8, 2], up: 0.4, g: -0.3, size: [0.25, 0.55], cols: ["#c9b38e", "#b8a27c", "#d8c8a8"], flat: true, drag: 0.85 },
  confetti: { name: "Confetti", n: 90, life: [1.4, 2.4], speed: [3, 8], up: 6, g: 7, size: [0.22, 0.18], cols: ["#e0463c", "#ffcc33", "#3f7fe0", "#4cae4f", "#e86aa8", "#ffffff"], drag: 0.5 },
  explosion: { name: "Explosion", n: 46, life: [0.35, 0.9], speed: [2.5, 7], up: 1, g: 1.5, size: [0.6, 0.1], cols: ["#fff3a0", "#ffb020", "#ff6a20", "#e0463c"], add: true, drag: 0.6 },
  magic: { name: "Magic", n: 22, life: [0.6, 1.1], speed: [0.6, 2], up: 1.6, g: -0.8, size: [0.3, 0], cols: ["#b98cff", "#7fd3ff", "#ffffff", "#ff9be8"], add: true, swirl: 3 },
  heal: { name: "Hearts and healing", n: 14, life: [0.6, 1], speed: [0.4, 1.2], up: 2.2, g: -0.5, size: [0.3, 0.1], cols: ["#5fe08a", "#b8ffcc", "#ff6a8a"], add: true },
  splash: { name: "Splash", n: 20, life: [0.4, 0.8], speed: [2, 4], up: 4, g: 12, size: [0.22, 0.1], cols: ["#7fd3ff", "#c8eeff", "#ffffff"] },
  // continuous: n is particles per second
  fire: { name: "Fire", n: 40, life: [0.4, 0.9], speed: [0.2, 0.7], up: 2.2, g: -0.6, size: [0.55, 0.05], cols: ["#fff3a0", "#ffb020", "#ff6a20", "#e0463c"], add: true, spread: 0.25, loop: true },
  smoke: { name: "Smoke", n: 10, life: [1.4, 2.4], speed: [0.1, 0.4], up: 1.1, g: -0.1, size: [0.4, 1.4], cols: ["#8a8a92", "#a4a4ac", "#6e6e78"], spread: 0.2, loop: true, alpha: 0.55 },
  snow: { name: "Snowfall", n: 40, life: [3, 5], speed: [0, 0.3], up: -1.2, g: 0, size: [0.16, 0.16], cols: ["#ffffff", "#eef6ff"], spread: 8, loop: true, sky: true },
  rain: { name: "Rain", n: 90, life: [0.8, 1.2], speed: [0, 0.1], up: -12, g: 0, size: [0.09, 0.09], cols: ["#9fc8ff", "#c8e0ff"], spread: 8, loop: true, sky: true, alpha: 0.7 },
  bubbles: { name: "Bubbles", n: 8, life: [1.5, 2.5], speed: [0.1, 0.3], up: 1.2, g: -0.2, size: [0.18, 0.3], cols: ["#c8eeff", "#ffffff"], spread: 0.4, loop: true, wobble: 2, alpha: 0.7 },
  fireflies: { name: "Fireflies", n: 6, life: [2, 3.5], speed: [0.2, 0.6], up: 0.1, g: 0, size: [0.2, 0.2], cols: ["#fff27a", "#d8ff6a"], add: true, spread: 3, loop: true, wobble: 1.5, blink: true },
  fountain: { name: "Fountain spray", n: 50, life: [0.8, 1.2], speed: [0.3, 0.8], up: 6, g: 9, size: [0.18, 0.08], cols: ["#7fd3ff", "#c8eeff", "#ffffff"], spread: 0.1, loop: true },
  sparkles: { name: "Sparkle cloud", n: 14, life: [0.5, 1], speed: [0.2, 0.8], up: 0.6, g: -0.2, size: [0.25, 0], cols: ["#fff6b0", "#ffffff", "#ffd84a"], add: true, spread: 0.8, loop: true },
  portal: { name: "Portal swirl", n: 30, life: [0.6, 1], speed: [0.2, 0.5], up: 1, g: -0.3, size: [0.25, 0], cols: ["#b98cff", "#7fd3ff", "#ffffff"], add: true, spread: 0.9, loop: true, swirl: 4, ring: true },
};
export const FX_BURSTS = Object.keys(FX).filter((k) => !FX[k].loop);
export const FX_LOOPS = Object.keys(FX).filter((k) => FX[k].loop);
export const WEATHER = [["none", "None"], ["snow", "Snow"], ["rain", "Rain"], ["fireflies", "Fireflies"], ["sparkles", "Floating sparkles"]];

const VS = `attribute float aSize; attribute float aAlpha; attribute vec3 aCol; varying float vA; varying vec3 vC;
uniform float uScale; uniform float uOrtho;
void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = uOrtho > 0.5 ? aSize * uScale : aSize * uScale / max(0.1, -mv.z); vA = aAlpha; vC = aCol; }`;
const FS = `varying float vA; varying vec3 vC; uniform float uSoft;
void main(){ vec2 d = gl_PointCoord - 0.5; float r = length(d); if (r > 0.5) discard;
  float a = vA * (uSoft > 0.5 ? smoothstep(0.5, 0.05, r) : smoothstep(0.5, 0.38, r)); gl_FragColor = vec4(vC * (uSoft > 0.5 ? 1.0 : 1.0), a); }`;

export function createFX(THREE, scene, is2, cap = 1600) {
  const pools = [true, false].map((add) => {
    const P = new Float32Array(cap * 3), C = new Float32Array(cap * 3), S = new Float32Array(cap), A = new Float32Array(cap);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("aCol", new THREE.BufferAttribute(C, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(S, 1)); g.setAttribute("aAlpha", new THREE.BufferAttribute(A, 1));
    const mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { uScale: { value: 300 }, uOrtho: { value: is2 ? 1 : 0 }, uSoft: { value: add ? 1 : 0 } } });
    const pts = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 20; scene.add(pts);
    return { add, P, C, S, A, g, mat, pts, live: [], n: 0 };
  });
  const tmpC = new THREE.Color();
  const rnd = (a, b) => a + Math.random() * (b - a);
  function spawn(def, x, y, z, k = 1, dir = null) {
    const pool = pools[def.add ? 0 : 1];
    if (pool.live.length >= cap) return;
    const sp = rnd(def.speed[0], def.speed[1]) * k;
    let vx, vy, vz;
    if (dir) { vx = dir[0] * sp; vy = dir[1] * sp; vz = dir[2] * sp; }
    else if (def.flat) { const a = Math.random() * Math.PI * 2; vx = Math.cos(a) * sp; vy = 0; vz = is2 ? 0 : Math.sin(a) * sp; }
    else { const a = Math.random() * Math.PI * 2, b = Math.acos(rnd(-1, 1)); vx = Math.sin(b) * Math.cos(a) * sp; vy = Math.cos(b) * sp; vz = is2 ? 0 : Math.sin(b) * Math.sin(a) * sp; }
    vy += def.up * (0.7 + Math.random() * 0.6) * (def.loop ? 1 : k);
    let ox = 0, oy = 0, oz = 0;
    if (def.spread) {
      if (def.ring) { const a = Math.random() * Math.PI * 2; ox = Math.cos(a) * def.spread; oy = Math.sin(a) * def.spread * (is2 ? 1 : 0) + (is2 ? 0 : Math.random() * def.spread * 2); oz = is2 ? 0 : Math.sin(a) * def.spread * 0.3; }
      else { ox = rnd(-1, 1) * def.spread; oz = is2 ? 0 : rnd(-1, 1) * def.spread; if (is2 && !def.sky) oy = rnd(-0.3, 0.3) * def.spread; }
    }
    tmpC.set(def.cols[(Math.random() * def.cols.length) | 0]);
    const life = rnd(def.life[0], def.life[1]);
    pool.live.push({ x: x + ox, y: y + oy, z: (is2 ? 1.2 : z + oz), vx, vy, vz, t: 0, life, s0: def.size[0] * (0.7 + Math.random() * 0.6) * (k > 1 ? Math.sqrt(k) : 1), s1: def.size[1], r: tmpC.r, g: tmpC.g, b: tmpC.b, def, ph: Math.random() * 6.28, cx: x, cz: z });
  }
  const api = {
    on: true,
    // a one-off burst at a point (k scales size and speed)
    burst(name, x, y, z, k = 1) { const d = FX[name]; if (!d || !api.on) return; const n = Math.round(d.n * Math.min(3, k)); for (let i = 0; i < n; i++) spawn(d, x, y, z, k); },
    // a continuous effect: call every frame with the time step
    emit(name, x, y, z, dt, rate = 1, acc = null) {
      const d = FX[name]; if (!d || !api.on) return 0;
      let a = (acc || 0) + d.n * rate * dt;
      while (a >= 1) { spawn(d, x, y, z, 1); a -= 1; }
      return a;
    },
    update(dt, camera, renderer) {
      const H = renderer ? renderer.domElement.height : 600;
      let scale;
      if (camera.isOrthographicCamera) scale = (H / ((camera.top - camera.bottom) / camera.zoom));
      else scale = H / (2 * Math.tan(((camera.fov || 50) * Math.PI) / 360));
      for (const pool of pools) {
        pool.mat.uniforms.uScale.value = scale;
        const L = pool.live;
        let j = 0;
        for (let i = 0; i < L.length; i++) {
          const q = L[i]; q.t += dt;
          if (q.t >= q.life) continue;
          const d = q.def;
          if (d.drag) { const k = Math.pow(1 - d.drag, dt); q.vx *= k; q.vz *= k; if (!d.g) q.vy *= k; }
          q.vy -= (d.g || 0) * dt;
          if (d.swirl) { const a = d.swirl * dt, dx = q.x - q.cx, dz = (is2 ? 0 : q.z - q.cz); q.x = q.cx + dx * Math.cos(a) - dz * Math.sin(a); if (!is2) q.z = q.cz + dx * Math.sin(a) + dz * Math.cos(a); }
          if (d.wobble) { q.ph += dt * 3; q.x += Math.sin(q.ph) * d.wobble * dt * 0.5; }
          q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
          L[j++] = q;
        }
        L.length = j;
        const n = Math.min(L.length, cap);
        for (let i = 0; i < n; i++) {
          const q = L[i], u = q.t / q.life;
          pool.P[i * 3] = q.x; pool.P[i * 3 + 1] = q.y; pool.P[i * 3 + 2] = q.z;
          pool.C[i * 3] = q.r; pool.C[i * 3 + 1] = q.g; pool.C[i * 3 + 2] = q.b;
          pool.S[i] = q.s0 + (q.s1 - q.s0) * u;
          let a = (q.def.alpha || 1) * (u < 0.15 ? u / 0.15 : 1 - Math.max(0, (u - 0.5) / 0.5));
          if (q.def.blink) a *= 0.5 + 0.5 * Math.sin(q.ph * 2.3);
          pool.A[i] = a;
        }
        pool.g.setDrawRange(0, n);
        for (const k of ["position", "aCol", "aSize", "aAlpha"]) pool.g.attributes[k].needsUpdate = true;
      }
    },
    count() { return pools[0].live.length + pools[1].live.length; },
    clear() { for (const p of pools) p.live.length = 0; },
    dispose() { for (const p of pools) { scene.remove(p.pts); p.g.dispose(); p.mat.dispose(); } },
  };
  return api;
}
