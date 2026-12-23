// The files src/helperpages.js loads on demand (see src/README.md). build.mjs and test/helperpages.test.mjs use this list.
//   "precache": the service worker saves the file when it installs (the helper pages: offline must work without opening them first)
//   "on-use":   not saved at install; the service worker keeps it the first time it is fetched successfully (big, rarely used data)
// Every file lives in src/, is written to docs/helpers/ with a "js3d-build:<id>" first line, and is imported as text.
import { createHash } from "node:crypto";
import { parseMoreFonts } from "../src/morefonts.js";

export const HELPER_FILES = {
  "chisel.html": "precache",
  "flexigen.html": "precache",
  "meshstep.html": "precache",
  "helper-three.html": "precache",
  "fonts_more.js": "precache", // the JumpStart original's extra Text fonts: the 42 in PRECACHED_FONTS (1.9 MB), saved quietly after the engine is ready (Max, 2026-10-30); the other 98 are files of their own (splitFonts below); src/morefonts.js reads both
  "floorplan.html": "on-use", // the Floor Planner page (1 MB), when Architect opens it
  "dowelforge.html": "on-use", // the JumpStart original's Dowel Connector Forge (114 KB), when Makers opens it
  "layerscape.html": "on-use", // the JumpStart original's Layerscape (430 KB, 129 KB gzipped), when its button opens it (Max, 2026-11-13: include its release on our GitHub static page)
  "pose_model.txt": "on-use", // the JumpStart original's MoveNet pose model (6.4 MB, 4.6 MB gzipped), the first time motion capture starts (Chisel Puppet, Game Studio)
  "tfjs_esm.txt": "on-use", // TensorFlow.js (1.3 MB) that runs the pose model, loaded with it
  "gameplayer.bundle.txt": "on-use", // Game Studio's player (790 KB), the first time a game is exported
  "neon.html": "on-use", // the JumpStart original's Neon Sign Builder (120 KB, plus the shared helper-three.html), when Simulate → Signs opens it (Max, 2026-11-05)
};

// The extra Text fonts the service worker saves at install: the 42 of 3.0.8.62. The 98 that 3.0.8.71 added (4.4 MB) are on-use, one file each.
export const PRECACHED_FONTS = ("anton bebas archivo montserrat oswald lato fredoka varela nunito baloo robotoslab alfaslab abril cinzel ultra lobster pacifico dancing marker " +
  "caveat kalam bangers luckiest bungee titan lilita chewy cherry creepster orbitron audiowide russo pixel blackops stencil sairastencil fraktur pirata rye typewriter graduate staatliches").split(" ");

// src/fonts_more.js for the site: { pack, files, list }. pack: helpers/fonts_more.js, the same format with only the PRECACHED_FONTS; files: Map
// of "fonts/<key>.txt" -> the font's data as base64; list: what the app knows before any font is loaded (src/morefonts.js), in the author's order
export function splitFonts(text, precached = PRECACHED_FONTS) {
  const fonts = parseMoreFonts(text), files = new Map();
  for (const k of precached) if (!fonts.some((f) => f.key === k)) throw new Error(`PRECACHED_FONTS: src/fonts_more.js has no font "${k}"`);
  const list = fonts.map(({ key, name, group, data }) => {
    if (precached.includes(key)) return { key, name, group, file: "fonts_more.js", pack: 1 };
    files.set(`fonts/${key}.txt`, data);
    return { key, name, group, file: `fonts/${key}.txt` };
  });
  const own = fonts.filter((f) => precached.includes(f.key));
  const pack = "export const MORE_FONTS = " + JSON.stringify(own.map(({ key, name, group }) => ({ key, name, group }))) + ";\nconst DATA = {\n" + own.map((f) => `  ${f.key}: "${f.data}",\n`).join("") + "};\n";
  return { pack, files, list };
}

export const STAMP = "js3d-build:";
const check = (files) => { for (const [f, mode] of Object.entries(files)) if (mode !== "precache" && mode !== "on-use") throw new Error(`HELPER_FILES: "${f}" has mode "${mode}"; use "precache" or "on-use"`); };

// the id the app and every helper file carry (it changes too when a font moves between the shared file and its own): a version mismatch (an open old page, a new release) is told apart from a missing file
export const helpersId = (contentOf, files = HELPER_FILES) => createHash("sha256").update(Buffer.concat([...Object.keys(files).map((f) => Buffer.from(contentOf(f))), Buffer.from(PRECACHED_FONTS.join())])).digest("hex").slice(0, 10);

// the two lists src/sw.js is given, as "helpers/<file>" paths; fontFiles: the names of the one-font files, all on-use
export function helperLists(files = HELPER_FILES, fontFiles = []) {
  check(files);
  const pick = (mode) => Object.keys(files).filter((f) => files[f] === mode).map((f) => "helpers/" + f);
  return { precache: pick("precache"), onUse: [...pick("on-use"), ...fontFiles.map((f) => "helpers/" + f)] };
}

// src/sw.js with its HELPERS (installed with the worker) and ON_USE (kept on first use) slots filled
export function fillHelperSlots(swSource, lists) {
  for (const slot of ["HELPERS", "ON_USE"]) if (!swSource.includes(`const ${slot} = [];`)) throw new Error(`src/sw.js is missing the line const ${slot} = [];`);
  return swSource
    .replace("const HELPERS = [];", () => "const HELPERS = " + JSON.stringify(lists.precache) + ";")
    .replace("const ON_USE = [];", () => "const ON_USE = " + JSON.stringify(lists.onUse) + ";");
}
