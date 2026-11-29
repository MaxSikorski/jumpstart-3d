// Clean games before their values reach the editor or player.
import { isSafeMediaSrc } from "./safeurl.js";
import { BEHAVIOURS, WIN_RULES, SKIES, GROUNDS, MUSIC, CAMERAS, WEATHER } from "./gameruntime.js";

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
  if (!obj(game.assets)) game.assets = {};
  for (const [key, a] of Object.entries(game.assets)) {
    if (!id(key) || !obj(a) || ((a.kind === 'image' || a.data != null) && !isSafeMediaSrc(a.data, 'image')) || (a.thumb != null && !isSafeMediaSrc(a.thumb, 'image'))) { delete game.assets[key]; continue; }
    if (a.color && !hex(a.color)) a.color = '#888888';
    if (a.b) a.b = cleanBehaviours(a.b);
    if (a.size && (!Array.isArray(a.size) || a.size.length !== 3 || !a.size.every((v) => typeof v === 'number' && Number.isFinite(v)))) a.size = [1, 1, 1];
    if (a.name != null && typeof a.name !== 'string') a.name = '';
  }
  if (Array.isArray(game.entities)) game.entities = game.entities.filter((e) => {
    if (!obj(e) || !id(e.id) || typeof e.asset !== 'string' || !(id(e.asset) || (e.asset.startsWith('mine:') && id(e.asset.slice(5)) && Object.hasOwn(game.assets, e.asset.slice(5))))) return false;
    for (const key of ['x', 'y', 'z', 'sx', 'sy', 'sz', 'ry']) if (key in e) e[key] = finite(e[key], key[0] === 's' ? 1 : 0);
    if (e.color && !hex(e.color)) e.color = '';
    for (const key of ['name', 'tag', 'anim']) if (key in e && typeof e[key] !== 'string') e[key] = '';
    if (e.b) e.b = cleanBehaviours(e.b);
    return true;
  });
  return game;
}
