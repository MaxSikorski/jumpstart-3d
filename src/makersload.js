// jumpstart-3d: the big makers load on first use, never at startup: Trophy Maker, Fitted Case Maker, Lamp Maker (with its Light it up
// room) and Gameboard Maker, from the JumpStart original 3.0.8.90. The menus, the timeline's Edit, Beginner and app.advanced all open them
// through open(): one shared import per maker, a short notice while a slow one loads, and a failed load says so and can be tried again.
// The dialogs of the last three moved out of advanced.js into fitcasecmd.js, lampcmd.js and gameboardcmd.js; the original's own maker
// modules (trophy.js, fitbox.js, lampmaker.js, lampsim.js, gameboard.js) only load with them.
import { store, findBody } from "./store.js";
import { showWhole } from "./showwhole.js";
import { lazyModule } from "./lazyload.js";

// [name, its module, that module's start function]
const MAKERS = {
  trophy: ["Trophy Maker", lazyModule(() => import("./trophy.js")), (m) => (app, X) => m.initTrophy(app, X).trophyCmd],
  fitcase: ["Fitted Case Maker", lazyModule(() => import("./fitcasecmd.js")), (m) => m.initFitCase],
  lamp: ["Lamp Maker", lazyModule(() => import("./lampcmd.js")), (m) => m.initLamp],
  gameboard: ["Gameboard Maker", lazyModule(() => import("./gameboardcmd.js")), (m) => m.initGameboard],
};

// X: advanced.js's shared dialog helpers. Each maker gets them once, when it has loaded.
export function initMakers(app, X) {
  const loads = {};
  let turn = 0;
  const load = (name) => (loads[name] ??= MAKERS[name][1]().then((m) => MAKERS[name][2](m)(app, X)).catch((e) => { delete loads[name]; throw e; }));
  // opens a maker (id: the body to edit). Resolves true once its dialog is open; false when it couldn't load, or something else was started while it loaded
  async function open(name, id = null) {
    const [label] = MAKERS[name], mine = ++turn;
    if (id && !findBody(store.doc, id)) { app.toast(`${label} can't open: the main part of this set was deleted. Undo that to change the set, or change this part with the ordinary tools.`, "err"); return false; }
    if (app.command) X.closeCmd(false);
    const mode = app.mode, slow = setTimeout(() => app.toast(`Loading ${label}…`), 300);
    let cmd;
    try { cmd = await load(name); }
    catch (e) {
      console.error(e);
      if (mine === turn) app.toast(`Could not open ${label}: ${(e && e.message) || "it did not load"}.`, "err");
      return false;
    } finally { clearTimeout(slow); }
    if (mine !== turn || app.command || app.sketcher.active || app.simLock || app.mode !== mode || (id && !findBody(store.doc, id))) return false;
    cmd(id);
    if (!id && app.command) showWhole(app);
    return true;
  }
  return { open, load };
}

// Settings read back from a design file or this browser go through makerguard.js (cleanFitcase, cleanLamp, cleanGameboard, cleanTrophy) first.

// the parts this body really owns: { part key: body id }: listed here, and pointing back at this body. A copy of the set, or a file, can name
// another set's bodies; those are left alone. These ids are all that Edit and Delete may touch: a copy you made of a lid also points back, but isn't listed
export function ownParts(ids, ownerId, field) {
  return Object.fromEntries(Object.entries(ids).filter(([, id]) => id !== ownerId && findBody(store.doc, id)?.[field] === ownerId));
}
