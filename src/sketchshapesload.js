// jumpstart-3d: the ready-made sketch shapes (sketchshapes.js with its data, about 35 KB gzipped), loaded on first use.
// They are not part of startup: the Shapes tool in a sketch loads them the first time it is picked.
//   shapesNow()   the sketchshapes module, or null while it isn't here yet
//   loadShapes()  a promise of the module; every caller shares one import. A failed import rejects and the next call tries again (lazyload.js).
import { lazyModule } from "./lazyload.js";

let mod = null;
const load = lazyModule(() => import("./sketchshapes.js"));

export const shapesNow = () => mod;
export const loadShapes = () => load().then((m) => (mod = m));
