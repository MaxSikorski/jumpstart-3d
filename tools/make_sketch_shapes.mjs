// Makes src/sketchshapes_data.js: the traced outlines of the sketch shapes built from parts
// (src/sketchshapes_more.js), so the Shapes picker shows them at once instead of tracing about
// 160 shapes when it opens. Run it after adding or changing a shape there:
//   node tools/make_sketch_shapes.mjs
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
const here = path.dirname(fileURLToPath(import.meta.url));
globalThis.__SKETCH_SHAPES_NO_DATA__ = true; // trace every shape fresh
const { SKETCH_SHAPES } = await import(path.join(here, "../src/sketchshapes.js"));
const { MORE_SHAPES } = await import(path.join(here, "../src/sketchshapes_more.js"));
const ids = new Set(MORE_SHAPES.map((s) => s[0]));
const out = {};
for (const s of SKETCH_SHAPES) if (ids.has(s.id)) out[s.id] = s.loops.map((l) => l.flatMap(([x, y, k]) => [+x.toFixed(4), +y.toFixed(4), k]));
const body = Object.entries(out).map(([id, loops]) => `  ${JSON.stringify(id)}: ${JSON.stringify(loops)},`).join("\n");
fs.writeFileSync(path.join(here, "../src/sketchshapes_data.js"), `// Made by tools/make_sketch_shapes.mjs from sketchshapes_more.js: don't edit by hand.\n// Each shape: its loops, each a flat list of x, y, k (k 0 a corner, 1 a smooth point).\nexport const SHAPE_DATA = {\n${body}\n};\n`);
console.log(Object.keys(out).length, "shapes written");
