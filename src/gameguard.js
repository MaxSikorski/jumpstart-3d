// Clean games before their values reach the editor or player.
import { isSafeMediaSrc } from "./safeurl.js";
import { BEHAVIOURS, WIN_RULES, SKIES, GROUNDS, MUSIC, CAMERAS, WEATHER, newId } from "./gameruntime.js";

const obj = (v) => v && typeof v === "object" && !Array.isArray(v);
const id = (v) => typeof v === "string" && /^[\w-]{1,40}$/.test(v);
const hex = (v) => typeof v === "string" && /^#[0-9a-f]{3,8}$/i.test(v);
const finite = (v, fallback) => typeof v === "number" && Number.isFinite(v) ? v : fallback;
function cleanBehaviours(b) {
  if (!obj(b)) return {};
  for (const [key, value] of Object.entries(b)) {
    if (!Object.hasOwn(BEHAVIOURS, key) || !obj(value)) { delete b[key]; continue; }
    for (const [p, , type, def, options] of BEHAVIOURS[key].params || []) {
      if (!Object.hasOwn(value, p)) continue;
      if (type === "num") value[p] = finite(value[p], def);
      else if (type === "select" && !options.some(([v]) => v === value[p])) value[p] = def;
      else if (type === "text" && typeof value[p] !== "string") value[p] = def;
      else if (type === "bool" && typeof value[p] !== "boolean") value[p] = def;
    }
  }
  return b;
}
// Limit imported animation data before it reaches Three.js.
const vector = (v, n) => Array.isArray(v) && v.length === n && v.every((x) => typeof x === 'number' && Number.isFinite(x));
function boundedData(v, depth = 0) {
  if (depth > 12) return false;
  if (typeof v === 'number') return Number.isFinite(v);
  if (v == null || typeof v === 'string' || typeof v === 'boolean') return true;
  if (Array.isArray(v)) return v.length <= 4096 && v.every((x) => boundedData(x, depth + 1));
  return obj(v) && Object.keys(v).length <= 4096 && Object.values(v).every((x) => boundedData(x, depth + 1));
}
function cleanRig(a) {
  if (!obj(a.skel) || !Array.isArray(a.skel.bones) || !a.skel.bones.length || a.skel.bones.length > 256 || !boundedData(a.skel)) { delete a.skel; delete a.clips; return; }
  const bones = a.skel.bones, names = new Set();
  for (const b of bones) {
    if (!obj(b) || typeof b.name !== 'string' || !b.name || names.has(b.name) || !vector(b.head, 3) || (b.tail != null && !vector(b.tail, 3)) || (b.parent != null && typeof b.parent !== 'string')) { delete a.skel; delete a.clips; return; }
    names.add(b.name);
  }
  for (const b of bones) {
    const seen = new Set([b.name]); let parent = b.parent;
    while (parent != null && names.has(parent)) {
      if (seen.has(parent)) { delete a.skel; delete a.clips; return; }
      seen.add(parent); parent = bones.find((x) => x.name === parent).parent;
    }
  }
  a.clips = (Array.isArray(a.clips) ? a.clips : []).slice(0, 128).filter((c) => obj(c) && boundedData(c) && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.dur === 'number' && Number.isFinite(c.dur) && c.dur >= 0 && Array.isArray(c.keys) && c.keys.length <= 4096 && c.keys.every((k) => obj(k) && typeof k.t === 'number' && Number.isFinite(k.t) && (k.root == null || vector(k.root, 3)) && (k.q == null || (obj(k.q) && Object.keys(k.q).length <= 256 && Object.entries(k.q).every(([name, q]) => names.has(name) && vector(q, 4))))));
}
export function cleanGame(game) {
  if (!obj(game)) return game;
  if (game.mode !== '2d' && game.mode !== '3d') game.mode = '3d';
  if ('name' in game && typeof game.name !== 'string') game.name = '';
  const settings = obj(game.settings) ? game.settings : (game.settings = {});
  for (const [key, def] of Object.entries({ lives: 3, time: 0, winScore: 10, gravity: 25, zoom: 12 }))
    if (Object.hasOwn(settings, key)) settings[key] = finite(settings[key], def);
  for (const [key, list] of Object.entries({ win: WIN_RULES, sky: SKIES, ground: GROUNDS, music: MUSIC, camera: [...CAMERAS['2d'], ...CAMERAS['3d']], weather: WEATHER }))
    if (Object.hasOwn(settings, key) && (!Array.isArray(list) || !list.some((item) => (Array.isArray(item) ? item[0] : item) === settings[key]))) delete settings[key];
  if (settings.cam != null && (!obj(settings.cam) || !['pos', 'look'].every((k) => Array.isArray(settings.cam[k]) && settings.cam[k].length === 3 && settings.cam[k].every((v) => typeof v === 'number' && Number.isFinite(v))))) settings.cam = null;
  for (const key of ['title', 'intro']) if (key in settings && typeof settings[key] !== 'string') settings[key] = '';
  if ('rules' in game) game.rules = Array.isArray(game.rules) ? game.rules.filter(obj).map((r) => {
    const clean = {};
    for (const key of ['when', 'do', 'if']) if (typeof r[key] === 'string') clean[key] = r[key];
    for (const key of ['arg', 'arg2', 'ifn']) if (typeof r[key] === 'string' || (typeof r[key] === 'number' && Number.isFinite(r[key]))) clean[key] = r[key];
    return clean;
  }) : [];
  if (!obj(game.assets)) game.assets = {};
  for (const [key, a] of Object.entries(game.assets)) {
    if (!id(key) || !obj(a) || ((a.kind === 'image' || a.data != null) && !isSafeMediaSrc(a.data, 'image')) || (a.thumb != null && !isSafeMediaSrc(a.thumb, 'image'))) { delete game.assets[key]; continue; }
    if (a.kind === 'image' && (!vector(a.size, 3) || a.size[0] <= 0 || a.size[1] <= 0)) { delete game.assets[key]; continue; }
    if (a.skel != null || a.clips != null) cleanRig(a);
    if (a.color && !hex(a.color)) a.color = '#888888';
    if (a.b) a.b = cleanBehaviours(a.b);
    if (a.size && (!Array.isArray(a.size) || a.size.length !== 3 || !a.size.every((v) => typeof v === 'number' && Number.isFinite(v)))) a.size = [1, 1, 1];
    if (a.name != null && typeof a.name !== 'string') a.name = '';
  }
  const entityIds = new Set((Array.isArray(game.entities) ? game.entities : []).filter(obj).map((e) => e.id).filter(id));
  if (Array.isArray(game.entities)) game.entities = game.entities.filter((e) => {
    if (!obj(e) || (e.id != null && e.id !== "" && !id(e.id)) || typeof e.asset !== 'string' || !(id(e.asset) || (e.asset.startsWith('mine:') && id(e.asset.slice(5)) && Object.hasOwn(game.assets, e.asset.slice(5))))) return false;
    if (e.id == null || e.id === '') { do { e.id = newId(); } while (entityIds.has(e.id)); entityIds.add(e.id); }
    for (const key of ['x', 'y', 'z', 'sx', 'sy', 'sz', 'ry']) if (key in e) e[key] = finite(e[key], key[0] === 's' ? 1 : 0);
    if (e.color && !hex(e.color)) e.color = '';
    for (const key of ['name', 'tag', 'anim']) if (key in e && typeof e[key] !== 'string') e[key] = '';
    if (e.b) e.b = cleanBehaviours(e.b);
    return true;
  });
  return game;
}
