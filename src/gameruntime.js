// Game Studio runtime: plays a game made in Game Studio. The same code runs the studio's Play
// button and the games it exports (a single HTML file, or the desktop / Steam package).
// 2D games use an orthographic camera and sprites, 3D games a perspective camera and models;
// both use the same entities, behaviours and rules. Controls: keyboard, game controllers
// (the standard gamepad layout: detected when plugged in) and on-screen touch controls.
// THREE is passed in, so this file works with the studio's three.js module or a game's own copy.
import { ASSETS, assetSize, buildAsset3D, drawAsset2D } from "./gameassets.js";
import { createFX, FX, FX_BURSTS, FX_LOOPS, WEATHER } from "./gamefx.js";
export { FX, FX_BURSTS, FX_LOOPS, WEATHER };

// ------------------------------------------------------------------ what can be set
export const BEHAVIOURS = {
  player: { name: "Player", icon: "🙂", help: "The one you control. Arrow keys / WASD / left stick / on-screen joystick to move, Space / A to jump, E / B to attack or kick.",
    params: [["style", "How it moves", "select", "auto", [["auto", "Best for this game"], ["platformer", "Run & jump"], ["topdown", "Top-down (walk in any direction)"], ["car", "Drive (car / kart)"]]], ["speed", "Speed", "num", 5], ["jump", "Jump power", "num", 9], ["attack", "Can attack (E / B)", "bool", true]] },
  solid: { name: "Solid", icon: "🧱", help: "Nothing passes through it: walls, floors, platforms. Your own models (houses…) collide by their shape, so doorways and rooms work.", params: [["oneway", "Jump up through it", "bool", false], ["slippery", "Slippery (ice)", "bool", false], ["box", "Just the box around it (own models)", "bool", false]] },
  collect: { name: "Collectible", icon: "🪙", help: "Picked up when touched: gives points (and can give a life or a speed boost).", params: [["points", "Points", "num", 1], ["life", "Extra lives", "num", 0], ["speed", "Speed boost (×, 8 s)", "num", 0]] },
  goal: { name: "Goal", icon: "🏁", help: "Touch it to win (if the game's win rule is 'Reach the goal', or once everything is collected)." },
  hazard: { name: "Hazard", icon: "🔥", help: "Hurts the player: spikes, lava, bombs.", params: [["damage", "Lives lost", "num", 1]] },
  enemy: { name: "Enemy", icon: "👾", help: "Moves on its own and hurts the player. Jump on it or attack it to defeat it.",
    params: [["move", "Movement", "select", "patrol", [["patrol", "Walk back and forth"], ["chase", "Chase the player"], ["none", "Stay put"]]], ["speed", "Speed", "num", 1.5], ["range", "Distance", "num", 3], ["points", "Points when defeated", "num", 2], ["fly", "Flies", "bool", false]] },
  mover: { name: "Moving", icon: "↔️", help: "Moves back and forth (moving platforms carry the player).", params: [["dx", "Move X", "num", 4], ["dy", "Move Y", "num", 0], ["dz", "Move Z", "num", 0], ["time", "Seconds each way", "num", 3]] },
  spin: { name: "Spin", icon: "🔄", help: "Keeps turning.", params: [["speed", "Turns a second", "num", 1]] },
  ball: { name: "Ball", icon: "⚽", help: "Rolls and bounces; the player kicks it by running into it (E / B kicks harder). Score zones count it.", params: [["bounce", "Bounciness", "num", 0.6], ["kick", "Kick power", "num", 9]] },
  scorezone: { name: "Score zone", icon: "🥅", help: "A ball that goes in scores points, then goes back to its start.", params: [["points", "Points", "num", 1]] },
  npc: { name: "Talks", icon: "💬", help: "Shows a message when the player comes close.", params: [["text", "What it says", "text", "Hello!"]] },
  door: { name: "Locked door", icon: "🚪", help: "Opens when the player touches it holding the key of the same colour.", params: [["color", "Key colour", "select", "gold", [["gold", "Gold"], ["red", "Red"], ["blue", "Blue"], ["green", "Green"]]]] },
  key: { name: "Key", icon: "🔑", help: "Picked up when touched; opens locked doors of its colour.", params: [["color", "Colour", "select", "gold", [["gold", "Gold"], ["red", "Red"], ["blue", "Blue"], ["green", "Green"]]]] },
  push: { name: "Pushable", icon: "📦", help: "The player can push it (onto switches, into gaps)." },
  switch: { name: "Switch", icon: "🔘", help: "When the player or a pushed box presses it, everything tagged with its target opens (disappears) or appears.", params: [["target", "Target tag", "text", "gate"], ["action", "Does", "select", "hide", [["hide", "Opens (hides) them"], ["show", "Makes them appear"]]]] },
  checkpoint: { name: "Checkpoint", icon: "🚩", help: "The player comes back here after losing a life." },
  bounce: { name: "Bounce pad", icon: "⤴️", help: "Launches the player up.", params: [["power", "Power", "num", 14]] },
  emitter: { name: "Effect emitter", icon: "✨", help: "Gives off a particle effect all the time while it is shown: fire, smoke, snow, rain, bubbles, fireflies, a fountain, sparkles or a portal swirl. Hide or show it with tags and rules.", params: [["effect", "Effect", "select", "fire", FX_LOOPS.map((k) => [k, FX[k].name])], ["rate", "Amount (×)", "num", 1], ["h", "Height above its base", "num", 0.5]] },
  teleport: { name: "Teleporter", icon: "🌀", help: "Touch it to jump to the object with this tag (give the other pad that tag).", params: [["to", "Goes to tag", "text", "tele2"]] },
  invisible: { name: "Invisible in play", icon: "👻", help: "Shown while you build, hidden while you play: a trigger zone for \"Player touches tag\" rules, or an invisible wall (add Solid)." },
  text: { name: "Floating text", icon: "🔤", help: "A label in the game world.", params: [["text", "Text", "text", "Hello!"], ["size", "Size", "num", 1]] },
};
export const WIN_RULES = [["goal", "Reach the goal"], ["collect", "Collect everything, then reach the goal (or just collect everything if there's no goal)"], ["score", "Reach a score"], ["survive", "Survive until the timer runs out"], ["enemies", "Defeat every enemy"], ["rules", "Only my rules decide"]];
export const SKIES = [["day", "Sunny day"], ["sunset", "Sunset"], ["night", "Starry night"], ["space", "Outer space"], ["cave", "Dark cave"], ["dream", "Candy dream"]];
export const GROUNDS = [["grass", "Grass"], ["sand", "Sand"], ["snow", "Snow"], ["stone", "Stone"], ["field", "Sports turf"], ["none", "None (fall off the edges)"]];
export const MUSIC = [["none", "No music"], ["adventure", "Adventure"], ["happy", "Happy"], ["action", "Action"], ["mystery", "Mystery"], ["retro", "Retro arcade"], ["calm", "Calm"]];
export const CAMERAS = { "3d": [["follow", "Follow behind (drag or Q / E to turn)"], ["top", "From above"], ["side", "From the side (2.5D)"], ["fixed", "Fixed (the view saved in the studio)"]], "2d": [["follow", "Follow the player"], ["fixed", "Fixed (the view saved in the studio)"]] };
export const RULE_WHEN = [["start", "The game starts", ""], ["score", "Score reaches", "num"], ["collected", "Things collected reach", "num"], ["collect-all", "Everything is collected", ""], ["touch", "Player touches tag", "text"], ["timer", "Seconds passed", "num"], ["enemies-gone", "All enemies are defeated", ""], ["checkpoints", "All checkpoints reached", ""], ["lives", "Lives drop to", "num"], ["counter", "The counter reaches", "num"],
  // these happen again and again
  ["every", "Every … seconds (repeats)", "num"], ["defeat", "An enemy is defeated (each time)", ""], ["hurt", "The player is hurt (each time)", ""], ["jump", "The player jumps (each time)", ""], ["key", "A key is pressed (each time)", "text"], ["chance", "Random: … % chance each second", "num"]];
const REPEAT = new Set(["every", "defeat", "hurt", "jump", "key", "chance"]);
export const RULE_DO = [["win", "Win the game", ""], ["lose", "Lose the game", ""], ["message", "Show a message", "text"], ["score", "Add points", "num"], ["show", "Make tag appear", "text"], ["hide", "Make tag disappear", "text"], ["life", "Give lives", "num"], ["sound", "Play a sound", "sound"], ["speed", "Speed the player up (×)", "num"], ["time", "Add seconds to the timer", "num"],
  ["effect", "Play an effect at the player", "effect"], ["effect-tag", "Play a big explosion at tag", "text"], ["counter", "Add to the counter", "num"], ["counter-set", "Set the counter to", "num"], ["teleport", "Move the player to tag", "text"], ["toggle", "Switch tag on / off", "text"], ["shake", "Shake the screen", ""], ["slow", "Slow the enemies down (×)", "num"], ["gravity", "Change gravity (×)", "num"]];
// a rule can also need something to be true: "only if"
export const RULE_IF = [["", "Always"], ["counter", "Counter is at least"], ["score", "Score is at least"], ["lives", "Lives are at least"], ["below", "Counter is below"], ["chance", "Random chance (%)"]];
export const SOUNDS = ["coin", "jump", "hit", "win", "lose", "power", "door", "kick", "goal", "beep", "boom"];

export function blankGame(mode = "3d") {
  return { v: 1, name: mode === "2d" ? "My 2D game" : "My 3D game", mode, entities: [], rules: [], assets: {},
    settings: { title: "", intro: "", camera: "follow", lives: 3, time: 0, win: "goal", winScore: 10, sky: "day", ground: mode === "2d" ? "none" : "grass", music: "adventure", gravity: mode === "2d" ? 32 : 25, zoom: 12, cam: null } };
}
// an entity's behaviours: its own, or its asset's if it never had its own
export function behaviours(game, e) {
  if (e.b) return e.b;
  const mine = e.asset && e.asset.startsWith("mine:") ? game.assets[e.asset.slice(5)] : null;
  return JSON.parse(JSON.stringify((mine ? mine.b : ASSETS[e.asset] && ASSETS[e.asset].b) || {}));
}
let UID = 1;
export const newId = () => "e" + Date.now().toString(36) + (UID++).toString(36);

// ------------------------------------------------------------------ helpers
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
export function entitySize(game, e) {
  const s = e.asset && e.asset.startsWith("mine:") ? ((game.assets[e.asset.slice(5)] || {}).size || [1, 1, 1]) : assetSize(e.asset, game.mode);
  return game.mode === "2d" ? [s[0] * (e.sx ?? 1), s[1] * (e.sy ?? 1), 1] : [s[0] * (e.sx ?? 1), s[1] * (e.sy ?? 1), s[2] * (e.sz ?? 1)];
}
// half sizes in the world, after turning (any angle: the box around the turned box)
export function halfExtents(game, e) {
  const [w, h, d] = entitySize(game, e);
  if (game.mode === "2d") return [w / 2, h / 2, 0.5];
  const a = ((e.ry || 0) * Math.PI) / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  return [(w * c + d * s) / 2, h / 2, (w * s + d * c) / 2];
}
function b64ToBytes(s) { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; }
const arr = (v, T) => (v == null ? null : v instanceof T ? v : typeof v === "string" ? new T(b64ToBytes(v).buffer) : T.from(v));

// ------------------------------------------------------------------ visuals
const texCache = new WeakMap();
function canvasTex(THREE, cv) {
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}
function textCanvas(text, size = 1) {
  const cv = document.createElement("canvas"), g = cv.getContext("2d"), fs = 64;
  g.font = `bold ${fs}px system-ui, sans-serif`;
  const w = Math.min(2048, Math.ceil(g.measureText(text).width) + 40);
  cv.width = w; cv.height = 96;
  g.font = `bold ${fs}px system-ui, sans-serif`; g.textAlign = "center"; g.textBaseline = "middle";
  g.lineWidth = 10; g.strokeStyle = "rgba(0,0,0,.65)"; g.strokeText(text, w / 2, 50); g.fillStyle = "#fff"; g.fillText(text, w / 2, 50);
  return cv;
}
// a game's own asset (imported picture or model, or a sculpt from Chisel) as a THREE object
function buildMine(THREE, game, a, e) {
  const g = new THREE.Group();
  if (!a) return g;
  if (a.kind === "image") {
    const img = new Image(); img.src = a.data;
    const t = new THREE.Texture(img); t.colorSpace = THREE.SRGBColorSpace;
    img.onload = () => { t.needsUpdate = true; };
    const [w, h] = a.size;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.05, side: THREE.DoubleSide }));
    m.position.y = h / 2;
    g.add(m);
    return g;
  }
  const pos = arr(a.pos, Float32Array), idx = arr(a.idx, Uint32Array), col = arr(a.col, Float32Array);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  if (idx && idx.length) geo.setIndex(new THREE.BufferAttribute(idx, 1));
  if (col && col.length === pos.length) geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  const own = e && e.color, useCol = !!col && !own;
  const mat = new THREE.MeshStandardMaterial({ color: useCol ? "#ffffff" : own || a.color || "#c8b8a8", vertexColors: useCol, roughness: 0.7, metalness: 0.05, side: THREE.DoubleSide });
  const n = a.norm || { k: 1, c: [0, 0, 0] };
  let mesh;
  if (a.skel && a.bi && a.bw) {
    const bi = arr(a.bi, Uint16Array), bw = arr(a.bw, Float32Array);
    geo.setAttribute("skinIndex", new THREE.BufferAttribute(bi, 4));
    geo.setAttribute("skinWeight", new THREE.BufferAttribute(bw, 4));
    const B = a.skel.bones, bones = B.map((b) => { const x = new THREE.Bone(); x.name = b.name; return x; }), ix = new Map(B.map((b, i) => [b.name, i]));
    const roots = [];
    B.forEach((b, i) => {
      const p = b.parent != null && ix.has(b.parent) ? ix.get(b.parent) : -1;
      if (p < 0) { bones[i].position.set(b.head[0], b.head[1], b.head[2]); roots.push(bones[i]); }
      else { const pb = B[p]; bones[i].position.set(b.head[0] - pb.head[0], b.head[1] - pb.head[1], b.head[2] - pb.head[2]); bones[p].add(bones[i]); }
    });
    mesh = new THREE.SkinnedMesh(geo, mat);
    for (const r of roots) mesh.add(r);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(bones));
    mesh.frustumCulled = false;
    g.userData.rig = { bones, B, ix, roots, clips: a.clips || [], cur: null, t: 0 };
  } else mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true; mesh.receiveShadow = true;
  const holder = new THREE.Group();
  holder.scale.setScalar(n.k);
  holder.position.set(-n.c[0] * n.k, -n.c[1] * n.k, -n.c[2] * n.k);
  holder.add(mesh);
  g.add(holder);
  return g;
}
// size a game asset to its box: k scale, c the point that goes to (0, 0, 0) (bottom centre)
export function normaliseMine(a, target) {
  const P = arr(a.pos, Float32Array), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (let i = 0; i < P.length; i += 3) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], P[i + k]); hi[k] = Math.max(hi[k], P[i + k]); }
  const ext = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  const k = target.h ? target.h / (ext[1] || 1) : target.max / (Math.max(...ext) || 1);
  a.norm = { k, c: [(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2] };
  a.size = ext.map((v) => +(v * k).toFixed(3));
  return a;
}
// an own model's shape as boxes (for collisions): its surface in small cubes, stacked into
// columns and joined side by side. Relative to the entity's position, turned and sized like it.
export function meshBoxes(game, e, a) {
  const P = arr(a.pos, Float32Array), I = arr(a.idx, Uint32Array), n = a.norm || { k: 1, c: [0, 0, 0] };
  const sx = e.sx ?? 1, sy = e.sy ?? 1, sz = e.sz ?? 1, ang = ((e.ry || 0) * Math.PI) / 180, ca = Math.cos(ang), sa = Math.sin(ang);
  const [W, H, D] = entitySize(game, e);
  let v = Math.max(0.2, Math.max(W, D, H) / 60);
  const V = new Float32Array(P.length);
  for (let i = 0; i < P.length; i += 3) {
    const x = (P[i] - n.c[0]) * n.k * sx, y = (P[i + 1] - n.c[1]) * n.k * sy, z = (P[i + 2] - n.c[2]) * n.k * sz;
    V[i] = x * ca + z * sa; V[i + 1] = y; V[i + 2] = -x * sa + z * ca;
  }
  const tris = I && I.length ? I : Uint32Array.from({ length: P.length / 3 }, (_, i) => i);
  const vox = new Set(), key = (a, b, c) => a + "," + b + "," + c;
  for (let t = 0; t < tris.length; t += 3) {
    const A = tris[t] * 3, B = tris[t + 1] * 3, C = tris[t + 2] * 3;
    const e1 = Math.hypot(V[B] - V[A], V[B + 1] - V[A + 1], V[B + 2] - V[A + 2]), e2 = Math.hypot(V[C] - V[A], V[C + 1] - V[A + 1], V[C + 2] - V[A + 2]), e3 = Math.hypot(V[C] - V[B], V[C + 1] - V[B + 1], V[C + 2] - V[B + 2]);
    const m = Math.min(200, Math.ceil(Math.max(e1, e2, e3) / (v * 0.5)) || 1);
    for (let i = 0; i <= m; i++) for (let j = 0; j <= m - i; j++) {
      const u = i / m, w = j / m, o = 1 - u - w;
      const x = V[A] * o + V[B] * u + V[C] * w, y = V[A + 1] * o + V[B + 1] * u + V[C + 1] * w, z = V[A + 2] * o + V[B + 2] * u + V[C + 2] * w;
      vox.add(key(Math.floor(x / v), Math.floor(y / v), Math.floor(z / v)));
    }
  }
  // columns: runs of cubes one above the other
  const cols = new Map();
  for (const k of vox) { const [a, b, c] = k.split(",").map(Number); const ck = a + "," + c; if (!cols.has(ck)) cols.set(ck, []); cols.get(ck).push(b); }
  const runs = new Map(); // "y0,y1,z" -> [x...]
  for (const [ck, ys] of cols) {
    const [a, c] = ck.split(",").map(Number); ys.sort((p, q) => p - q);
    let s0 = ys[0], prev = ys[0];
    const flush = () => { const rk = s0 + "," + prev + "," + c; if (!runs.has(rk)) runs.set(rk, []); runs.get(rk).push(a); };
    for (let i = 1; i < ys.length; i++) { if (ys[i] === prev + 1) { prev = ys[i]; continue; } flush(); s0 = prev = ys[i]; }
    flush();
  }
  // join runs side by side along x
  const boxes = [];
  for (const [rk, xs] of runs) {
    const [y0, y1, c] = rk.split(",").map(Number); xs.sort((p, q) => p - q);
    let a0 = xs[0], prev = xs[0];
    const out = () => boxes.push({ x: ((a0 + prev + 1) / 2) * v, y: y0 * v, z: (c + 0.5) * v, hx: ((prev - a0 + 1) * v) / 2, hy: ((y1 - y0 + 1) * v) / 2, hz: v / 2 });
    for (let i = 1; i < xs.length; i++) { if (xs[i] === prev + 1) { prev = xs[i]; continue; } out(); a0 = prev = xs[i]; }
    out();
  }
  return boxes;
}

// the look of an entity (no physics): used by the studio and the game
export function buildVisual(THREE, game, e) {
  const mode = game.mode, root = new THREE.Group();
  root.userData.ent = e.id;
  const mine = e.asset && e.asset.startsWith("mine:") ? game.assets[e.asset.slice(5)] : null;
  const def = ASSETS[e.asset];
  const eb = behaviours(game, e);
  if (eb.text) {
    const cv = textCanvas(eb.text.text || "Text"), t = canvasTex(THREE, cv), k = (eb.text.size || 1) * 0.8;
    const sp = new THREE.Mesh(new THREE.PlaneGeometry((cv.width / cv.height) * k, k), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    sp.position.y = k / 2; sp.userData.billboard = mode === "3d";
    root.add(sp);
    if (e.asset === "textlabel") return root;
  }
  if (mode === "2d") {
    const [w, h] = entitySize(game, e);
    if (mine) {
      if (mine.kind === "image") { const v = buildMine(THREE, game, mine, e); v.scale.set(e.sx ?? 1, e.sy ?? 1, 1); root.add(v); }
      else { const v = buildMine(THREE, game, mine, e); v.scale.set(e.sx ?? 1, e.sy ?? 1, e.sz ?? 1); v.traverse((o) => { if (o.material) o.material = new THREE.MeshBasicMaterial({ color: o.material.color, vertexColors: o.material.vertexColors, map: o.material.map || null }); }); root.add(v); }
      return root;
    }
    if (!def || def.only === "3d") { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: e.color || "#888" })); m.position.y = h / 2; root.add(m); return root; }
    const cv = drawAsset2D(e.asset, def.tile ? (def.s2 || [1, 1])[0] : w, def.tile ? (def.s2 || [1, 1])[1] : h, e.color || def.col);
    const t = canvasTex(THREE, cv);
    if (cv._tile) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(w / cv._tile[0], h / cv._tile[1]); }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.04 }));
    m.position.y = h / 2;
    root.add(m);
    root.userData.sprite = m;
    const fr = !cv._tile && def.cat === "chars" ? walkFrames2D(cv, e.asset) : null;
    if (fr) { m.userData.frames = [t, ...fr.map((c) => canvasTex(THREE, c))]; }
    m.userData.h = h;
    return root;
  }
  let v;
  if (mine) v = buildMine(THREE, game, mine, e);
  else if (def) {
    if (def.only === "2d") { v = new THREE.Group(); }
    else v = buildAsset3D(THREE, e.asset, e.color || def.col);
  } else v = new THREE.Group();
  v.scale.set(e.sx ?? 1, e.sy ?? 1, e.sz ?? 1);
  v.rotation.y = ((e.ry || 0) * Math.PI) / 180;
  root.add(v);
  root.userData.model = v;
  return root;
}

// ------------------------------------------------------------------ skeleton animation
const _q = [0, 0, 0, 1];
function sampleClip(THREE, clip, t, out) {
  const K = clip.keys; if (!K || !K.length) return null;
  if (clip.loop && clip.dur > 0) t = t % clip.dur; else t = Math.min(t, clip.dur || 0);
  let i = 0; while (i < K.length - 1 && K[i + 1].t <= t) i++;
  let a = K[i], b = K[Math.min(K.length - 1, i + 1)];
  let u = b === a ? 0 : clamp((t - a.t) / Math.max(1e-6, b.t - a.t), 0, 1);
  // a looping clip runs from its last key back into its first, so the loop has no hitch
  if (clip.loop && b === a && K.length > 1 && clip.dur > a.t + 1e-6) { b = K[0]; u = clamp((t - a.t) / (clip.dur - a.t), 0, 1); }
  if (a.ease !== false) u = u * u * (3 - 2 * u);
  out.q = out.q || {};
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion();
  for (const nm of new Set([...Object.keys(a.q || {}), ...Object.keys(b.q || {})])) {
    const A = (a.q && a.q[nm]) || _q, Bq = (b.q && b.q[nm]) || _q;
    qa.set(A[0], A[1], A[2], A[3]); qb.set(Bq[0], Bq[1], Bq[2], Bq[3]); qa.slerp(qb, u);
    out.q[nm] = [qa.x, qa.y, qa.z, qa.w];
  }
  const ra = a.root || [0, 0, 0], rb = b.root || [0, 0, 0];
  out.root = [lerp(ra[0], rb[0], u), lerp(ra[1], rb[1], u), lerp(ra[2], rb[2], u)];
  return out;
}
export function findClip(rig, want) {
  if (!rig || !rig.clips.length) return null;
  const by = (id) => rig.clips.find((c) => c.id === id || c.name.toLowerCase() === id);
  if (want && want !== "auto") return by(want) || null;
  return null;
}
export function poseRig(THREE, rig, clip, t) {
  const P = clip ? sampleClip(THREE, clip, t, {}) : null;
  rig.B.forEach((b, i) => {
    const q = P && P.q[b.name];
    if (q) rig.bones[i].quaternion.set(q[0], q[1], q[2], q[3]); else rig.bones[i].quaternion.set(0, 0, 0, 1);
  });
  for (const r of rig.roots) { const b = rig.B[rig.ix.get(r.name)], o = (P && P.root) || [0, 0, 0]; r.position.set(b.head[0] + o[0], b.head[1] + o[1], b.head[2] + o[2]); }
}

// ------------------------------------------------------------------ character animation
// Built-in characters (rigged by autoRig in gameassets.js), imported models and 2D sprites move
// with a procedural gait: the stride is driven by the distance actually travelled (feet don't
// slide), walk blends into run, the body bobs and leans, arms swing against the legs, the head
// steadies itself, jumps tuck and stretch, landings squash, and standing still breathes. Every
// amount is smoothed, so starting, stopping, turning, jumping and landing flow into each other.
const smoothTo = (cur, want, rate, dt) => cur + (want - cur) * (1 - Math.exp(-rate * dt));
export function animState(r) { return (r.an = r.an || { ph: 0, walk: 0, run: 0, air: 0, rise: 0, land: 0, t: Math.random() * 6, wasAir: false }); }
export function stepAnim(r, dt, speed, inAir, vy) {
  const A = animState(r);
  A.t += dt;
  const walkW = clamp(speed / 1.6, 0, 1), runW = clamp((speed - 3) / 2.5, 0, 1);
  A.walk = smoothTo(A.walk, walkW, 10, dt); A.run = smoothTo(A.run, runW, 6, dt);
  A.air = smoothTo(A.air, inAir ? 1 : 0, inAir ? 14 : 18, dt);
  A.rise = smoothTo(A.rise, inAir ? clamp(vy / 6, -1, 1) : 0, 10, dt);
  if (A.wasAir && !inAir) A.land = Math.min(1, 0.4 + Math.abs(A.lastVy || 0) / 14);
  A.wasAir = inAir; A.lastVy = vy;
  A.land = Math.max(0, A.land - dt * 5);
  // one stride per ~1.25 units walked (a little longer when running), so feet keep up with the ground
  if (!inAir) A.ph += (speed * dt * Math.PI * 2) / (1.25 + 0.5 * A.run);
  return A;
}
export function poseModel(m, A, opt = {}) {
  const rig = m.userData.jrig, base = (m.userData.base = m.userData.base || { y: m.position.y, sx: m.scale.x, sy: m.scale.y, sz: m.scale.z });
  const sw = Math.sin(A.ph), bob = Math.abs(Math.sin(A.ph)), mv = Math.max(A.walk, A.run);
  const amp = 0.5 * A.walk + 0.35 * A.run, breathe = Math.sin(A.t * 2.1) * (1 - mv);
  // squash and stretch for the whole model: landing, take-off, a soft breath
  const sq = 0.13 * A.land - 0.07 * Math.max(0, A.rise) * A.air;
  m.scale.set(base.sx * (1 + sq * 0.6), base.sy * (1 - sq + 0.012 * breathe), base.sz * (1 + sq * 0.6));
  if (!rig) {
    // anything without joints: a walking bob and a gentle waddle, a hop in the air
    m.position.y = base.y + bob * 0.07 * mv * (opt.h || 1);
    m.rotation.z = sw * 0.07 * amp;
    return;
  }
  const S = rig.spec || {};
  if (S.blob) { // a slime: hops along, wobbles when still
    const hop = Math.abs(Math.sin(A.ph * 0.5));
    rig.body.position.y = hop * 0.22 * mv;
    rig.body.scale.set(1 + 0.12 * (1 - hop) * mv + 0.04 * Math.sin(A.t * 4) * (1 - mv), 1 - 0.16 * (1 - hop) * mv + 0.05 * Math.sin(A.t * 4 + 1.5) * (1 - mv), 1 + 0.12 * (1 - hop) * mv);
    return;
  }
  if (S.float) { rig.body.position.y = 0.1 + Math.sin(A.t * 2.2) * 0.08; rig.body.rotation.z = Math.sin(A.t * 1.6) * 0.08 + 0.1 * amp; rig.body.rotation.x = 0.15 * mv; return; }
  for (const w of rig.wings) { const fl = Math.sin(A.t * (S.fly ? 16 : 7)) * (S.fly ? 0.7 : 0.35 + 0.3 * A.air); w.rotation.z = w.userData.side * fl; }
  if (S.fly) { rig.upper.position.y = (rig.upper.userData.y0 ?? (rig.upper.userData.y0 = rig.upper.position.y)) + Math.sin(A.t * 16 + 1) * 0.04; return; }
  const up = rig.upper, y0 = up.userData.y0 ?? (up.userData.y0 = up.position.y);
  if (S.quad) {
    // four legs: diagonal pairs together (a trot), the body rocks a little
    for (const L of rig.legs) { const ph = L.userData.side * L.userData.front > 0 ? 0 : Math.PI; L.rotation.x = Math.sin(A.ph + ph) * (0.55 * A.walk + 0.3 * A.run) * (1 - A.air) + A.air * 0.5 * L.userData.front; }
    up.position.y = y0 + bob * 0.03 * mv;
    up.rotation.x = -0.06 * A.rise * A.air;
    if (rig.head) rig.head.rotation.x = Math.sin(A.ph * 2) * 0.05 * mv + Math.sin(A.t * 1.3) * 0.04 * (1 - mv);
    return;
  }
  // two legs (a person, a robot, a goblin)
  const tuck = A.air;
  for (const L of rig.legs) {
    const sd = L.userData.side || 1, swing = sw * sd * amp * (1 - tuck);
    L.rotation.x = swing + tuck * (sd > 0 ? -0.75 : 0.35);
  }
  for (const Ar of rig.arms) {
    const sd = Ar.userData.side || 1;
    Ar.rotation.x = -sw * sd * amp * 0.9 * (1 - tuck) - tuck * (1.6 + 0.6 * A.rise) - 0.25 * A.run + 0.05 * breathe;
    Ar.rotation.z = sd * (0.06 + 0.08 * A.run + 0.35 * tuck + 0.03 * breathe);
  }
  up.position.y = y0 + (bob * 0.05 * A.walk + bob * 0.07 * A.run) - 0.08 * A.land + 0.01 * breathe;
  up.rotation.x = 0.06 * A.walk + 0.17 * A.run - 0.1 * A.rise * tuck + 0.12 * A.land;
  up.rotation.y = sw * 0.12 * amp;
  if (rig.head) { rig.head.rotation.x = -up.rotation.x * 0.7 + Math.sin(A.t * 0.9) * 0.03 * (1 - mv); rig.head.rotation.y = -up.rotation.y * 0.8 + Math.sin(A.t * 0.45) * 0.12 * (1 - mv); }
}
// 2D: a walk cycle for sprites with legs (the bottom of the picture split into two legs that step),
// plus bob, lean, squash and stretch
const LEGGED_2D = new Set(["hero", "knight", "villager", "robot", "goblin"]);
export function walkFrames2D(cv, id, n = 6) {
  if (!LEGGED_2D.has(id) || typeof document === "undefined") return null;
  const W = cv.width, H = cv.height, cut = Math.round(H * 0.79), out = [];
  for (let f = 0; f < n; f++) {
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const g = c.getContext("2d"), a = Math.sin((f / n) * Math.PI * 2), lift = Math.max(0, Math.cos((f / n) * Math.PI * 2));
    // each leg swings forward and back (a lean, drawn as a shear) and the forward one lifts its foot
    const dx = a * W * 0.12, bob = Math.round(Math.abs(a) * H * 0.015), up = H * 0.035;
    g.drawImage(cv, 0, 0, W, cut, 0, -bob, W, cut);
    const leg = (x0, w, sw, lifted) => { g.save(); g.translate(x0 + w / 2, cut - bob); g.transform(1, 0, sw / (H - cut), 1, 0, 0); g.drawImage(cv, x0, cut, w, H - cut, -w / 2, -lifted, w, H - cut); g.restore(); };
    leg(0, W / 2, dx, a > 0 ? up * a : 0); leg(W / 2, W / 2, -dx, a < 0 ? -up * a : 0);
    out.push(c);
  }
  return out;
}

// ------------------------------------------------------------------ sound (made on the fly, no files)
function makeAudio() {
  let ctx = null, master = null, musicGain = null, muted = false, musicTimer = 0, style = "none", step = 0, nextT = 0;
  const ensure = () => {
    if (ctx) { if (ctx.state === "suspended") ctx.resume(); return ctx; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return null;
    ctx = new AC(); master = ctx.createGain(); master.gain.value = 0.5; master.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.22; musicGain.connect(master);
    return ctx;
  };
  const tone = (f, t0, dur, type = "square", vol = 0.25, f2, dest) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t0); if (f2) o.frequency.exponentialRampToValueAtTime(f2, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(dest || master); o.start(t0); o.stop(t0 + dur + 0.02);
  };
  const noise = (t0, dur, vol = 0.3) => {
    const n = ctx.createBufferSource(), b = ctx.createBuffer(1, Math.max(1, ctx.sampleRate * dur), ctx.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
    const g = ctx.createGain(); g.gain.value = vol; n.buffer = b; n.connect(g); g.connect(master); n.start(t0);
  };
  const SFX = {
    coin: (t) => { tone(988, t, 0.08, "square", 0.18); tone(1319, t + 0.07, 0.18, "square", 0.18); },
    jump: (t) => tone(300, t, 0.18, "square", 0.15, 650),
    hit: (t) => { tone(220, t, 0.25, "sawtooth", 0.25, 80); noise(t, 0.12, 0.15); },
    win: (t) => [523, 659, 784, 1047].forEach((f, i) => tone(f, t + i * 0.13, 0.3, "triangle", 0.25)),
    lose: (t) => [392, 330, 262, 196].forEach((f, i) => tone(f, t + i * 0.18, 0.35, "triangle", 0.25)),
    power: (t) => [440, 554, 659, 880].forEach((f, i) => tone(f, t + i * 0.06, 0.12, "square", 0.15)),
    door: (t) => { tone(160, t, 0.35, "sawtooth", 0.15, 90); noise(t, 0.2, 0.08); },
    kick: (t) => { tone(150, t, 0.12, "sine", 0.4, 60); noise(t, 0.05, 0.12); },
    goal: (t) => { [784, 988, 1175, 1568].forEach((f, i) => tone(f, t + i * 0.09, 0.25, "square", 0.16)); noise(t, 0.6, 0.06); },
    beep: (t) => tone(880, t, 0.1, "sine", 0.2),
    boom: (t) => { tone(120, t, 0.5, "sawtooth", 0.3, 40); noise(t, 0.5, 0.3); },
    stomp: (t) => tone(500, t, 0.12, "square", 0.18, 150),
  };
  // songs: a bass line and a melody, by note number (0 = rest), 8 steps a bar
  const SONGS = {
    adventure: { bpm: 112, wave: "triangle", bass: [45, 0, 45, 0, 43, 0, 43, 0, 41, 0, 41, 0, 43, 0, 40, 0], mel: [69, 0, 72, 74, 76, 0, 74, 72, 69, 0, 67, 69, 72, 0, 0, 0, 74, 0, 76, 77, 79, 0, 76, 74, 72, 0, 74, 72, 69, 0, 0, 0] },
    happy: { bpm: 128, wave: "square", bass: [48, 0, 55, 0, 53, 0, 55, 0, 48, 0, 55, 0, 50, 0, 55, 0], mel: [72, 76, 79, 76, 77, 0, 74, 0, 72, 76, 79, 84, 83, 0, 79, 0, 81, 79, 77, 76, 74, 0, 71, 0, 72, 0, 76, 0, 72, 0, 0, 0] },
    action: { bpm: 150, wave: "sawtooth", bass: [40, 40, 52, 40, 40, 52, 40, 50, 38, 38, 50, 38, 43, 43, 55, 43], mel: [64, 0, 67, 0, 71, 0, 72, 71, 69, 0, 67, 0, 64, 0, 62, 0, 64, 0, 67, 0, 71, 0, 74, 72, 71, 0, 69, 67, 64, 0, 0, 0] },
    mystery: { bpm: 84, wave: "sine", bass: [38, 0, 0, 0, 41, 0, 0, 0, 37, 0, 0, 0, 40, 0, 0, 0], mel: [62, 0, 65, 0, 69, 0, 68, 0, 65, 0, 0, 0, 61, 0, 64, 0, 62, 0, 0, 65, 64, 0, 61, 0, 62, 0, 0, 0, 0, 0, 0, 0] },
    retro: { bpm: 140, wave: "square", bass: [36, 48, 36, 48, 43, 55, 43, 55, 41, 53, 41, 53, 43, 55, 43, 55], mel: [72, 0, 72, 74, 76, 0, 79, 0, 77, 76, 74, 0, 72, 0, 67, 0, 69, 0, 72, 0, 74, 0, 76, 74, 72, 0, 71, 0, 72, 0, 0, 0] },
    calm: { bpm: 76, wave: "sine", bass: [48, 0, 0, 0, 45, 0, 0, 0, 41, 0, 0, 0, 43, 0, 0, 0], mel: [76, 0, 79, 0, 0, 0, 77, 0, 76, 0, 72, 0, 0, 0, 0, 0, 74, 0, 76, 0, 0, 0, 72, 0, 71, 0, 0, 0, 72, 0, 0, 0] },
  };
  const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);
  function schedule() {
    const s = SONGS[style]; if (!s || !ctx) return;
    const dt = 60 / s.bpm / 2;
    while (nextT < ctx.currentTime + 0.25) {
      const b = s.bass[step % s.bass.length], m = s.mel[step % s.mel.length];
      if (b) tone(hz(b), nextT, dt * 1.6, "triangle", 0.35, null, musicGain);
      if (m) tone(hz(m), nextT, dt * 0.9, s.wave, 0.18, null, musicGain);
      if (style === "action" || style === "retro") { if (step % 4 === 0) tone(90, nextT, 0.08, "sine", 0.5, 40, musicGain); }
      step++; nextT += dt;
    }
  }
  return {
    unlock: ensure,
    sfx(name) { if (muted || !ensure()) return; const f = SFX[name]; if (f) f(ctx.currentTime + 0.005); },
    music(s) {
      style = s || "none"; clearInterval(musicTimer);
      if (style === "none" || muted || !ensure()) return;
      step = 0; nextT = ctx.currentTime + 0.1; musicTimer = setInterval(schedule, 100); schedule();
    },
    setMuted(m) { muted = m; if (m) clearInterval(musicTimer); else this.music(style); },
    get muted() { return muted; },
    stop() { clearInterval(musicTimer); if (ctx) { ctx.close().catch(() => {}); ctx = null; } },
  };
}

// ------------------------------------------------------------------ input: keyboard, controllers, touch
function makeInput(el, onPad) {
  const keys = new Set(), hits = new Set(), I = { x: 0, y: 0, jump: false, act: false, run: false, turn: 0, pause: false, jumpHit: false, actHit: false, pauseHit: false, anyHit: false, pad: null, touch: false };
  const tJoy = { x: 0, y: 0 }, tBtn = { jump: false, act: false };
  let prev = { jump: false, act: false, pause: false };
  // typing in a text box outside the game (the chat panel) stays with that box
  const typing = (e) => !!(e.target && e.target.closest && e.target.closest("#cb-panel"));
  const kd = (e) => {
    if (typing(e)) return;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "Space"].includes(e.key)) e.preventDefault();
    keys.add(e.code); hits.add(e.code); I.anyHit = true;
    e.stopPropagation(); // the game has the keyboard (nothing behind it reacts)
  };
  const ku = (e) => { if (typing(e)) return; keys.delete(e.code); e.stopPropagation(); };
  window.addEventListener("keydown", kd, true); window.addEventListener("keyup", ku, true);
  const blur = () => keys.clear(); window.addEventListener("blur", blur);
  const known = new Set();
  const padOn = (e) => { if (!known.has(e.gamepad.index)) { known.add(e.gamepad.index); onPad && onPad(e.gamepad.id, true); } };
  const padOff = (e) => { known.delete(e.gamepad.index); onPad && onPad(e.gamepad.id, false); };
  window.addEventListener("gamepadconnected", padOn); window.addEventListener("gamepaddisconnected", padOff);
  // on-screen controls: a joystick on the left, A (jump) and B (action) on the right
  const tc = document.createElement("div"); tc.className = "jg-touch";
  tc.innerHTML = `<div class="jg-joy"><i></i></div><button class="jg-b jg-bb" aria-label="Action">B</button><button class="jg-b jg-ba" aria-label="Jump">A</button>`;
  el.append(tc);
  const joy = tc.querySelector(".jg-joy"), knob = joy.firstElementChild;
  let joyId = null, jc = null;
  joy.addEventListener("pointerdown", (e) => { joyId = e.pointerId; try { joy.setPointerCapture(e.pointerId); } catch (er) { /* fine */ } const r = joy.getBoundingClientRect(); jc = { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 }; mvJoy(e); I.anyHit = true; e.preventDefault(); });
  const mvJoy = (e) => { if (e.pointerId !== joyId || !jc) return; let dx = (e.clientX - jc.x) / jc.r, dy = (e.clientY - jc.y) / jc.r; const l = Math.hypot(dx, dy); if (l > 1) { dx /= l; dy /= l; } tJoy.x = dx; tJoy.y = -dy; knob.style.transform = `translate(${dx * jc.r * 0.6}px, ${dy * jc.r * 0.6}px)`; };
  joy.addEventListener("pointermove", mvJoy);
  const upJoy = (e) => { if (e.pointerId !== joyId) return; joyId = null; tJoy.x = tJoy.y = 0; knob.style.transform = ""; };
  joy.addEventListener("pointerup", upJoy); joy.addEventListener("pointercancel", upJoy);
  for (const [sel, k] of [[".jg-ba", "jump"], [".jg-bb", "act"]]) {
    const b = tc.querySelector(sel);
    b.addEventListener("pointerdown", (e) => { tBtn[k] = true; I.anyHit = true; try { b.setPointerCapture(e.pointerId); } catch (er) { /* fine */ } e.preventDefault(); });
    const off = () => { tBtn[k] = false; }; b.addEventListener("pointerup", off); b.addEventListener("pointercancel", off);
  }
  const showTouch = (on) => { I.touch = on; tc.classList.toggle("on", on); };
  if (matchMedia("(pointer: coarse)").matches || "ontouchstart" in window) showTouch(true);
  const touchStart = () => showTouch(true);
  window.addEventListener("touchstart", touchStart, { passive: true });
  I.poll = () => {
    // a key tapped between two frames still counts
    const k = (...c) => c.some((x) => keys.has(x) || hits.has(x));
    let x = (k("ArrowRight", "KeyD") ? 1 : 0) - (k("ArrowLeft", "KeyA") ? 1 : 0), y = (k("ArrowUp", "KeyW") ? 1 : 0) - (k("ArrowDown", "KeyS") ? 1 : 0);
    let jump = k("Space", "KeyK", "KeyZ"), act = k("KeyE", "KeyJ", "KeyX", "Enter", "KeyF"), pause = k("Escape", "KeyP"), run = k("ShiftLeft", "ShiftRight"), turn = (k("KeyE") && false) || (k("KeyQ") ? -1 : 0) + (k("KeyR") ? 1 : 0);
    I.pad = null;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads || []) {
      if (!p || !p.connected) continue;
      if (!known.has(p.index)) { known.add(p.index); onPad && onPad(p.id, true); }
      I.pad = p.id;
      const ax = p.axes || [], bt = (i) => !!(p.buttons[i] && p.buttons[i].pressed);
      const dz = (v) => (Math.abs(v) < 0.18 ? 0 : v);
      if (Math.abs(dz(ax[0] || 0)) > Math.abs(x)) x = dz(ax[0]);
      if (Math.abs(dz(ax[1] || 0)) > Math.abs(y)) y = -dz(ax[1]);
      if (bt(14)) x = -1; if (bt(15)) x = 1; if (bt(12)) y = 1; if (bt(13)) y = -1;
      jump = jump || bt(0); act = act || bt(1) || bt(2); pause = pause || bt(9); run = run || bt(5) || bt(7) || bt(10);
      if (dz(ax[2] || 0)) turn = ax[2];
      if (bt(4)) turn = -1; if (bt(6)) turn = -1;
      if (p.buttons.some((b) => b && b.pressed)) I.anyHit = true;
    }
    if (tJoy.x || tJoy.y) { x = tJoy.x; y = tJoy.y; run = Math.hypot(x, y) > 0.95; }
    jump = jump || tBtn.jump; act = act || tBtn.act;
    I.x = clamp(x, -1, 1); I.y = clamp(y, -1, 1); I.run = run; I.turn = turn;
    I.jumpHit = jump && !prev.jump; I.actHit = act && !prev.act; I.pauseHit = pause && !prev.pause;
    I.jump = jump; I.act = act; I.pause = pause;
    prev = { jump, act, pause };
    I.lastHits = [...hits];
    if (hits.size) { const tapped = [...hits].filter((c) => !keys.has(c)); hits.clear(); if (tapped.length) prev = { jump: false, act: false, pause: false }; }
  };
  I.consumeAny = () => { const a = I.anyHit; I.anyHit = false; return a; };
  I.key = (c) => keys.has(c);
  I.hitsList = () => I.lastHits || [];
  I.showTouch = showTouch;
  I.dispose = () => {
    window.removeEventListener("keydown", kd, true); window.removeEventListener("keyup", ku, true); window.removeEventListener("blur", blur);
    window.removeEventListener("gamepadconnected", padOn); window.removeEventListener("gamepaddisconnected", padOff);
    window.removeEventListener("touchstart", touchStart); tc.remove();
  };
  return I;
}

export const GAME_CSS = `.jg-root{position:relative;width:100%;height:100%;overflow:hidden;background:#000;font:15px/1.35 system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;user-select:none;-webkit-user-select:none;touch-action:none}
.jg-root canvas{display:block;width:100%;height:100%;touch-action:none}
.jg-hud{position:absolute;left:0;right:0;top:0;display:flex;gap:14px;align-items:center;padding:10px 14px;pointer-events:none;text-shadow:0 2px 4px #000a;font-weight:700;font-size:18px}
.jg-hud .sp{flex:1}.jg-hud .keys span{display:inline-block;width:14px;height:14px;border-radius:3px;margin-left:3px;vertical-align:-1px;border:2px solid #fff}
.jg-btns{position:absolute;right:10px;top:46px;display:flex;gap:6px}
.jg-btns button{pointer-events:auto;background:#0007;color:#fff;border:1px solid #fff5;border-radius:8px;padding:5px 9px;font:inherit;font-size:13px;cursor:pointer}
.jg-msg{position:absolute;left:50%;top:22%;transform:translateX(-50%);background:#000a;padding:10px 18px;border-radius:12px;font-size:20px;font-weight:700;text-align:center;opacity:0;transition:opacity .3s;pointer-events:none;max-width:86%}
.jg-msg.on{opacity:1}
.jg-talk{position:absolute;left:50%;bottom:110px;transform:translateX(-50%);background:#fff;color:#222;padding:12px 18px;border-radius:14px;font-size:17px;max-width:80%;box-shadow:0 6px 20px #0006;display:none;pointer-events:none}
.jg-talk.on{display:block}.jg-talk b{color:#2d63c8;display:block;font-size:13px}
.jg-screen{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;background:radial-gradient(#0008,#000d);text-align:center;padding:20px}
.jg-screen[hidden]{display:none}.jg-screen h1{font-size:clamp(28px,6vw,54px);margin:0;text-shadow:0 4px 18px #000}
.jg-screen p{max-width:560px;margin:0;opacity:.92}.jg-screen .how{font-size:13px;opacity:.75;max-width:620px}
.jg-screen button{font:inherit;font-size:20px;font-weight:700;padding:12px 28px;border-radius:12px;border:0;background:#ffcc33;color:#222;cursor:pointer;box-shadow:0 6px 0 #c99a10}
.jg-screen button.alt{background:#fff;box-shadow:0 6px 0 #bbb;font-size:16px;padding:9px 20px}
.jg-touch{position:absolute;inset:auto 0 0 0;height:0;display:none}.jg-touch.on{display:block}
.jg-joy{position:absolute;left:24px;bottom:24px;width:130px;height:130px;border-radius:50%;background:#ffffff22;border:2px solid #fff6;touch-action:none}
.jg-joy i{position:absolute;left:35%;top:35%;width:30%;height:30%;border-radius:50%;background:#fffc;pointer-events:none}
.jg-b{position:absolute;bottom:34px;width:74px;height:74px;border-radius:50%;border:2px solid #fff8;background:#ffffff2a;color:#fff;font:700 24px system-ui;touch-action:none}
.jg-ba{right:24px;bottom:60px;background:#2fbf5f88}.jg-bb{right:112px;bottom:22px;background:#e0463c88}
.jg-pad{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);background:#000a;border-radius:10px;padding:6px 12px;font-size:13px;pointer-events:none;opacity:0;transition:opacity .4s}.jg-pad.on{opacity:1}
.jg-hurt{animation:jgblink .15s steps(2) infinite}@keyframes jgblink{50%{opacity:.3}}`;

// ------------------------------------------------------------------ the game
// el: the element to play in. opts: { onExit, testing, autostart }
export function createGame(THREE, el, gameIn, opts = {}) {
  const game = JSON.parse(JSON.stringify(gameIn));
  const S = game.settings, is2 = game.mode === "2d";
  const css = document.createElement("style"); css.textContent = GAME_CSS;
  const root = document.createElement("div"); root.className = "jg-root"; root.tabIndex = 0;
  el.append(css, root);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  if (!is2) { renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; }
  root.append(renderer.domElement);
  const scene = new THREE.Scene();
  const fx = createFX(THREE, scene, is2); fx.on = S.fx !== false;
  const fxAt = (name, r, k = 1) => r && fx.burst(name, r.x, r.y + (r.hy || 0.5), r.z, k);
  let camera;
  if (is2) camera = new THREE.OrthographicCamera(-8, 8, 6, -6, -100, 100);
  else camera = new THREE.PerspectiveCamera(60, 1, 0.1, 800);
  // the HUD, messages and screens
  const hud = document.createElement("div"); hud.className = "jg-hud";
  hud.innerHTML = `<span class="score"></span><span class="lives"></span><span class="keys"></span><span class="sp"></span><span class="time"></span>`;
  const btns = document.createElement("div"); btns.className = "jg-btns";
  btns.innerHTML = `<button data-k="mute" title="Sound on / off (M)">🔊</button><button data-k="pause" title="Pause (Esc / P / Start)">⏸</button>${opts.onExit ? '<button data-k="exit" title="Back to the studio">✕ Stop</button>' : ""}`;
  const msg = document.createElement("div"); msg.className = "jg-msg";
  const talk = document.createElement("div"); talk.className = "jg-talk";
  const padNote = document.createElement("div"); padNote.className = "jg-pad";
  const screen = document.createElement("div"); screen.className = "jg-screen";
  root.append(hud, btns, msg, talk, padNote, screen);
  const audio = makeAudio();
  let padT = 0;
  const input = makeInput(root, (id, on) => { padNote.textContent = (on ? "🎮 Controller connected: " : "🎮 Controller disconnected: ") + id.replace(/\(.*?\)/g, "").trim().slice(0, 48); padNote.classList.add("on"); clearTimeout(padT); padT = setTimeout(() => padNote.classList.remove("on"), 3000); });

  // ---------------------------------------------------------------- the world
  const hemi = new THREE.HemisphereLight("#ffffff", "#556070", is2 ? 1.6 : 1.1); scene.add(hemi);
  const sun = new THREE.DirectionalLight("#ffffff", is2 ? 0 : 1.6);
  sun.position.set(12, 22, 10);
  if (!is2) { sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); const sc = sun.shadow.camera; sc.left = sc.bottom = -30; sc.right = sc.top = 30; sc.near = 1; sc.far = 80; sun.shadow.bias = -0.0005; scene.add(sun, sun.target); }
  setSky(THREE, scene, S.sky, is2, hemi, sun, is2 && !(S.gravity > 0 && S.topdown !== true));
  let groundY = -Infinity;
  if (S.ground && S.ground !== "none") { scene.add(makeGround(THREE, S.ground, is2)); groundY = 0; }
  const fallY = (is2 ? -12 : -20) + Math.min(0, ...game.entities.map((e) => e.y || 0));

  const R = []; // runtime entities
  const byId = new Map();
  for (const e of game.entities) {
    const obj = buildVisual(THREE, game, e);
    scene.add(obj);
    const h = halfExtents(game, e);
    const r = { e, b: behaviours(game, e), obj, x: e.x || 0, y: e.y || 0, z: is2 ? 0 : e.z || 0, sx: e.x || 0, sy: e.y || 0, sz: e.z || 0, hx: h[0], hy: h[1], hz: h[2],
      vx: 0, vy: 0, vz: 0, alive: true, shown: !e.hidden, dir: 1, t: 0, tag: (e.tag || "").trim().toLowerCase(), name: (e.name || "").toLowerCase(), float: (ASSETS[e.asset] || {}).float && !is2 ? 0.15 : 0, rig: null };
    obj.traverse((o) => { if (o.userData && o.userData.rig) r.rig = o.userData.rig; });
    if (r.b.text && !is2) r.board = obj.children.find((c) => c.userData.billboard);
    R.push(r); byId.set(e.id, r);
  }
  const visible = (r) => r.alive && r.shown;
  // own models that are solid collide by their shape (rooms, doorways), unless told to use the box
  const parts = [];
  for (const r of R) {
    const mine = r.e.asset && r.e.asset.startsWith("mine:") ? game.assets[r.e.asset.slice(5)] : null;
    if (!is2 && mine && mine.kind === "mesh" && r.b.solid && !r.b.solid.box && !r.b.mover && !r.b.push && !r.b.player && !r.b.enemy) {
      let bx = []; try { bx = meshBoxes(game, r.e, mine); } catch (er) { bx = []; }
      if (bx.length && bx.length < 6000) { r.partsOf = true; for (const q of bx) parts.push({ parent: r, b: r.b, e: r.e, x: r.x + q.x, y: r.y + q.y, z: r.z + q.z, hx: q.hx, hy: q.hy, hz: q.hz, get alive() { return this.parent.alive; }, get shown() { return this.parent.shown; } }); }
    }
  }
  const playerR = R.find((r) => r.b.player) || null;
  const pstyle = !playerR ? "none" : (() => { const s = playerR.b.player.style || "auto"; if (s !== "auto") return s; return is2 ? (S.gravity > 0 && S.topdown !== true ? "platformer" : "topdown") : S.camera === "top" ? "topdown" : "platformer"; })();
  const topdown2 = is2 && pstyle === "topdown";
  // 2D levels are built on a 1-unit grid with stronger gravity: the jump is scaled so a jump clears about 2.5 tiles
  const JUMP2 = is2 ? 1.45 : 1;
  const solids = () => R.filter((r) => visible(r) && !r.partsOf && (r.b.solid || r.b.door || r.b.push)).concat(parts.filter(visible));
  const st = { score: 0, lives: S.lives || 3, keys: new Set(), time: 0, left: S.time || 0, collected: 0, total: R.filter((r) => r.b.collect || r.b.key).length, over: false, won: false, paused: false, started: false,
    checkpoint: playerR ? [playerR.x, playerR.y, playerR.z] : [0, 0, 0], cpHit: new Set(), inv: 0, counter: 0, shake: 0, slowK: 1, gravK: 1, fxAcc: 0, nextEvery: {}, speedK: 1, speedT: 0, ground: null, face: 1, yaw: 0, carA: 0, carV: 0, fired: new Set(), touchedTags: new Set(), attackT: 0, talkTo: null, coyote: 0, jumpBuf: 0 };
  if (playerR) { const a0 = ((playerR.e.ry || 0) * Math.PI) / 180; st.yaw = Math.PI + a0; st.carA = a0; st.faceA = a0; }

  // ---------------------------------------------------------------- HUD
  const KEYCOL = { gold: "#ffcc33", red: "#e0463c", blue: "#3f7fe0", green: "#4cae4f" };
  const usesCounter = (game.rules || []).some((r) => /counter/.test(r.when + " " + r.do + " " + (r.if || "")) || r.if === "below");
  function drawHud() {
    hud.querySelector(".score").textContent = "★ " + st.score + (S.win === "score" ? " / " + S.winScore : "");
    hud.querySelector(".lives").textContent = playerR ? "❤️".repeat(Math.max(0, Math.min(st.lives, 8))) + (st.lives > 8 ? "×" + st.lives : "") : "";
    // jumpstart-3d: never put an unknown key colour into a style
    hud.querySelector(".keys").innerHTML = [...st.keys].map((k) => `<span style="background:${KEYCOL[k] || "#ffcc33"}"></span>`).join("");
    const tt = hud.querySelector(".time");
    tt.textContent = (S.time > 0 ? "⏱ " + Math.max(0, Math.ceil(st.left)) : st.total ? "🪙 " + st.collected + "/" + st.total : "") + (usesCounter ? "  🔢 " + st.counter : "");
  }
  let msgT = 0;
  function say(t, sec = 2.2) { msg.textContent = t; msg.classList.add("on"); clearTimeout(msgT); msgT = setTimeout(() => msg.classList.remove("on"), sec * 1000); }
  const howTo = () => {
    const mv = pstyle === "car" ? "Up / W / right trigger to drive, Left / Right to steer" : "Arrow keys or WASD to move";
    return `<b>Keyboard:</b> ${mv}, Space to jump, E to ${pstyle === "car" ? "honk" : "attack / kick"}, Shift to run, Esc to pause${!is2 && S.camera === "follow" ? ", Q / R or drag to turn the camera" : ""}.<br><b>Controller:</b> left stick, A jump, B attack, Start pause. <b>Touch:</b> joystick and the A / B buttons.`;
  };
  function showScreen(kind) {
    screen.hidden = false;
    const title = S.title || game.name || "My game";
    if (kind === "start") screen.innerHTML = `<h1>${esc(title)}</h1>${S.intro ? `<p>${esc(S.intro)}</p>` : ""}<p>${winText()}</p><button data-go="start">▶ Play</button><p class="how">${howTo()}</p>`;
    else if (kind === "pause") screen.innerHTML = `<h1>Paused</h1><button data-go="resume">▶ Resume</button><button class="alt" data-go="restart">↺ Restart</button>`;
    else if (kind === "win") screen.innerHTML = `<h1>🏆 You win!</h1><p>Score: ${st.score}${S.time > 0 ? ` · Time left: ${Math.ceil(st.left)} s` : ` · Time: ${st.time.toFixed(1)} s`}</p><button data-go="restart">↺ Play again</button>`;
    else if (kind === "lose") screen.innerHTML = `<h1>Game over</h1><p>Score: ${st.score}</p><button data-go="restart">↺ Try again</button>`;
    screen.querySelectorAll("[data-go]").forEach((b) => b.onclick = (e) => { e.stopPropagation(); go(b.dataset.go); });
  }
  function winText() {
    const w = S.win;
    // jumpstart-3d: only numbers can enter the start screen
    return w === "goal" ? "Reach the goal!" : w === "collect" ? `Collect all ${st.total} things${R.some((r) => r.b.goal) ? ", then reach the goal" : ""}!` : w === "score" ? `Score ${Number(S.winScore) || 0} points!` : w === "survive" ? `Survive for ${Number(S.time) || 60} seconds!` : w === "enemies" ? "Defeat every enemy!" : "";
  }
  function go(what) {
    audio.unlock();
    if (what === "start" || what === "resume") { screen.hidden = true; st.started = true; st.paused = false; if (what === "start") { audio.music(S.music); fireRules("start"); } }
    else if (what === "restart") { const g = opts._restart; if (g) g(); }
    root.focus();
  }
  btns.addEventListener("click", (e) => {
    const k = e.target.dataset && e.target.dataset.k; if (!k) return;
    e.stopPropagation();
    if (k === "mute") { audio.setMuted(!audio.muted); e.target.textContent = audio.muted ? "🔇" : "🔊"; if (!audio.muted) audio.music(S.music); }
    else if (k === "pause") togglePause();
    else if (k === "exit") opts.onExit && opts.onExit();
  });
  function togglePause() { if (st.over || !st.started) return; st.paused = !st.paused; if (st.paused) showScreen("pause"); else screen.hidden = true; }
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  // ---------------------------------------------------------------- end of game, rules
  function end(won) {
    if (st.over) return;
    st.over = true; st.won = won;
    audio.music("none"); audio.sfx(won ? "win" : "lose");
    if (won && playerR) { fx.burst("confetti", playerR.x, playerR.y + 1.5, playerR.z, 1.3); fx.burst("sparkle", playerR.x, playerR.y + 1, playerR.z, 2); }
    setTimeout(() => showScreen(won ? "win" : "lose"), 600);
    opts.onEnd && opts.onEnd(won, st.score);
  }
  const withTag = (t) => { t = String(t || "").trim().toLowerCase(); return R.filter((r) => r.alive && (r.tag === t || r.name === t)); };
  function act(a) {
    const v = a.arg2;
    if (a.do === "win") end(true);
    else if (a.do === "lose") end(false);
    else if (a.do === "message") say(v || "…", 3);
    else if (a.do === "score") { st.score += +v || 0; checkWin(); }
    else if (a.do === "show") withTag(v).forEach((r) => { r.shown = true; r.obj.visible = true; });
    else if (a.do === "hide") withTag(v).forEach((r) => { r.shown = false; r.obj.visible = false; });
    else if (a.do === "life") st.lives += +v || 1;
    else if (a.do === "sound") audio.sfx(v || "beep");
    else if (a.do === "speed") { st.speedK = +v || 1.5; st.speedT = 1e9; }
    else if (a.do === "time") st.left += +v || 0;
    else if (a.do === "effect") fxAt(v || "sparkle", playerR, 1.3);
    else if (a.do === "effect-tag") { withTag(v).forEach((r) => fxAt("explosion", r, 1.4)); audio.sfx("boom"); st.shake = Math.max(st.shake, 0.35); }
    else if (a.do === "counter") st.counter += +v || 1;
    else if (a.do === "counter-set") st.counter = +v || 0;
    else if (a.do === "teleport") { const t = withTag(v)[0] || R.find((r) => r.tag === String(v || "").trim().toLowerCase()); if (t && playerR) { fxAt("magic", playerR); playerR.x = t.x; playerR.y = t.y + (t.hy || 0) * 2 + 0.05; playerR.z = t.z; playerR.vx = playerR.vy = playerR.vz = 0; fxAt("magic", playerR); audio.sfx("power"); } }
    else if (a.do === "toggle") R.filter((r) => r.tag === String(v || "").trim().toLowerCase()).forEach((r) => { r.shown = !visible(r); r.obj.visible = r.shown; if (r.alive === false && r.shown) r.alive = true; });
    else if (a.do === "shake") st.shake = 0.5;
    else if (a.do === "slow") st.slowK = +v || 0.5;
    else if (a.do === "gravity") st.gravK = +v || 0.5;
  }
  // "only if": a rule can also need something to be true
  function ruleOk(r) {
    const n = +r.ifn || 0;
    if (!r.if) return true;
    if (r.if === "counter") return st.counter >= n;
    if (r.if === "below") return st.counter < n;
    if (r.if === "score") return st.score >= n;
    if (r.if === "lives") return st.lives >= n;
    if (r.if === "chance") return Math.random() * 100 < n;
    return true;
  }
  function fireRules(kind, arg) {
    (game.rules || []).forEach((r, i) => {
      if (st.fired.has(i) || r.when !== kind) return;
      let ok = false;
      if (kind === "start") ok = true;
      else if (kind === "touch") ok = String(r.arg || "").trim().toLowerCase() === arg;
      else if (kind === "key") ok = String(r.arg || "").trim().toUpperCase() === arg;
      else ok = true;
      if (ok && ruleOk(r)) { if (!REPEAT.has(kind)) st.fired.add(i); act(r); }
    });
  }
  function checkRules() {
    (game.rules || []).forEach((r, i) => {
      if (st.fired.has(i)) return;
      const n = +r.arg || 0;
      let ok = false;
      if (r.when === "score") ok = st.score >= n;
      else if (r.when === "collected") ok = st.collected >= n;
      else if (r.when === "collect-all") ok = st.total > 0 && remaining() === 0;
      else if (r.when === "timer") ok = st.time >= n;
      else if (r.when === "enemies-gone") ok = R.some((x) => x.b.enemy) && !R.some((x) => x.b.enemy && x.alive);
      else if (r.when === "checkpoints") { const all = R.filter((x) => x.b.checkpoint).length; ok = all > 0 && st.cpHit.size >= all; }
      else if (r.when === "lives") ok = st.lives <= n;
      else if (r.when === "counter") ok = st.counter >= n;
      if (ok && ruleOk(r)) { st.fired.add(i); act(r); }
    });
  }
  const remaining = () => R.filter((r) => (r.b.collect || r.b.key) && r.alive).length;
  function checkWin() {
    if (st.over) return;
    if (S.win === "score" && st.score >= (S.winScore || 10)) end(true);
    if (S.win === "collect" && st.total && remaining() === 0 && !R.some((r) => r.b.goal && visible(r))) end(true);
    if (S.win === "enemies" && R.some((x) => x.b.enemy) && !R.some((x) => x.b.enemy && x.alive)) end(true);
  }
  function hurt(n = 1, fell) {
    if (st.inv > 0 && !fell) return;
    st.lives -= n; audio.sfx("hit"); fxAt("hit", playerR, 1.2); st.shake = Math.max(st.shake, 0.25); fireRules("hurt");
    if (st.lives <= 0) { st.lives = 0; drawHud(); checkRules(); end(false); return; }
    st.inv = 1.6;
    root.querySelector("canvas").classList.add("jg-hurt"); setTimeout(() => root.querySelector("canvas").classList.remove("jg-hurt"), 600);
    if (fell) respawn(); else if (playerR) { playerR.vy = is2 && topdown2 ? 0 : 6; }
    checkRules();
  }
  function respawn() { const p = playerR; if (!p) return; [p.x, p.y, p.z] = st.checkpoint; p.y += 0.05; p.vx = p.vy = p.vz = 0; st.carV = 0; }
  function defeat(r) {
    r.alive = false; r.obj.visible = false; audio.sfx("stomp"); st.score += r.b.enemy.points ?? 2;
    poof(r); fireRules("defeat"); checkWin(); checkRules();
  }
  const poofs = [];
  function poof(r) { fx.burst("poof", r.x, r.y + r.hy, r.z, Math.max(0.8, Math.min(2.5, r.hx * 1.6))); fx.burst("sparkle", r.x, r.y + r.hy, r.z, 0.6); }

  // ---------------------------------------------------------------- collisions
  const box = (r) => ({ x0: r.x - r.hx, x1: r.x + r.hx, y0: r.y, y1: r.y + r.hy * 2, z0: r.z - r.hz, z1: r.z + r.hz });
  const overlap = (a, b, pad = 0) => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad && (is2 || (a.z0 < b.z1 + pad && a.z1 > b.z0 - pad));
  // a ramp's surface height under (x, z), or -Infinity
  function rampY(r, x, z) {
    const a = ((r.e.ry || 0) * Math.PI) / 180, dx = x - r.x, dz = z - r.z, lx = dx * Math.cos(a) - dz * Math.sin(a), lz = dx * Math.sin(a) + dz * Math.cos(a);
    const [w, h, d] = entitySize(game, r.e);
    if (Math.abs(lx) > w / 2 || Math.abs(lz) > d / 2) return -Infinity;
    return r.y + ((lx + w / 2) / w) * h;
  }
  // move a box by (dx, dy, dz) one axis at a time, stopping at solids; returns what it hit
  function moveBox(r, dx, dy, dz, list, opt = {}) {
    const hit = { x: null, y: null, z: null, ground: null, ceil: null };
    const sol = list.filter((s) => s !== r && !(s.b.solid && s.b.solid.ramp));
    const step = (ax, d) => {
      if (!d) return;
      r[ax] += d;
      const A = box(r);
      for (const s of sol) {
        const B = box(s);
        if (!overlap(A, B)) continue;
        if (s.b.solid && s.b.solid.oneway && !(ax === "y" && d < 0 && r.y - d >= B.y1 - 0.02)) continue;
        if (opt.push && ax !== "y" && s.b.push && !s.b.solid?.fixed) {
          const ok = tryPush(s, ax, d, list); if (ok) continue;
        }
        if (ax === "x") { r.x = d > 0 ? B.x0 - r.hx - 1e-4 : B.x1 + r.hx + 1e-4; hit.x = s; }
        else if (ax === "z") { r.z = d > 0 ? B.z0 - r.hz - 1e-4 : B.z1 + r.hz + 1e-4; hit.z = s; }
        else { if (d < 0) { r.y = B.y1; hit.ground = s; } else { r.y = B.y0 - r.hy * 2 - 1e-4; hit.ceil = s; } hit.y = s; }
        Object.assign(A, box(r));
      }
    };
    step("x", dx); if (!is2) step("z", dz); step("y", dy);
    // ramps and the ground plane
    if (!is2) for (const s of list) if (s.b.solid && s.b.solid.ramp) { const h = rampY(s, r.x, r.z); if (h > -Infinity && r.y < h && r.y > h - 0.8) { r.y = h; hit.ground = s; hit.y = s; } }
    if (!topdown2 && r.y < groundY && r.y > groundY - 2) { r.y = groundY; hit.ground = hit.ground || "ground"; hit.y = hit.y || "ground"; }
    return hit;
  }
  function tryPush(s, ax, d, list) {
    const ox = s.x, oz = s.z, oy = s.y;
    s[ax] += d;
    const A = box(s);
    for (const o of list) { if (o === s || o === playerR) continue; const B = box(o); if (overlap(A, B) && !(o.b.solid && o.b.solid.oneway)) { s.x = ox; s.z = oz; s.y = oy; return false; } }
    return true;
  }

  // ---------------------------------------------------------------- update
  const tmp = new THREE.Vector3();
  function updatePlayer(dt) {
    const p = playerR; if (!p || !p.alive) return;
    const pl = p.b.player, spd = (pl.speed || 5) * st.speedK * (input.run ? 1.5 : 1), list = solids();
    let mx = input.x, my = input.y;
    if (pstyle === "car") {
      const max = (pl.speed || 5) * 3 * st.speedK, acc = max * 0.8;
      const thr = my || (input.jump ? 0 : 0);
      st.carV += thr * acc * dt; st.carV *= Math.pow(0.35, dt); st.carV = clamp(st.carV, -max * 0.4, max);
      if (Math.abs(st.carV) > 0.3) st.carA -= mx * 2.2 * dt * Math.sign(st.carV);
      if (input.actHit) audio.sfx("beep");
      if (is2) { p.vx = st.carV; st.face = st.carV >= 0 ? 1 : -1; }
      else { p.vx = Math.sin(st.carA) * st.carV; p.vz = Math.cos(st.carA) * st.carV; }
    } else if (is2) {
      if (topdown2) { p.vx = lerp(p.vx, mx * spd, Math.min(1, dt * 14)); p.vy = lerp(p.vy, my * spd, Math.min(1, dt * 14)); }
      else { const slip = st.ground && st.ground.b && st.ground.b.solid && st.ground.b.solid.slippery; p.vx = lerp(p.vx, mx * spd, Math.min(1, dt * (slip ? 2 : st.ground ? 16 : 7))); }
      if (mx) st.face = mx > 0 ? 1 : -1;
    } else {
      // 3D: move relative to the camera (or the world, seen from above / the side)
      let fx, fz;
      if (S.camera === "side") { fx = mx; fz = -my; }
      else if (S.camera === "top" || S.camera === "fixed") { fx = mx; fz = -my; if (S.camera === "fixed" && S.cam) { const c = S.cam, yaw = Math.atan2(c.pos[0] - c.look[0], c.pos[2] - c.look[2]); const s = Math.sin(yaw), co = Math.cos(yaw); const ffx = -s * my + co * mx, ffz = -co * my - s * mx; fx = ffx; fz = ffz; } }
      else { const s = Math.sin(st.yaw), c = Math.cos(st.yaw); fx = -s * my + c * mx; fz = -c * my - s * mx; }
      const l = Math.hypot(fx, fz); if (l > 1) { fx /= l; fz /= l; }
      const slip = st.ground && st.ground.b && st.ground.b.solid && st.ground.b.solid.slippery;
      const k = Math.min(1, dt * (slip ? 2 : st.ground ? 14 : 6));
      p.vx = lerp(p.vx, fx * spd, k); p.vz = lerp(p.vz, fz * spd, k);
      if (l > 0.1) st.faceA = Math.atan2(fx, fz);
    }
    // gravity and jumping
    if (!topdown2) {
      p.vy -= (S.gravity || 25) * st.gravK * dt;
      st.coyote = st.ground ? 0.12 : Math.max(0, st.coyote - dt);
      st.jumpBuf = input.jumpHit ? 0.12 : Math.max(0, st.jumpBuf - dt);
      if (st.jumpBuf > 0 && st.coyote > 0 && pstyle !== "car") { p.vy = (pl.jump || 9) * JUMP2; st.coyote = 0; st.jumpBuf = 0; audio.sfx("jump"); fx.burst("dust", p.x, p.y + 0.05, p.z, 0.6); fireRules("jump"); }
      if (!input.jump && p.vy > 0 && pstyle !== "car") p.vy -= (S.gravity || 25) * dt * 1.2; // short hops
      p.vy = Math.max(p.vy, -40);
    }
    // ride moving platforms
    if (st.ground && st.ground.mdx !== undefined) { p.x += st.ground.mdx; p.y += st.ground.mdy; p.z += st.ground.mdz; }
    const wasG = !!st.ground, vy0 = p.vy;
    const hit = moveBox(p, p.vx * dt, p.vy * dt, p.vz * dt, list, { push: true });
    if (hit.x) p.vx = 0; if (hit.z) p.vz = 0;
    if (pstyle === "car" && (hit.x || hit.z)) st.carV *= -0.3;
    if (hit.y) { if (topdown2) p.vy = 0; else { p.vy = 0; } }
    st.ground = topdown2 ? null : hit.ground ? (hit.ground === "ground" ? { b: {} } : hit.ground) : null;
    if (st.ground && !wasG && vy0 < -8) fx.burst("dust", p.x, p.y + 0.05, p.z, Math.min(1.6, -vy0 / 10));
    if (topdown2) { /* no ground */ }
    if (p.y < fallY) { st.inv = 0; hurt(1, true); }
    // attack
    st.attackT = Math.max(0, st.attackT - dt);
    if (input.actHit && pl.attack !== false && pstyle !== "car") {
      st.attackT = 0.25; audio.sfx("kick");
      const fx = is2 ? st.face : Math.sin(st.faceA || 0), fz = is2 ? 0 : Math.cos(st.faceA || 0);
      for (const r of R) {
        if (!visible(r)) continue;
        const dx = r.x - p.x, dz = r.z - p.z, dy = r.y + r.hy - (p.y + p.hy), d = Math.hypot(dx, is2 ? dy : dz);
        if (r.b.enemy && d < 1.6 + r.hx && (dx * fx + dz * fz) > -0.3 && Math.abs(dy) < 1.5) defeat(r);
        if (r.b.ball && d < 1.4 + r.hx) kick(r, 1.6);
      }
    }
  }
  function kick(b, k = 1) {
    const p = playerR, pw = (b.b.ball.kick || 9) * k;
    let dx = b.x - p.x, dz = is2 ? 0 : b.z - p.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    b.vx = dx * pw + p.vx * 0.5; b.vz = dz * pw + p.vz * 0.5; b.vy = (is2 ? 0.6 : 0.35) * pw;
    audio.sfx("kick");
  }
  function interact(dt) {
    const p = playerR; if (!p || st.over) return;
    const P = box(p);
    let talkTo = null;
    for (const r of R) {
      if (r === p || !visible(r)) continue;
      const B = box(r), touching = overlap(P, B, 0.04);
      const b = r.b;
      if (b.npc) { const d = Math.hypot(r.x - p.x, is2 ? r.y - p.y : r.z - p.z); if (d < 2.4 + r.hx) talkTo = r; }
      if (r === st.teleFrom && !touching) st.teleFrom = null;
      if (!touching) continue;
      if (r.tag && !st.touchedTags.has(r.tag + ":" + r.e.id)) { st.touchedTags.add(r.tag + ":" + r.e.id); fireRules("touch", r.tag); }
      if (r.name) fireRules("touch", r.name);
      if (b.collect || b.key) {
        r.alive = false; r.obj.visible = false; st.collected++;
        if (b.collect) { st.score += +b.collect.points || 0; if (b.collect.life) { st.lives += +b.collect.life; audio.sfx("power"); say("Extra life!"); } else if (b.collect.speed) { st.speedK = +b.collect.speed; st.speedT = 8; audio.sfx("power"); say("Speed boost!"); } else audio.sfx("coin"); }
        if (b.key) { st.keys.add(b.key.color || "gold"); audio.sfx("power"); say(`Got the ${b.key.color || "gold"} key!`); }
        fxAt(b.key ? "sparkle" : b.collect && b.collect.life ? "heal" : b.collect && b.collect.speed ? "magic" : (+(b.collect && b.collect.points) || 0) >= 5 ? "sparkle" : "coin", r, 1);
        checkWin(); checkRules();
        if (S.win === "collect" && remaining() === 0 && R.some((x) => x.b.goal && visible(x))) say("Everything collected: now reach the goal!");
      }
      if (b.hazard) hurt(+b.hazard.damage || 1);
      if (b.teleport && !(st.teleT > 0) && st.teleFrom !== r) {
        const to = String(b.teleport.to || "").trim().toLowerCase();
        const t = R.find((x) => x !== r && x.alive && visible(x) && (x.tag === to || x.name === to));
        if (t) { fxAt("magic", p, 1.2); p.x = t.x; p.z = t.z; p.y = t.y + (t.hy || 0) * 2 + 0.05; p.vx = p.vy = p.vz = 0; st.teleT = 0.3; st.teleFrom = t; audio.sfx("power"); fxAt("magic", p, 1.2); }
      }
      if (b.enemy && r.alive) {
        const stomp = !topdown2 && p.vy < -0.5 && p.y > r.y + r.hy * 0.8;
        if (stomp) { defeat(r); p.vy = (p.b.player.jump || 9) * JUMP2 * 0.75; }
        else hurt(1);
      }
      if (b.goal) {
        if (S.win === "collect" && remaining() > 0) say(`Collect everything first: ${remaining()} left`);
        else if (S.win === "goal" || S.win === "collect") end(true);
        else if (S.win === "score" && st.score < S.winScore) say(`Score ${S.winScore} first (you have ${st.score})`);
        else if (S.win === "score") end(true);
      }
      if (b.door) {
        const c = b.door.color || "gold";
        if (st.keys.has(c)) { r.alive = false; r.obj.visible = false; audio.sfx("door"); say("The door opens!"); fxAt("poof", r, 1.5); }
        else if (!r._said || st.time - r._said > 3) { r._said = st.time; say(`Locked: find the ${c} key`); }
      }
      if (b.checkpoint && !st.cpHit.has(r.e.id)) { st.cpHit.add(r.e.id); st.checkpoint = [r.x, r.y, r.z]; audio.sfx("beep"); fxAt("magic", r, 1.2); const n = R.filter((x) => x.b.checkpoint).length; say(n > 1 ? `Checkpoint ${st.cpHit.size} / ${n}` : "Checkpoint!"); checkRules(); }
      if (b.bounce && p.vy <= 0.5 && p.y >= r.y + r.hy) { p.vy = (+b.bounce.power || 14) * JUMP2; audio.sfx("jump"); fx.burst("dust", r.x, r.y + r.hy * 2, r.z, 0.8); }
      if (b.ball && !b._cool) { kick(r, input.run ? 1.3 : 0.9); r._cool = 0.25; }
    }
    // switches: the player or a pushed box on them
    for (const sw of R) {
      if (!sw.b.switch || !visible(sw) || sw._done) continue;
      const B = box(sw); B.y1 += 0.3;
      const on = [p, ...R.filter((x) => x.b.push && visible(x))].some((x) => overlap(box(x), B, 0.02));
      if (on) {
        sw._done = true; audio.sfx("door");
        const tg = withTag(sw.b.switch.target), show = sw.b.switch.action === "show";
        tg.forEach((x) => { x.shown = show; x.obj.visible = show; });
        say(show ? "Something appeared!" : "Something opened!");
        sw.obj.position.y -= 0.06;
      }
    }
    if (talkTo !== st.talkTo) {
      st.talkTo = talkTo;
      if (talkTo) { talk.innerHTML = `<b>${esc(talkTo.e.name || "")}</b>${esc(talkTo.b.npc.text || "")}`; talk.classList.add("on"); }
      else talk.classList.remove("on");
    }
  }
  function updateOthers(dt) {
    for (const r of R) {
      if (!r.alive) continue;
      r.t += dt;
      const b = r.b;
      if (b.mover) {
        const T = Math.max(0.2, +b.mover.time || 3), u = 0.5 - 0.5 * Math.cos((r.t / T) * Math.PI);
        const nx = r.sx + (+b.mover.dx || 0) * u, ny = r.sy + (+b.mover.dy || 0) * u, nz = r.sz + (is2 ? 0 : +b.mover.dz || 0) * u;
        r.mdx = nx - r.x; r.mdy = ny - r.y; r.mdz = nz - r.z; r.x = nx; r.y = ny; r.z = nz;
      }
      if (b.enemy && visible(r) && playerR) {
        const p = playerR, sp = (+b.enemy.speed || 1.5) * st.slowK, rg = +b.enemy.range || 3;
        if (b.enemy.move === "patrol") {
          const a = is2 ? 0 : ((r.e.ry || 0) * Math.PI) / 180, ax = Math.cos(a), az = -Math.sin(a);
          let nx = r.x + ax * sp * r.dir * dt, nz = r.z + az * sp * r.dir * dt;
          const off = (nx - r.sx) * ax + (nz - r.sz) * az;
          if (Math.abs(off) > rg) { r.dir *= -1; nx = r.x; nz = r.z; }
          const ox = r.x, oz = r.z;
          const h = moveBox(r, nx - ox, 0, nz - oz, solids());
          if (h.x || h.z) r.dir *= -1;
          r.face = (ax * r.dir >= 0 ? 1 : -1); r.faceA = Math.atan2(ax * r.dir, az * r.dir);
          if (!b.enemy.fly && !is2 && groundY > -Infinity) { /* stays at its height */ }
        } else if (b.enemy.move === "chase") {
          const dx = p.x - r.x, dy = p.y - r.y, dz = p.z - r.z, d = Math.hypot(dx, is2 && (topdown2 || b.enemy.fly) ? dy : dz);
          if (d < rg + 4 && d > 0.05) {
            const ux = dx / d, uz = is2 ? 0 : dz / d, uy = is2 && (topdown2 || b.enemy.fly) ? dy / d : 0;
            moveBox(r, ux * sp * dt, uy * sp * dt, uz * sp * dt, solids());
            r.face = ux >= 0 ? 1 : -1; r.faceA = Math.atan2(ux, uz);
          }
        }
      }
      if (b.ball && visible(r)) {
        r._cool = Math.max(0, (r._cool || 0) - dt);
        r.vy -= (S.gravity || 25) * dt * (topdown2 ? 0 : 1);
        const bo = +b.ball.bounce || 0.6, list = solids();
        const h = moveBox(r, r.vx * dt, r.vy * dt, r.vz * dt, list);
        if (h.x) r.vx = -r.vx * bo; if (h.z) r.vz = -r.vz * bo;
        if (h.y) { r.vy = Math.abs(r.vy) > 2 ? -r.vy * bo : 0; if (h.ground) { const f = Math.pow(0.4, dt); r.vx *= f; r.vz *= f; } }
        if (topdown2) { r.vx *= Math.pow(0.5, dt); r.vy *= Math.pow(0.5, dt); }
        const m = r.obj.children[0]; if (m) { if (is2) m.rotation.z -= (r.vx * dt) / Math.max(0.1, r.hx); else { m.rotation.x += (r.vz * dt) / Math.max(0.1, r.hx); m.rotation.z -= (r.vx * dt) / Math.max(0.1, r.hx); } }
        if (r.y < fallY) { r.x = r.sx; r.y = r.sy; r.z = r.sz; r.vx = r.vy = r.vz = 0; }
        for (const z of R) {
          if (!z.b.scorezone || !visible(z)) continue;
          const Z = box(z);
          if (r.x > Z.x0 && r.x < Z.x1 && r.y + r.hy < Z.y1 && (is2 || (r.z > Z.z0 && r.z < Z.z1))) {
            st.score += +z.b.scorezone.points || 1; audio.sfx("goal"); say("GOAL! +" + (+z.b.scorezone.points || 1)); fx.burst("confetti", r.x, r.y + 0.5, r.z, 0.6);
            r.x = r.sx; r.y = r.sy + 0.5; r.z = r.sz; r.vx = r.vy = r.vz = 0; checkWin(); checkRules();
          }
        }
      }
      if (b.spin) { const m = r.obj.userData.model || r.obj.children[0]; if (m) { if (is2) m.rotation.y += (+b.spin.speed || 1) * dt * 2; else m.rotation.y += (+b.spin.speed || 1) * dt * Math.PI * 2 * 0.5; } }
    }
    for (let i = poofs.length - 1; i >= 0; i--) {
      const f = poofs[i]; f.t += dt;
      for (const m of f.g.children) { m.position.addScaledVector(m.userData.v, dt); m.material.opacity = Math.max(0, 1 - f.t * 2); }
      if (f.t > 0.6) { scene.remove(f.g); poofs.splice(i, 1); }
    }
  }
  // put the models where the entities are, play their animations
  function place(dt) {
    for (const r of R) {
      const o = r.obj;
      o.visible = visible(r) && !r.b.invisible && !(r === playerR && st.inv > 0 && Math.floor(st.inv * 10) % 2);
      if (!r.alive) continue;
      o.position.set(r.x, r.y + (r.float ? 0.12 + Math.sin(r.t * 2.5) * 0.12 : 0), is2 ? (r.b.player ? 0.5 : r.b.enemy ? 0.3 : r.b.collect ? 0.2 : 0) : r.z);
      const m = o.userData.model, spr = o.userData.sprite;
      if (r === playerR) {
        if (is2 && spr) spr.scale.x = st.face;
        if (!is2 && m) { const want = pstyle === "car" ? st.carA : st.faceA ?? 0; m.rotation.y = pstyle === "car" ? want : angLerp(m.rotation.y, want + ((r.e.ry || 0) * 0) , Math.min(1, dt * 12)); }
        if (st.attackT > 0 && m) m.rotation.x = Math.sin(st.attackT * 25) * 0.15; else if (m) m.rotation.x = 0;
      } else if (r.b.enemy) {
        if (is2 && spr && r.face) spr.scale.x = r.face;
        if (!is2 && m && r.faceA !== undefined) m.rotation.y = angLerp(m.rotation.y, r.faceA, Math.min(1, dt * 8));
      }
      if (r.board) r.board.quaternion.copy(camera.quaternion);
      // how fast it is really going (from where it was last frame), on the ground or in the air
      const px = r._px ?? r.x, pz = r._pz ?? r.z; r._px = r.x; r._pz = r.z;
      const speed = dt > 0 ? Math.min(12, Math.hypot(r.x - px, is2 ? 0 : (r.z || 0) - (pz || 0)) / dt) : 0;
      const inAir = (r === playerR && !st.ground && !topdown2 && pstyle !== "car") || (r.b.enemy && r.b.enemy.fly);
      const isChar = !!(r.b.player || r.b.enemy || r.b.npc) && pstyle !== "car" || (r !== playerR && (r.b.enemy || r.b.npc));
      if (r.rig) {
        const moving = speed > 0.4 || Math.hypot(r.vx, is2 ? 0 : r.vz) > 0.4;
        const air = r === playerR && !st.ground && !topdown2;
        const want = r.e.anim && r.e.anim !== "auto" ? r.e.anim : null;
        let clip = null;
        if (want) clip = findClip(r.rig, want);
        const running = speed > 3.2 || (input.run && r === playerR);
        if (!clip) clip = (air && findClip(r.rig, "jump")) || (moving && (findClip(r.rig, running ? "run" : "walk") || findClip(r.rig, "walk"))) || findClip(r.rig, "idle") || (r.rig.clips.find((c) => c.loop) || null);
        // switching clips crossfades from the pose it was in (no snapping)
        if (clip !== r.rig.cur) {
          r.rig.snap = r.rig.bones.map((b) => b.quaternion.clone());
          r.rig.fade = 0;
          const keepT = clip && r.rig.cur && clip.loop && r.rig.cur.loop && clip.dur && r.rig.cur.dur ? (r.rig.t % r.rig.cur.dur) / r.rig.cur.dur * clip.dur : 0;
          r.rig.cur = clip; r.rig.t = keepT; // walk ↔ run keep their step
        }
        // walk and run play as fast as the character is really moving (feet don't slide)
        const id = clip && (clip.id || clip.name || "").toLowerCase();
        const rate = id === "walk" ? clamp(speed / 1.8, 0.55, 1.8) : id === "run" ? clamp(speed / 4.5, 0.65, 1.7) : 1;
        r.rig.t += dt * rate;
        poseRig(THREE, r.rig, clip, r.rig.t);
        if (r.rig.snap && r.rig.fade < 1) {
          r.rig.fade = Math.min(1, r.rig.fade + dt / 0.22);
          const w = r.rig.fade * r.rig.fade * (3 - 2 * r.rig.fade);
          r.rig.bones.forEach((b, i) => { const q = r.rig.snap[i]; if (q) b.quaternion.copy(q.clone().slerp(b.quaternion, w)); });
          if (r.rig.fade >= 1) r.rig.snap = null;
        }
      } else if (isChar && (m || spr)) {
        const A = stepAnim(r, dt, speed, !!inAir, r.vy || 0);
        if (m && !is2) poseModel(m, A, { h: 1 });
        if (spr) {
          // 2D: step through the walk frames by distance, bob, lean into a run, squash and stretch
          const fr = spr.userData.frames;
          if (fr) { const k = A.walk > 0.2 && A.air < 0.5 ? 1 + (Math.floor((A.ph / (Math.PI * 2)) * (fr.length - 1)) % (fr.length - 1) + (fr.length - 1)) % (fr.length - 1) : 0; if (spr.material.map !== fr[k]) { spr.material.map = fr[k]; spr.material.needsUpdate = true; } }
          const sq = 0.14 * A.land - 0.1 * Math.max(0, A.rise) * A.air, bob = Math.abs(Math.sin(A.ph)) * 0.05 * Math.max(A.walk, A.run) * (fr ? 0.4 : 1);
          const face = spr.scale.x < 0 ? -1 : 1, bh = spr.userData.h || 1;
          spr.scale.y = 1 - sq + 0.015 * Math.sin(A.t * 2.1) * (1 - A.walk);
          spr.scale.x = face * (1 + sq * 0.7);
          spr.position.y = (bh / 2) * spr.scale.y + bob;
          spr.rotation.z = -face * (0.06 * A.run + 0.03 * A.walk) * (1 - A.air) + (r.b.enemy && r.b.enemy.fly ? Math.sin(A.t * 10) * 0.08 : 0);
          if (r.b.enemy && r.b.enemy.fly) spr.scale.y *= 1 + Math.sin(A.t * 16) * 0.12;
        }
      }
    }
  }
  const angLerp = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };

  // ---------------------------------------------------------------- camera
  let drag = null;
  root.addEventListener("pointerdown", (e) => { if (e.target !== renderer.domElement) return; drag = { x: e.clientX, id: e.pointerId }; });
  window.addEventListener("pointermove", onDrag);
  function onDrag(e) { if (!drag || e.pointerId !== drag.id) return; st.yaw -= (e.clientX - drag.x) * 0.006; drag.x = e.clientX; }
  const upDrag = () => { drag = null; }; window.addEventListener("pointerup", upDrag);
  const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
  let camInit = false;
  function updateCamera(dt) {
    const p = playerR, W = root.clientWidth || 1, H = root.clientHeight || 1;
    if (is2) {
      const vh = S.zoom || 12, vw = (vh * W) / H;
      let cx = camera.position.x, cy = camera.position.y;
      if (S.camera === "fixed" && S.cam) { cx = S.cam.pos[0]; cy = S.cam.pos[1]; }
      else if (p) { const tx = p.x + st.face * 1.5, ty = p.y + (topdown2 ? 0 : 2); cx = camInit ? lerp(cx, tx, Math.min(1, dt * 5)) : tx; cy = camInit ? lerp(cy, ty, Math.min(1, dt * 3)) : ty; }
      camera.left = -vw / 2; camera.right = vw / 2; camera.top = vh / 2; camera.bottom = -vh / 2; camera.updateProjectionMatrix();
      camera.position.set(cx, cy, 50); camera.lookAt(cx, cy, 0);
      if (scene.userData.bg2) scene.userData.bg2(cx, cy, vw, vh);
      camInit = true;
      return;
    }
    camera.aspect = W / H; camera.updateProjectionMatrix();
    if (S.camera === "fixed" && S.cam) { camera.position.fromArray(S.cam.pos); camera.lookAt(new THREE.Vector3().fromArray(S.cam.look)); return; }
    if (!p) { camera.position.set(14, 12, 14); camera.lookAt(0, 0, 0); return; }
    st.yaw += input.turn * dt * 2.2;
    const tgt = new THREE.Vector3(p.x, p.y + 1, p.z);
    if (S.camera === "top") { camPos.set(p.x, p.y + 16, p.z + 9); }
    else if (S.camera === "side") { camPos.set(p.x, p.y + 3, p.z + 15); tgt.y = p.y + 1.5; }
    else if (pstyle === "car") { st.yaw = lerpAng(st.yaw, st.carA + Math.PI, Math.min(1, dt * 3)); camPos.set(p.x + Math.sin(st.yaw) * 8, p.y + 3.6, p.z + Math.cos(st.yaw) * 8); }
    else camPos.set(p.x + Math.sin(st.yaw) * 7.5, p.y + 4.2, p.z + Math.cos(st.yaw) * 7.5);
    if (!camInit) { camera.position.copy(camPos); camLook.copy(tgt); camInit = true; }
    camera.position.lerp(camPos, Math.min(1, dt * 6)); camLook.lerp(tgt, Math.min(1, dt * 10));
    camera.lookAt(camLook);
    sun.position.set(p.x + 12, p.y + 22, p.z + 10); sun.target.position.set(p.x, p.y, p.z);
    if (scene.userData.sky) scene.userData.sky.position.copy(camera.position);
  }
  const lerpAng = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };

  // ---------------------------------------------------------------- the loop
  let raf = 0, last = performance.now(), alive = true;
  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    input.poll();
    if (input.pauseHit) { if (!st.started) go("start"); else if (!st.over) togglePause(); }
    if (input.key("KeyM") && !frame._m) { frame._m = 1; btns.querySelector('[data-k="mute"]').click(); } else if (!input.key("KeyM")) frame._m = 0;
    if (!st.started && !opts.autostart && (input.jumpHit || input.actHit)) { go("start"); input.jumpHit = input.actHit = false; }
    if (st.over && st.won !== null && (input.jumpHit) && !screen.hidden && screen.querySelector('[data-go="restart"]')) go("restart");
    const run = st.started && !st.paused && !st.over;
    if (run) {
      // small fixed steps keep fast things from going through walls
      const n = Math.ceil(dt / (1 / 120)), h = dt / n;
      for (let i = 0; i < n; i++) { updateOthers(h); updatePlayer(h); }
      interact(dt);
      st.time += dt; st.inv = Math.max(0, st.inv - dt); if (st.teleT > 0) st.teleT -= dt;
      if (st.speedT > 0) { st.speedT -= dt; if (st.speedT <= 0) st.speedK = 1; }
      if (S.time > 0) { st.left -= dt; if (st.left <= 0) { st.left = 0; if (S.win === "survive") end(true); else end(false); } }
      checkRules();
      // repeating rules: every N seconds, random chance each second
      (game.rules || []).forEach((r, i) => {
        if (r.when === "every") { const n = Math.max(0.2, +r.arg || 1); const nx = st.nextEvery[i] ?? n; if (st.time >= nx) { st.nextEvery[i] = nx + n; if (ruleOk(r)) act(r); } }
        else if (r.when === "chance") { const nx = st.nextEvery[i] ?? 1; if (st.time >= nx) { st.nextEvery[i] = nx + 1; if (Math.random() * 100 < (+r.arg || 0) && ruleOk(r)) act(r); } }
      });
      // keys for "A key is pressed" rules
      if ((game.rules || []).some((r) => r.when === "key")) for (const c of input.hitsList ? input.hitsList() : []) { const m = /^Key([A-Z])$|^Digit(\d)$/.exec(c); if (m) fireRules("key", m[1] || m[2]); }
      // effect emitters and weather
      for (const r of R) if (r.b.emitter && visible(r)) r._fxa = fx.emit(r.b.emitter.effect || "fire", r.x, r.y + (+r.b.emitter.h || 0) + (is2 ? 0 : 0), r.z, dt, +r.b.emitter.rate || 1, r._fxa);
      if (S.weather && S.weather !== "none" && FX[S.weather]) { const c = playerR || { x: 0, y: 0, z: 0 }; const sky = FX[S.weather].sky; st.fxAcc = fx.emit(S.weather, c.x, c.y + (sky ? (is2 ? 8 : 9) : 1.5), c.z, dt, 1, st.fxAcc); }
    }
    fx.update(run ? dt : 0, camera, renderer);
    place(run ? dt : 0);
    updateCamera(dt);
    drawHud();
    let shook = null;
    if (st.shake > 0 && run) { st.shake -= dt; const k = Math.min(1, st.shake * 2) * (is2 ? 0.25 : 0.35); shook = [(Math.random() - 0.5) * k, (Math.random() - 0.5) * k]; camera.position.x += shook[0]; camera.position.y += shook[1]; }
    renderer.render(scene, camera);
    if (shook) { camera.position.x -= shook[0]; camera.position.y -= shook[1]; }
  }
  function resize() { const W = root.clientWidth || 1, H = root.clientHeight || 1; renderer.setSize(W, H, false); }
  const ro = new ResizeObserver(resize); ro.observe(root); resize();
  if (S.time > 0) st.left = S.time;
  drawHud();
  if (opts.autostart) { st.started = true; screen.hidden = true; } else showScreen("start");
  raf = requestAnimationFrame(frame);
  root.focus();

  const api = {
    stop() {
      alive = false; cancelAnimationFrame(raf); ro.disconnect(); input.dispose(); audio.stop(); fx.dispose();
      window.removeEventListener("pointermove", onDrag); window.removeEventListener("pointerup", upDrag);
      renderer.dispose(); renderer.forceContextLoss && renderer.forceContextLoss();
      root.remove(); css.remove();
    },
    state: st, input, R, start: () => go("start"), get player() { return playerR; }, pstyle, camera, renderer, THREE, is2, fx, act, fireRules,
  };
  return api;
}

// ------------------------------------------------------------------ sky and ground
export function setSky(THREE, scene, sky, is2, hemi, sun, top = false) {
  const P = { day: ["#5aa8f0", "#cfe9ff", "#ffffff", 1.6], sunset: ["#3a3a8a", "#ff9a5a", "#ffd0a0", 1.2], night: ["#05081a", "#1a2450", "#9fb0ff", 0.5], space: ["#000005", "#0a0a20", "#ffffff", 1.0], cave: ["#0a0806", "#2a2018", "#ffcf8a", 0.7], dream: ["#ff9ad5", "#a8e8ff", "#ffffff", 1.4] }[sky] || ["#5aa8f0", "#cfe9ff", "#ffffff", 1.6];
  const cv = document.createElement("canvas"); cv.width = 16; cv.height = 256;
  const g = cv.getContext("2d"), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, P[0]); gr.addColorStop(0.7, P[1]); gr.addColorStop(1, P[1]);
  g.fillStyle = gr; g.fillRect(0, 0, 16, 256);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
  if (hemi) { hemi.color.set(P[2]); hemi.intensity = (is2 ? 1.6 : 1) * (sky === "night" || sky === "cave" ? 0.55 : 1); }
  if (sun) { sun.color.set(P[2]); sun.intensity = is2 ? 0 : P[3]; }
  if (is2 && top) {
    // seen from above: the backdrop is the floor (grass, sand, dark cave…) with a soft pattern, no horizon
    const F = { day: ["#79c267", "#6db45c"], sunset: ["#d9b77a", "#cfa96a"], night: ["#28452f", "#213b28"], space: ["#07071a", "#0b0b24"], cave: ["#3a3029", "#332a24"], dream: ["#f6c9e4", "#efbddb"] }[sky] || ["#79c267", "#6db45c"];
    const fc = document.createElement("canvas"); fc.width = fc.height = 64; const fg = fc.getContext("2d");
    fg.fillStyle = F[0]; fg.fillRect(0, 0, 64, 64); fg.fillStyle = F[1]; fg.fillRect(0, 0, 32, 32); fg.fillRect(32, 32, 32, 32);
    const ft = new THREE.CanvasTexture(fc); ft.colorSpace = THREE.SRGBColorSpace; ft.wrapS = ft.wrapT = THREE.RepeatWrapping; ft.magFilter = THREE.NearestFilter;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ft, depthWrite: false }));
    floor.renderOrder = -10; floor.position.z = -40; scene.add(floor); scene.background = new THREE.Color(F[0]);
    if (sky === "night" || sky === "space") addStars2(THREE, scene);
    scene.userData.bg2 = (cx, cy, vw, vh) => { floor.position.set(cx, cy, -40); floor.scale.set(vw * 1.2, vh * 1.2, 1); ft.repeat.set(vw * 1.2 / 4, vh * 1.2 / 4); ft.offset.set((cx - vw * 0.6) / 4, (cy - vh * 0.6) / 4); };
    return;
  }
  if (is2) {
    scene.background = t;
    // far hills that move slower than the camera
    const hc = document.createElement("canvas"); hc.width = 512; hc.height = 128;
    const hg = hc.getContext("2d");
    hg.fillStyle = sky === "night" || sky === "space" || sky === "cave" ? "#1a2a3a" : "#8fd07a";
    hg.beginPath(); hg.moveTo(0, 128); for (let x = 0; x <= 512; x += 8) hg.lineTo(x, 70 - Math.sin(x / 512 * Math.PI * 4) * 22 - Math.sin(x / 512 * Math.PI * 10) * 8); hg.lineTo(512, 128); hg.fill();
    const ht = new THREE.CanvasTexture(hc); ht.colorSpace = THREE.SRGBColorSpace; ht.wrapS = THREE.RepeatWrapping;
    const hills = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: ht, transparent: true, depthWrite: false, opacity: sky === "space" ? 0 : 0.9 }));
    hills.renderOrder = -10; hills.position.z = -40; scene.add(hills);
    if (sky === "night" || sky === "space") addStars2(THREE, scene);
    scene.userData.bg2 = (cx, cy, vw, vh) => { hills.position.set(cx, cy - vh * 0.22, -40); hills.scale.set(vw, vh * 0.5, 1); ht.offset.x = cx / 60; ht.repeat.x = vw / 30; };
    return;
  }
  const sph = new THREE.Mesh(new THREE.SphereGeometry(400, 24, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, vertexColors: true }));
  const col = [], a = new THREE.Color(P[0]), b = new THREE.Color(P[1]), c = new THREE.Color();
  const pos = sph.geometry.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 400; c.copy(b).lerp(a, Math.max(0, y) ** 0.6); col.push(c.r, c.g, c.b); }
  sph.geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  scene.add(sph); scene.userData.sky = sph;
  scene.background = new THREE.Color(P[1]);
  scene.fog = new THREE.Fog(P[1], 60, 260);
  if (sky === "night" || sky === "space") {
    const n = 800, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const u = Math.random() * Math.PI * 2, v = Math.random() * 0.9 + 0.05; p[i * 3] = Math.cos(u) * Math.sin(Math.acos(v)) * 380; p[i * 3 + 1] = v * 380; p[i * 3 + 2] = Math.sin(u) * Math.sin(Math.acos(v)) * 380; }
    const pg = new THREE.BufferGeometry(); pg.setAttribute("position", new THREE.BufferAttribute(p, 3));
    sph.add(new THREE.Points(pg, new THREE.PointsMaterial({ color: "#ffffff", size: 1.6, sizeAttenuation: false, fog: false })));
  }
}
function addStars2(THREE, scene) {
  const n = 300, p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - 0.5) * 400; p[i * 3 + 1] = Math.random() * 120 - 20; p[i * 3 + 2] = -45; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(p, 3));
  scene.add(new THREE.Points(g, new THREE.PointsMaterial({ color: "#ffffff", size: 2, sizeAttenuation: false })));
}
export function makeGround(THREE, kind, is2) {
  const col = { grass: ["#5fb84a", "#4fa53e"], sand: ["#e8d39a", "#d9c182"], snow: ["#f4f8fc", "#dfe8f2"], stone: ["#9aa3ad", "#8a939d"], field: ["#3fa34d", "#379345"] }[kind] || ["#5fb84a", "#4fa53e"];
  const cv = document.createElement("canvas"); cv.width = cv.height = 128;
  const g = cv.getContext("2d"); g.fillStyle = col[0]; g.fillRect(0, 0, 128, 128);
  g.fillStyle = col[1];
  if (kind === "field") { g.fillRect(0, 0, 64, 128); }
  else for (let i = 0; i < 220; i++) g.fillRect(Math.random() * 128, Math.random() * 128, 2 + Math.random() * 3, 2 + Math.random() * 3);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping;
  if (is2) {
    // a strip of ground under y = 0 the whole width of the level
    const grp = new THREE.Group();
    const dirt = new THREE.Mesh(new THREE.PlaneGeometry(600, 6), new THREE.MeshBasicMaterial({ color: kind === "snow" ? "#c8d4e0" : kind === "sand" ? "#c9a86a" : "#8a5a32" }));
    dirt.position.set(0, -3, -1);
    const top = new THREE.Mesh(new THREE.PlaneGeometry(600, 0.35), new THREE.MeshBasicMaterial({ color: col[0] }));
    top.position.set(0, -0.175, -0.9);
    grp.add(dirt, top); grp.userData.ground = true;
    return grp;
  }
  t.repeat.set(100, 100);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 }));
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true; m.userData.ground = true;
  return m;
}

// a game that can restart itself ("Play again")
export function startGame(THREE, el, game, opts = {}) {
  let g = null;
  const mk = (auto) => {
    g = createGame(THREE, el, game, { ...opts, _restart: () => { g.stop(); mk(true); } });
    if (auto) g.start();
    if (opts.onGame) opts.onGame(g);
  };
  mk(false);
  return { stop: () => g && g.stop(), get game() { return g; } };
}
