// Project Notebook (v2.9.9.9.16): a small notepad that stays open beside the design while you
// work, in every mode. Type a note and press Enter, snap the view, add pictures (or paste them),
// attach project files. "Presentation" pops it out into a simple slide maker: slides are built
// from the notebook (pictures with their words, notes, the files), then reworded, reordered,
// themed and presented, or saved as a PDF, a slideshow (.html) or pictures (.zip). Back to
// JumpStart is one click, and the notebook keeps going.
//
// For students: show the teacher what you did, what you learned and what you'd change. For
// workers: show a client the design and its story.
//
// Each project has its own notebook, kept in this browser (IndexedDB, works offline) under the
// project's id. Export notebook / Import notebook move it to another computer.
import { el, uid, makeZip } from "./util.js";
import { store } from "./store.js";
import { cleanNotebookEntries } from "./notebookguard.js"; // jumpstart-3d: guard saved and imported notebook media

const DB = "jumpstart3d-notebooks", OS = "nb";
function idb() {
  return new Promise((res, rej) => {
    let r;
    try { r = indexedDB.open(DB, 1); } catch (e) { rej(e); return; }
    r.onupgradeneeded = () => r.result.createObjectStore(OS);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function dbGet(k) { try { const d = await idb(); return await new Promise((res) => { const q = d.transaction(OS).objectStore(OS).get(k); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch (e) { return null; } }
async function dbPut(k, v) { try { const d = await idb(); await new Promise((res) => { const t = d.transaction(OS, "readwrite"); t.objectStore(OS).put(v, k); t.oncomplete = res; t.onerror = res; }); return true; } catch (e) { return false; } }

const THEMES = {
  classic: { name: "Classic", bg: "#ffffff", band: "#1f4fa8", fg: "#1d2430", sub: "#5b6575", accent: "#e8833a", title: "#1f4fa8" },
  chalk: { name: "Chalkboard", bg: "#24382f", band: "#f2c14e", fg: "#f4f1e8", sub: "#c9d3c9", accent: "#f2c14e", title: "#ffffff" },
  bright: { name: "Bright", bg: "#fff8ec", band: "#e8533a", fg: "#2b2420", sub: "#7a6a5a", accent: "#3f9bd9", title: "#e8533a" },
  dark: { name: "Midnight", bg: "#141a26", band: "#3f7fd9", fg: "#e9eef7", sub: "#9aa6bb", accent: "#59c3a6", title: "#ffffff" },
};
const LAYOUTS = [["title", "Title"], ["pic", "Picture + words"], ["big", "Big picture"], ["words", "Words"], ["two", "Two pictures"]];
const PROMPTS = ["What I did", "What I learned", "A problem I solved", "What I'd change", "Next steps"];

// ------------------------------------------------------------------ drawing a slide
function wrapLines(g, text, maxW) {
  const out = [];
  for (const para of String(text || "").split("\n")) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) { out.push(""); continue; }
    let line = "";
    for (const w of words) { const t = line ? line + " " + w : w; if (g.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
    out.push(line);
  }
  return out;
}
function fitImage(g, img, x, y, w, h, cover = false) {
  if (!img || !img.width) { g.fillStyle = "rgba(127,127,127,.15)"; g.fillRect(x, y, w, h); return; }
  const k = cover ? Math.max(w / img.width, h / img.height) : Math.min(w / img.width, h / img.height);
  const iw = img.width * k, ih = img.height * k;
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.drawImage(img, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  g.restore();
}
// words: lines that start with "-" or "•" are bullets
function drawWords(g, text, x, y, w, h, size, th) {
  g.font = `${size}px system-ui, -apple-system, "Segoe UI", sans-serif`;
  g.fillStyle = th.fg; g.textBaseline = "top";
  let yy = y;
  for (const raw of String(text || "").split("\n")) {
    const bullet = /^\s*[-•*]\s+/.test(raw);
    const txt = raw.replace(/^\s*[-•*]\s+/, "");
    const lines = wrapLines(g, txt, w - (bullet ? size * 1.2 : 0));
    lines.forEach((ln, i) => {
      if (yy + size * 1.3 > y + h) return;
      if (bullet && i === 0) { g.fillStyle = th.accent; g.beginPath(); g.arc(x + size * 0.35, yy + size * 0.6, size * 0.18, 0, Math.PI * 2); g.fill(); g.fillStyle = th.fg; }
      g.fillText(ln, x + (bullet ? size * 1.2 : 0), yy);
      yy += size * 1.32;
    });
    yy += size * 0.35;
  }
}
export function drawSlide(g, W, H, slide, deck, imgOf, n, total) {
  const th = THEMES[deck.theme] || THEMES.classic;
  const s = W / 1600;
  g.save(); g.scale(s, s);
  g.fillStyle = th.bg; g.fillRect(0, 0, 1600, 900);
  const pad = 80;
  if (slide.layout === "title") {
    g.fillStyle = th.band; g.fillRect(0, 560, 1600, 14);
    const im = imgOf(slide.imgs && slide.imgs[0]);
    if (im) { fitImage(g, im, 900, 90, 620, 440); g.strokeStyle = th.accent; g.lineWidth = 4; g.strokeRect(900, 90, 620, 440); }
    g.fillStyle = th.title; g.textBaseline = "top"; g.font = `bold 76px system-ui, -apple-system, "Segoe UI", sans-serif`;
    const tl = wrapLines(g, slide.title || deck.title || "My project", im ? 760 : 1440);
    tl.slice(0, 3).forEach((l, i) => g.fillText(l, pad, 150 + i * 88));
    g.fillStyle = th.sub; g.font = `36px system-ui, -apple-system, "Segoe UI", sans-serif`;
    wrapLines(g, slide.text || "", im ? 760 : 1440).slice(0, 3).forEach((l, i) => g.fillText(l, pad, 610 + i * 46));
  } else {
    g.fillStyle = th.band; g.fillRect(0, 0, 1600, 16);
    g.fillStyle = th.title; g.textBaseline = "top"; g.font = `bold 58px system-ui, -apple-system, "Segoe UI", sans-serif`;
    wrapLines(g, slide.title || "", 1440).slice(0, 1).forEach((l) => g.fillText(l, pad, 60));
    g.fillStyle = th.accent; g.fillRect(pad, 140, 120, 6);
    const top = 180, bot = 820;
    const ims = (slide.imgs || []).map(imgOf).filter(Boolean);
    if (slide.layout === "pic") {
      fitImage(g, ims[0], pad, top, 860, bot - top);
      drawWords(g, slide.text, pad + 900, top + 10, 1600 - pad * 2 - 900, bot - top - 10, 36, th);
    } else if (slide.layout === "big") {
      fitImage(g, ims[0], pad, top, 1600 - 2 * pad, (bot - top) - (slide.text ? 70 : 0));
      if (slide.text) { g.fillStyle = th.sub; g.font = `32px system-ui, -apple-system, "Segoe UI", sans-serif`; g.textAlign = "center"; g.fillText(wrapLines(g, slide.text, 1400)[0] || "", 800, bot - 50); g.textAlign = "left"; }
    } else if (slide.layout === "two") {
      const w = (1600 - 2 * pad - 40) / 2, hh = (bot - top) - (slide.text ? 80 : 0);
      fitImage(g, ims[0], pad, top, w, hh); fitImage(g, ims[1], pad + w + 40, top, w, hh);
      if (slide.text) drawWords(g, slide.text, pad, bot - 60, 1600 - 2 * pad, 60, 30, th);
    } else {
      drawWords(g, slide.text, pad, top + 10, 1600 - 2 * pad, bot - top, 40, th);
    }
  }
  if (total > 1 && n > 0) { g.fillStyle = th.sub; g.font = `22px system-ui, sans-serif`; g.textAlign = "right"; g.fillText(`${n + 1} / ${total}`, 1540, 850); g.textAlign = "left"; }
  g.restore();
}

// a PDF of full-page pictures (JPEG): slides landscape, notebook pages portrait
function picturesPDF(pages, title) {
  const enc = new TextEncoder();
  const objs = [];
  const add = (o) => { objs.push(o); return objs.length; };
  const catalog = add(null), pagesId = add(null), kids = [];
  for (const p of pages) {
    const img = add({ dict: `<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`, data: p.bytes });
    const content = `q ${p.pw} 0 0 ${p.ph} 0 0 cm /Im${img} Do Q`;
    const c = add({ dict: "<<", data: enc.encode(content) });
    kids.push(add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${p.pw} ${p.ph}] /Resources << /XObject << /Im${img} ${img} 0 R >> >> /Contents ${c} 0 R >>`));
  }
  const plain = (t) => String(t).replace(/[^\x20-\x7e]/g, "").replace(/[\\()]/g, (ch) => "\\" + ch);
  objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objs[pagesId - 1] = `<< /Type /Pages /Kids [${kids.map((k) => k + " 0 R").join(" ")}] /Count ${kids.length} >>`;
  const chunks = [enc.encode("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")], offs = [];
  let len = chunks[0].length;
  objs.forEach((o, i) => {
    offs.push(len);
    let b;
    if (typeof o === "string") b = [enc.encode(`${i + 1} 0 obj\n${o}\nendobj\n`)];
    else { const d = o.dict === "<<" ? `<< /Length ${o.data.length} >>` : `${o.dict} /Length ${o.data.length} >>`; b = [enc.encode(`${i + 1} 0 obj\n${d}\nstream\n`), o.data, enc.encode("\nendstream\nendobj\n")]; }
    for (const x of b) { chunks.push(x); len += x.length; }
  });
  chunks.push(enc.encode(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, "0") + " 00000 n \n").join("")}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R /Info << /Title (${plain(title)}) /Producer (JumpStart 3D) >> >>\nstartxref\n${len}\n%%EOF\n`));
  const out = new Uint8Array(chunks.reduce((s, p) => s + p.length, 0)); let k = 0; for (const p of chunks) { out.set(p, k); k += p.length; }
  return out;
}
const dataURLBytes = (u) => { const b = atob(u.split(",")[1]); const a = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return a; };
const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + " MB" : n > 1024 ? Math.round(n / 1024) + " KB" : n + " B");
const safeName = (t) => String(t || "project").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-").slice(0, 60) || "project";

// ------------------------------------------------------------------ the notebook
export function initNotebook(app) {
  let nb = null;          // { id, entries: [...], deck: {...} }
  let pad = null, deckUI = null, saveTimer = null, loadedFor = null;
  const imgCache = new Map();
  const imgOf = (id) => {
    const e = nb && nb.entries.find((x) => x.id === id);
    if (!e || e.kind !== "image") return null;
    let im = imgCache.get(id);
    if (!im) { im = new Image(); im.onload = () => { deckUI && deckUI.redraw(); }; im.src = e.src; imgCache.set(id, im); }
    return im.complete && im.naturalWidth ? im : null;
  };
  const blank = (id) => ({ id, v: 1, entries: [], deck: { title: "", subtitle: "", author: "", theme: "classic", slides: [] } });
  async function ensure() {
    const id = store.doc.id;
    if (nb && loadedFor === id) return nb;
    loadedFor = id;
    nb = (await dbGet(id)) || blank(id);
    nb.entries = cleanNotebookEntries(nb.entries); // jumpstart-3d: clean notebook entries loaded from storage
    nb.deck = nb.deck || blank(id).deck;
    imgCache.clear();
    return nb;
  }
  function save() { clearTimeout(saveTimer); saveTimer = setTimeout(() => { if (nb) dbPut(nb.id, nb); }, 300); }
  // a project switch: the pad shows that project's notebook
  store.on((k) => { if (k === "load" && pad && !pad.hidden) { ensure().then(renderPad); } });

  function add(entry) { nb.entries.push({ id: uid("n"), slides: true, ...entry }); save(); renderPad(true); }
  async function snapView() {
    await ensure();
    try {
      app.vp.render();
      const src = app.vp.renderer.domElement;
      const k = Math.min(1, 1400 / Math.max(src.width, src.height));
      const c = document.createElement("canvas"); c.width = Math.round(src.width * k); c.height = Math.round(src.height * k);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(src, 0, 0, c.width, c.height);
      add({ kind: "image", src: c.toDataURL("image/jpeg", 0.86), text: takeCaption() });
      app.toast("View added to your notebook.");
    } catch (e) { app.toast("Couldn't take a picture of the view.", "err"); }
  }
  // pictures are shrunk to about 1400 px (enough for slides) and kept as JPEG
  async function addImageFile(f) {
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, 1400 / Math.max(im.naturalWidth, im.naturalHeight));
    const c = document.createElement("canvas"); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
    const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
    const cap = takeCaption();
    add({ kind: "image", src: c.toDataURL("image/jpeg", 0.86), text: cap || ((f.name || "").replace(/\.[^.]+$/, "") === "image" ? "" : (f.name || "").replace(/\.[^.]+$/, "")) });
  }
  // quick insert: words typed in the note box (not yet added) become the picture's caption
  function takeCaption() { const i = pad && pad.querySelector("#nb-input"); if (!i) return ""; const t = i.value.trim(); i.value = ""; return t; }
  // paste a picture from the clipboard (a screenshot, a copied image)
  async function pasteImage() {
    try {
      if (!navigator.clipboard || !navigator.clipboard.read) throw new Error("no");
      const items = await navigator.clipboard.read();
      let n = 0;
      for (const it of items) { const ty = it.types.find((x) => x.startsWith("image/")); if (ty) { const b = await it.getType(ty); await addImageFile(new File([b], "image." + ty.split("/")[1], { type: ty })); n++; } }
      if (!n) app.toast("There's no picture on the clipboard. Copy a picture or take a screenshot first.");
    } catch (e) { app.toast("Press Ctrl+V (⌘V on a Mac or iPad) in the note box to paste a picture."); pad?.querySelector("#nb-input")?.focus(); }
  }
  async function addAnyFile(f) {
    if (/^image\/(png|jpe?g|gif|webp|bmp)/.test(f.type)) return addImageFile(f);
    if (f.size > 15 * 1048576) { app.toast(`${f.name} is ${fmtSize(f.size)}: files up to 15 MB can go in the notebook.`, "err"); return; }
    const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
    add({ kind: "file", src: url, name: f.name, size: f.size, mime: f.type || "application/octet-stream", text: "" });
  }
  // the design itself, as a file in the notebook (a .json JumpStart design)
  function addDesign() {
    const json = JSON.stringify(store.doc);
    const name = safeName(store.doc.name) + ".json";
    add({ kind: "file", src: "data:application/json;base64," + btoa(unescape(encodeURIComponent(json))), name, size: json.length, mime: "application/json", text: "The design file" });
  }

  // ---------------------------------------------------------------- the pad
  async function open() {
    await ensure();
    if (!pad) buildPad();
    pad.hidden = false;
    renderPad();
    setTimeout(() => pad.querySelector("#nb-input")?.focus(), 30);
  }
  function close() { if (pad) pad.hidden = true; }
  function toggle() { if (pad && !pad.hidden) close(); else open(); }
  function buildPad() {
    pad = el("section", { class: "nb-pad", id: "nb-pad", role: "dialog", "aria-label": "Project notebook" });
    let pos = null; try { pos = JSON.parse(localStorage.getItem("jumpstart3d.nbpos") || "null"); } catch (e) {}
    if (pos) { pad.style.left = Math.min(innerWidth - 200, Math.max(0, pos.x)) + "px"; pad.style.top = Math.min(innerHeight - 120, Math.max(40, pos.y)) + "px"; pad.style.right = "auto"; if (pos.w) pad.style.width = pos.w + "px"; if (pos.h) pad.style.height = pos.h + "px"; }
    document.body.append(pad);
    // drag by the title bar
    pad.addEventListener("pointerdown", (e) => {
      const h = e.target.closest(".nb-head");
      if (!h || e.target.closest("button")) return;
      const r = pad.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
      const mv = (ev) => { pad.style.left = Math.max(0, Math.min(innerWidth - 120, ev.clientX - ox)) + "px"; pad.style.top = Math.max(0, Math.min(innerHeight - 60, ev.clientY - oy)) + "px"; pad.style.right = "auto"; };
      const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); savePos(); };
      addEventListener("pointermove", mv); addEventListener("pointerup", up);
    });
    new ResizeObserver(() => savePos()).observe(pad);
    // drop files on it
    pad.addEventListener("dragover", (e) => { e.preventDefault(); pad.classList.add("drop"); });
    pad.addEventListener("dragleave", () => pad.classList.remove("drop"));
    pad.addEventListener("drop", async (e) => { e.preventDefault(); pad.classList.remove("drop"); for (const f of e.dataTransfer.files || []) await addAnyFile(f); });
    // paste a picture anywhere in the pad (the note box handles its own)
    pad.addEventListener("paste", async (ev) => { if (ev.target && ev.target.id === "nb-input") return; const items = [...(ev.clipboardData?.items || [])].filter((it) => it.type.startsWith("image/")); if (items.length) { ev.preventDefault(); for (const it of items) { const f = it.getAsFile(); if (f) await addImageFile(f); } } });
    // keys typed here are the notebook's, not the design's shortcuts
    pad.addEventListener("keydown", (e) => e.stopPropagation());
  }
  function savePos() { if (!pad || pad.hidden) return; const r = pad.getBoundingClientRect(); try { localStorage.setItem("jumpstart3d.nbpos", JSON.stringify({ x: r.left, y: r.top, w: r.width, h: r.height })); } catch (e) {} }
  function renderPad(scrollEnd) {
    if (!pad || pad.hidden || !nb) return;
    const keepDraft = pad.querySelector("#nb-input")?.value || "";
    pad.innerHTML = "";
    const fileIn = el("input", { type: "file", hidden: true, multiple: true, id: "nb-file", onchange: async (e) => { for (const f of e.target.files) await addAnyFile(f); e.target.value = ""; } });
    const picIn = el("input", { type: "file", hidden: true, multiple: true, accept: "image/*", id: "nb-pic", onchange: async (e) => { for (const f of e.target.files) await addImageFile(f); e.target.value = ""; } });
    const list = el("div", { class: "nb-list", id: "nb-list" });
    if (!nb.entries.length) list.append(el("div", { class: "nb-empty" }, "Your project notebook. Type what you did and why, snap the view as you go, add pictures and files. When you're ready, Presentation turns it into slides to share."));
    nb.entries.forEach((e, i) => list.append(entryCard(e, i)));
    const input = el("textarea", { id: "nb-input", rows: 2, placeholder: "Type a note, then Enter. Or type a caption and add a picture →", "aria-label": "New note", value: keepDraft,
      onkeydown: (ev) => { if (ev.key === "Enter" && !ev.shiftKey) { ev.preventDefault(); const t = ev.target.value.trim(); if (t) { ev.target.value = ""; add({ kind: "note", text: t }); } } },
      onpaste: async (ev) => { const items = [...(ev.clipboardData?.items || [])].filter((it) => it.type.startsWith("image/")); if (items.length) { ev.preventDefault(); for (const it of items) { const f = it.getAsFile(); if (f) await addImageFile(f); } } } });
    input.value = keepDraft;
    const prompts = el("div", { class: "nb-prompts" }, ...PROMPTS.map((p) => el("button", { class: "chip", title: `Start a note: "${p}: …"`, onclick: () => { input.value = p + ": " + input.value; input.focus(); input.setSelectionRange(input.value.length, input.value.length); } }, p)));
    pad.append(
      el("div", { class: "nb-head" },
        el("b", {}, "Notebook"), el("span", { class: "nb-proj" }, store.doc.name || "Untitled"),
        el("button", { class: "nb-x", title: "Pop out: make a presentation from this notebook", "aria-label": "Presentation", id: "nb-popout", onclick: () => openDeck() }, "⤢"),
        el("button", { class: "nb-x", title: "Close (the notebook is kept)", "aria-label": "Close notebook", onclick: close }, "×")),
      list,
      el("div", { class: "nb-compose" }, prompts,
        el("div", { class: "nb-inbox" }, input, el("div", { class: "nb-qbtns" },
          el("button", { id: "nb-qpic", title: "Insert a picture (what you've typed becomes its caption)", "aria-label": "Insert a picture", onclick: () => picIn.click() }, "🖼"),
          el("button", { id: "nb-qpaste", title: "Paste a picture from the clipboard (a screenshot or a copied image)", "aria-label": "Paste a picture", onclick: pasteImage }, "📋"))),
        el("div", { class: "nb-tools" },
          el("button", { class: "btn", id: "nb-snap", title: "Add a picture of the view as it is now", onclick: snapView }, "📷 Snap view"),
          el("button", { class: "btn", title: "Add pictures (or paste one into the note box, or drop it here)", onclick: () => picIn.click() }, "🖼 Picture"),
          el("button", { class: "btn", title: "Attach project files (any kind, up to 15 MB each), or this design", onclick: (ev) => fileMenu(ev.currentTarget, fileIn) }, "📎 File"),
          el("button", { class: "btn primary", id: "nb-present", title: "Turn the notebook into slides", onclick: () => openDeck() }, "Presentation"))),
      fileIn, picIn);
    if (scrollEnd) list.scrollTop = list.scrollHeight;
  }
  function fileMenu(btn, fileIn) {
    const m = el("div", { class: "rmenu", role: "menu", style: { position: "fixed" } },
      el("button", { role: "menuitem", onclick: () => { m.remove(); fileIn.click(); } }, "A file from this computer…"),
      el("button", { role: "menuitem", onclick: () => { m.remove(); addDesign(); app.toast("The design file is in your notebook."); } }, "This design (.json)"),
      el("button", { role: "menuitem", title: "Bring in a notebook saved with Notebook file (from another computer)", onclick: () => { m.remove(); const i = el("input", { type: "file", accept: ".jsnotebook,application/json", onchange: (e) => { const f = e.target.files[0]; if (f) importNotebook(f); } }); i.click(); } }, "A saved notebook (.jsnotebook)…"));
    document.body.append(m);
    const r = btn.getBoundingClientRect();
    m.style.left = r.left + "px"; m.style.top = Math.max(4, r.top - m.offsetHeight - 4) + "px";
    setTimeout(() => addEventListener("pointerdown", function off(e) { if (!m.contains(e.target)) { m.remove(); removeEventListener("pointerdown", off, true); } }, true), 0);
  }
  function entryCard(e, i) {
    const move = (d) => { const j = i + d; if (j < 0 || j >= nb.entries.length) return; [nb.entries[i], nb.entries[j]] = [nb.entries[j], nb.entries[i]]; save(); renderPad(); };
    const tools = el("div", { class: "nb-etools" },
      el("button", { title: e.slides !== false ? "On the slides (click to leave it out)" : "Left out of the slides (click to put it in)", "aria-pressed": e.slides !== false ? "true" : "false", onclick: () => { e.slides = e.slides === false; save(); renderPad(); } }, e.slides !== false ? "★" : "☆"),
      el("button", { title: "Move up", onclick: () => move(-1) }, "↑"),
      el("button", { title: "Move down", onclick: () => move(1) }, "↓"),
      el("button", { title: "Delete", onclick: () => { nb.entries.splice(i, 1); imgCache.delete(e.id); save(); renderPad(); } }, "🗑"));
    const words = el("textarea", { class: "nb-words", rows: 1, placeholder: e.kind === "note" ? "" : "Add words about it…", value: e.text || "", oninput: (ev) => { e.text = ev.target.value; autoGrow(ev.target); save(); } });
    words.value = e.text || "";
    requestAnimationFrame(() => autoGrow(words));
    const body = e.kind === "image" ? [el("img", { src: e.src, alt: e.text || "picture", class: "nb-img" }), words]
      : e.kind === "file" ? [el("div", { class: "nb-file" }, el("span", {}, "📄 " + e.name), el("small", {}, fmtSize(e.size || 0)), el("button", { class: "btn", title: "Save this file", onclick: () => app.offerFile ? app.offerFile(e.name, dataURLBytes(e.src)) : null }, "Save")), words]
      : [words];
    return el("div", { class: "nb-entry nb-" + e.kind + (e.slides === false ? " out" : "") }, tools, ...body);
  }
  function autoGrow(t) { t.style.height = "auto"; t.style.height = Math.min(260, t.scrollHeight + 2) + "px"; }

  // ---------------------------------------------------------------- slides
  // made from the notebook: a title slide, a slide per picture (its words beside it), notes
  // gathered onto word slides (a note starting "What I learned:" gets a slide of its own with
  // that title), and the project files listed at the end
  function buildSlides() {
    const d = nb.deck;
    const slides = [];
    const firstPic = nb.entries.find((e) => e.kind === "image" && e.slides !== false);
    slides.push({ id: uid("s"), layout: "title", title: d.title || store.doc.name || "My project", text: [d.author, d.subtitle].filter(Boolean).join(" · "), imgs: firstPic ? [firstPic.id] : [] });
    let bucket = [];
    const flush = () => { if (!bucket.length) return; slides.push({ id: uid("s"), layout: "words", title: "Notes", text: bucket.map((t) => "- " + t).join("\n"), imgs: [] }); bucket = []; };
    for (const e of nb.entries) {
      if (e.slides === false) continue;
      if (e.kind === "image") {
        flush();
        const t = String(e.text || "").trim();
        const [first, ...rest] = t.split("\n");
        const head = first && first.length < 70 ? first : "";
        slides.push({ id: uid("s"), layout: t ? "pic" : "big", title: head || `Step ${slides.length}`, text: head ? rest.join("\n") : t, imgs: [e.id] });
      } else if (e.kind === "note") {
        const t = String(e.text || "").trim();
        const m = t.match(/^([^:\n]{3,40}):\s*([\s\S]*)$/);
        if (m && PROMPTS.some((p) => p.toLowerCase() === m[1].trim().toLowerCase())) { flush(); slides.push({ id: uid("s"), layout: "words", title: m[1].trim(), text: m[2], imgs: [] }); }
        else { bucket.push(t.replace(/\n+/g, " ")); if (bucket.length >= 5) flush(); }
      }
    }
    flush();
    const files = nb.entries.filter((e) => e.kind === "file" && e.slides !== false);
    if (files.length) slides.push({ id: uid("s"), layout: "words", title: "Project files", text: files.map((f) => `- ${f.name}${f.text ? ": " + f.text : ""}`).join("\n"), imgs: [] });
    d.slides = slides;
    save();
  }
  function openDeck() {
    if (!nb) return;
    if (!nb.deck.slides.length) buildSlides();
    if (pad) pad.hidden = true;
    let cur = 0;
    const back = el("div", { class: "nb-deck", id: "nb-deck", role: "dialog", "aria-label": "Presentation" });
    back.addEventListener("keydown", (e) => e.stopPropagation());
    document.body.append(back);
    const thumbs = el("div", { class: "nb-thumbs" });
    const stage = el("canvas", { class: "nb-stage", width: 1600, height: 900 });
    const side = el("div", { class: "nb-side" });
    const d = nb.deck;
    const top = el("div", { class: "nb-top" },
      el("button", { class: "btn", id: "nb-back", onclick: closeDeck, title: "Back to JumpStart (the notebook stays open beside your design)" }, "← Back to JumpStart"),
      el("b", {}, "Presentation"),
      el("label", {}, "Theme ", el("select", { id: "nb-theme", onchange: (e) => { d.theme = e.target.value; save(); redraw(); } }, ...Object.entries(THEMES).map(([k, t]) => el("option", { value: k, selected: d.theme === k }, t.name)))),
      el("button", { class: "btn", title: "Make the slides again from the notebook (your slide edits are replaced)", onclick: () => { if (confirmRebuild()) { buildSlides(); cur = 0; renderAll(); } } }, "Rebuild from notebook"),
      el("button", { class: "btn", id: "nb-addslide", onclick: () => { d.slides.splice(cur + 1, 0, { id: uid("s"), layout: "words", title: "New slide", text: "", imgs: [] }); cur++; save(); renderAll(); } }, "+ Slide"),
      el("span", { class: "sp" }),
      el("button", { class: "btn", id: "nb-pdf", title: "Save the slides as a PDF", onclick: () => exportPDF() }, "PDF"),
      el("button", { class: "btn", id: "nb-html", title: "Save a slideshow that opens in any browser", onclick: () => exportHTML() }, "Slideshow"),
      el("button", { class: "btn", id: "nb-zip", title: "Save each slide as a picture (.zip of PNGs)", onclick: () => exportPNGs() }, "Pictures"),
      el("button", { class: "btn", title: "Save the whole notebook (notes, pictures, files and slides) to open on another computer", onclick: () => exportNotebook() }, "Notebook file"),
      el("button", { class: "btn primary", id: "nb-play", onclick: () => present(cur) }, "▶ Present"));
    back.append(top, el("div", { class: "nb-body" }, thumbs, el("div", { class: "nb-center" }, stage), side));
    const confirmRebuild = () => d.slides.length <= 1 || window.confirm("Make the slides again from the notebook? Changes you made to the slides are replaced.");
    function redraw() {
      const g = stage.getContext("2d");
      drawSlide(g, 1600, 900, d.slides[cur] || { layout: "words", title: "", text: "" }, d, imgOf, cur, d.slides.length);
      thumbs.querySelectorAll("canvas").forEach((c, i) => drawSlide(c.getContext("2d"), 192, 108, d.slides[i], d, imgOf, i, d.slides.length));
    }
    function renderThumbs() {
      thumbs.innerHTML = "";
      d.slides.forEach((s, i) => {
        const c = el("canvas", { width: 192, height: 108 });
        const move = (k) => { const j = i + k; if (j < 0 || j >= d.slides.length) return; [d.slides[i], d.slides[j]] = [d.slides[j], d.slides[i]]; cur = j; save(); renderAll(); };
        thumbs.append(el("div", { class: "nb-th" + (i === cur ? " on" : ""), onclick: () => { cur = i; renderAll(); } }, el("span", { class: "n" }, String(i + 1)), c,
          el("div", { class: "nb-thb" },
            el("button", { title: "Move up", onclick: (e) => { e.stopPropagation(); move(-1); } }, "↑"),
            el("button", { title: "Move down", onclick: (e) => { e.stopPropagation(); move(1); } }, "↓"),
            el("button", { title: "Delete slide", onclick: (e) => { e.stopPropagation(); d.slides.splice(i, 1); cur = Math.max(0, Math.min(cur, d.slides.length - 1)); save(); renderAll(); } }, "🗑"))));
      });
    }
    function renderSide() {
      side.innerHTML = "";
      const s = d.slides[cur];
      if (!s) { side.append(el("p", {}, "No slides yet: + Slide, or Rebuild from notebook.")); return; }
      const lay = el("div", { class: "seg seg-wide", id: "nb-layout" }, ...LAYOUTS.map(([k, n]) => el("button", { "aria-pressed": s.layout === k ? "true" : "false", onclick: () => { s.layout = k; save(); renderAll(); } }, n)));
      const ti = el("input", { type: "text", id: "nb-stitle", value: s.title || "", oninput: (e) => { s.title = e.target.value; save(); redraw(); } });
      const tx = el("textarea", { id: "nb-stext", rows: 7, placeholder: s.layout === "title" ? "Your name, class or client…" : "Words for this slide. Start a line with - for a bullet.", oninput: (e) => { s.text = e.target.value; save(); redraw(); } });
      tx.value = s.text || "";
      const pics = nb.entries.filter((e) => e.kind === "image");
      const need = s.layout === "two" ? 2 : s.layout === "words" ? 0 : 1;
      side.append(el("div", { class: "subhead" }, "Layout"), lay, el("div", { class: "subhead" }, s.layout === "title" ? "Project title" : "Slide title"), ti, el("div", { class: "subhead" }, s.layout === "title" ? "Under the title" : "Words"), tx);
      if (need) {
        side.append(el("div", { class: "subhead" }, need === 2 ? "Pictures (pick two)" : "Picture"));
        if (!pics.length) side.append(el("p", { class: "hint" }, "No pictures in the notebook yet: Back to JumpStart, then Snap view."));
        const grid = el("div", { class: "nb-pics" });
        for (const p of pics) {
          const on = (s.imgs || []).includes(p.id);
          grid.append(el("button", { class: "nb-pic" + (on ? " on" : ""), title: p.text || "picture", onclick: () => {
            s.imgs = s.imgs || [];
            if (on) s.imgs = s.imgs.filter((x) => x !== p.id);
            else { s.imgs.push(p.id); while (s.imgs.length > need) s.imgs.shift(); }
            save(); renderAll();
          } }, el("img", { src: p.src, alt: "" })));
        }
        side.append(grid);
      }
      if (cur === 0) {
        side.append(el("div", { class: "subhead" }, "About the project"),
          el("label", { class: "nb-f" }, "Your name", el("input", { type: "text", value: d.author || "", oninput: (e) => { d.author = e.target.value; save(); } })),
          el("label", { class: "nb-f" }, "Class or client", el("input", { type: "text", value: d.subtitle || "", oninput: (e) => { d.subtitle = e.target.value; save(); } })));
      }
    }
    function renderAll() { renderThumbs(); renderSide(); redraw(); }
    function closeDeck() { back.remove(); deckUI = null; open(); }
    deckUI = { redraw, close: closeDeck };
    renderAll();
  }
  // full screen, arrows or a click to go on, Esc to stop
  function present(start = 0) {
    const d = nb.deck;
    let i = start;
    const ov = el("div", { class: "nb-show", id: "nb-show", tabindex: "0" });
    const c = el("canvas");
    ov.append(c, el("div", { class: "nb-showhint" }, "← → or click · Esc to stop"));
    document.body.append(ov);
    const draw = () => {
      const W = innerWidth, H = innerHeight, k = Math.min(W / 1600, H / 900), dpr = Math.min(2, devicePixelRatio || 1);
      c.width = Math.round(1600 * k * dpr); c.height = Math.round(900 * k * dpr); c.style.width = 1600 * k + "px"; c.style.height = 900 * k + "px";
      drawSlide(c.getContext("2d"), c.width, c.height, d.slides[i], d, imgOf, i, d.slides.length);
    };
    const key = (e) => { e.stopPropagation(); if (e.key === "Escape") stop(); else if (["ArrowRight", "ArrowDown", " ", "PageDown", "Enter"].includes(e.key)) go(1); else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(e.key)) go(-1); };
    const go = (k) => { i = Math.max(0, Math.min(d.slides.length - 1, i + k)); draw(); };
    const stop = () => { removeEventListener("keydown", key, true); removeEventListener("resize", draw); ov.remove(); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
    ov.addEventListener("click", (e) => go(e.clientX < innerWidth * 0.3 ? -1 : 1));
    addEventListener("keydown", key, true);
    addEventListener("resize", draw);
    try { ov.requestFullscreen && ov.requestFullscreen().catch(() => {}); } catch (e) {}
    draw(); ov.focus();
  }
  // every slide drawn at full size
  async function slideCanvases(w = 1600, h = 900) {
    // make sure the pictures have loaded
    const ids = new Set(nb.deck.slides.flatMap((s) => s.imgs || []));
    await Promise.all([...ids].map((id) => new Promise((res) => { imgOf(id); const im = imgCache.get(id); if (!im || (im.complete && im.naturalWidth)) res(); else { im.addEventListener("load", res, { once: true }); im.addEventListener("error", res, { once: true }); } })));
    return nb.deck.slides.map((s, i) => { const c = document.createElement("canvas"); c.width = w; c.height = h; drawSlide(c.getContext("2d"), w, h, s, nb.deck, imgOf, i, nb.deck.slides.length); return c; });
  }
  const base = () => safeName(nb.deck.title || store.doc.name);
  async function exportPDF() {
    const cs = await slideCanvases();
    const pages = cs.map((c) => ({ bytes: dataURLBytes(c.toDataURL("image/jpeg", 0.9)), w: c.width, h: c.height, pw: 960, ph: 540 }));
    app.offerFile(base() + "-slides.pdf", picturesPDF(pages, nb.deck.title || store.doc.name || "Presentation"));
  }
  async function exportPNGs() {
    const cs = await slideCanvases();
    const files = cs.map((c, i) => ({ name: `slide-${String(i + 1).padStart(2, "0")}.png`, data: dataURLBytes(c.toDataURL("image/png")) }));
    app.offerFile(base() + "-slides.zip", makeZip(files));
  }
  async function exportHTML() {
    const cs = await slideCanvases();
    const srcs = cs.map((c) => c.toDataURL("image/jpeg", 0.88));
    const title = String(nb.deck.title || store.doc.name || "Presentation").replace(/[<>&"]/g, "");
    const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title><style>html,body{margin:0;height:100%;background:#111;overflow:hidden;font:14px system-ui,sans-serif}img{position:absolute;inset:0;margin:auto;max-width:100%;max-height:100%;}#n{position:fixed;right:14px;bottom:10px;color:#aaa}#h{position:fixed;left:14px;bottom:10px;color:#777}</style></head><body><img id="s" alt="slide"><div id="n"></div><div id="h">← → or click · F for full screen</div><script>const S=${JSON.stringify(srcs)};let i=0;const im=document.getElementById("s"),n=document.getElementById("n");function show(){im.src=S[i];n.textContent=(i+1)+" / "+S.length;}function go(k){i=Math.max(0,Math.min(S.length-1,i+k));show();}addEventListener("keydown",e=>{if(["ArrowRight","ArrowDown"," ","PageDown","Enter"].includes(e.key))go(1);else if(["ArrowLeft","ArrowUp","PageUp","Backspace"].includes(e.key))go(-1);else if(e.key==="f"||e.key==="F")document.documentElement.requestFullscreen&&document.documentElement.requestFullscreen();});addEventListener("click",e=>go(e.clientX<innerWidth*0.3?-1:1));show();<\/script></body></html>`;
    app.offerFile(base() + "-slideshow.html", new TextEncoder().encode(html));
  }
  function exportNotebook() {
    app.offerFile(base() + ".jsnotebook", new TextEncoder().encode(JSON.stringify({ jumpstartNotebook: 1, ...nb })));
  }
  async function importNotebook(file) {
    try {
      const o = JSON.parse(await file.text());
      if (!o || !o.jumpstartNotebook || !Array.isArray(o.entries)) throw new Error("not a notebook");
      o.entries = cleanNotebookEntries(o.entries); // jumpstart-3d: reject external notebook media
      await ensure();
      nb.entries.push(...o.entries.map((e) => ({ ...e, id: uid("n") })));
      if ((!nb.deck.slides || !nb.deck.slides.length) && o.deck) nb.deck = { ...o.deck, slides: [] };
      save(); renderPad(true);
      app.toast(`Added ${o.entries.length} notebook entr${o.entries.length === 1 ? "y" : "ies"}.`);
    } catch (e) { app.toast("That file isn't a JumpStart notebook.", "err"); }
  }
  return { open, close, toggle, snapView, add: async (x) => { await ensure(); add(x); }, openDeck: async () => { await ensure(); openDeck(); }, present: async (i) => { await ensure(); present(i); }, importNotebook, get data() { return nb; }, buildSlides: () => buildSlides(), drawSlide };
}
