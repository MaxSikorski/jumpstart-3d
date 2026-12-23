// jumpstart-3d: the ready-made sketch shapes (sketchshapes.js with its data, about 35 KB gzipped), loaded on first use.
// They are not part of startup: the Shapes tool in a sketch loads them the first time it is picked.
//   shapesNow()   the sketchshapes module, or null while it isn't here yet
//   loadShapes()  a promise of the module; every caller shares one import. A failed import rejects and is forgotten, so the next call tries again.
let mod = null, pending = null;

export const shapesNow = () => mod;

export function loadShapes() {
  return (pending ??= import("./sketchshapes.js").then(
    (m) => (mod = m),
    (err) => { pending = null; throw err; },
  ));
}
