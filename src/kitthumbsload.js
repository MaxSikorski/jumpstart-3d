// jumpstart-3d: the shape library's tile pictures, loaded on first use.
// kitthumbs.js (the JumpStart original 3.0.8.5) is one WebP sheet as a data URI, about 195 KB
// gzipped, so it is not part of startup: the first time the strip shows a tile that has a picture,
// loadThumbs() imports it once (one shared promise; after a failure the drawn fallback pictures
// stay until the strip shows again). The sheet is turned into one blob: URL, so each tile's style carries a short
// address instead of its own 250 KB copy of the data URI.
import { lazyModule } from "./lazyload.js";
const loadSheet = lazyModule(() => import("./kitthumbs.js"));
let sheet = null; // { index, cols, rows, url } once loaded
let pending = null;

// true when the strip has a picture for this id (only once the sheet has loaded)
export function thumbReady() { return !!sheet; }

// the tile picture's html, or "" (not loaded yet, or no picture for this id)
export function thumbHtml(id) {
  if (!sheet) return "";
  const i = sheet.index[id];
  if (i == null) return "";
  const { cols, rows, url } = sheet;
  const c = i % cols, r = Math.floor(i / cols);
  const px = cols > 1 ? (c / (cols - 1)) * 100 : 0, py = rows > 1 ? (r / (rows - 1)) * 100 : 0;
  return `<div class="kthumb" style="background-image:url(${url});background-size:${cols * 100}% ${rows * 100}%;background-position:${px.toFixed(4)}% ${py.toFixed(4)}%"></div>`;
}

// the data URI as a blob: URL (falls back to the data URI itself)
function sheetUrl(dataUri) {
  try {
    const m = /^data:(image\/[a-z]+);base64,(.*)$/s.exec(dataUri);
    if (!m || typeof Blob === "undefined" || !URL.createObjectURL) return dataUri;
    const bin = atob(m[2]), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([bytes], { type: m[1] }));
  } catch (e) { return dataUri; }
}

// load the sheet once; resolves true when the pictures are ready, false if they could not load
export function loadThumbs() {
  if (sheet) return Promise.resolve(true);
  if (!pending) {
    pending = loadSheet().then((mod) => {
      const T = mod && mod.THUMBS;
      if (!T || !T.sheet || !T.index || !(T.cols > 0) || !(T.rows > 0)) return false;
      sheet = { index: T.index, cols: T.cols, rows: T.rows, url: sheetUrl(T.sheet) };
      return true;
    }, (e) => { console.warn("Shape library pictures did not load; the drawn pictures stay.", e); pending = null; return false; }); // the next time the strip shows, it tries again
  }
  return pending;
}
