// Send to Class Quest (v3.0.8.4): the design as a stream of codes on the screen (Beamcode). The
// teacher's Class Quest 1.2 reads them with its webcam (📡 Receive files) and gets the very file
// the student chose: an STL or 3MF to print in a slicer, or the project file. The student's name
// and grade come from their Academy profile (or are typed in) and travel inside the stream, so
// Class Quest knows whose work it is. A password, if given, encrypts the file and the name.
// Nothing is uploaded: the codes go from this screen to the teacher's camera.
import { el } from "./util.js";
import { store } from "./store.js";
import { ICON } from "./icons.js";
import { VERSION } from "./version.js";
import { lazyModule } from "./lazyload.js"; // jumpstart-3d
const loadCode = lazyModule(() => import("./beamcode.js")); // jumpstart-3d

// the project first: it's tiny, so it sends in seconds, and Class Quest 1.2 makes the STL / 3MF
const FORMATS = [
  ["json", "💾", "My project", "quickest: your teacher makes the print file"],
  ["stl", "🖨️", "To print", "STL file"],
  ["3mf", "🎨", "To print in colour", "3MF file"],
];
const FMT_KEY = "jumpstart3d.beam.format2"; // v2: the project is the new first choice

// jumpstart-3d: the file name travels in the clear in every 10th code (Beamcode's metadata), even with a password, and designs are
// named "Last, First, Item". With a password the stream names the file only "design.<ext>": the student's name and the design's
// name still reach Class Quest inside the encrypted details (student, first, last, assignment, design), which is what it files by.
export function sentName(name, password) {
  if (!password) return name;
  const ext = /\.([A-Za-z0-9]{1,8})$/.exec(String(name || ""));
  return ext ? "design." + ext[1].toLowerCase() : "design";
}
// jumpstart-3d: <beam-send> loads the file again by itself when the password box changes (load(file), no name given), so the name
// is chosen on every load, from the password that load will use
export function neutralNameOnPassword(sender) {
  const load = sender.load.bind(sender);
  sender.load = (input, opts = {}) => {
    let pw = opts.password;
    if (pw == null) { try { pw = sender.$("pw").value; } catch (e) { pw = ""; } }
    return load(input, { ...opts, name: sentName(opts.name || (input && input.name) || "file", pw) });
  };
  return sender;
}

export function initBeamSend(app) {
  let back = null;
  const close = () => { if (back) { const s = back.querySelector("beam-send"); if (s) s.pause(); back.remove(); } back = null; };

  // the item the design is about: "Lopez, Ava, Keychain" → "Keychain"
  const itemOf = (name, p) => {
    const parts = String(name || "").split(",").map((s) => s.trim()).filter(Boolean);
    if (p && parts.length >= 3 && parts[0].toLowerCase() === p.last.toLowerCase()) return parts.slice(2).join(", ");
    return String(name || "").trim();
  };

  async function open(fmt) {
    close();
    let f = fmt || (() => { try { return localStorage.getItem(FMT_KEY); } catch (e) { return null; } })() || "json";
    if (!FORMATS.some((x) => x[0] === f)) f = "json";
    // the library defines <beam-send> (loaded only when needed)
    try { await loadCode(); } // jumpstart-3d: offline, or a newer release replaced the file while this page was open: say so instead of doing nothing
    catch (e) { app.toast("Could not open Send to Class Quest: " + ((e && e.message) || e), "err"); return; }
    close(); // jumpstart-3d: a second click while the code library loaded must not leave two windows
    const p = app.academy && app.academy.profile ? app.academy.profile() : null;
    const sender = neutralNameOnPassword(document.createElement("beam-send")); // jumpstart-3d: no student name in the clear with a password
    sender.setAttribute("no-picker", "");
    sender.setAttribute("density", "standard");
    sender.setAttribute("fullscreen-on-start", "");
    sender.setAttribute("simple", "");
    if (p) { sender.setAttribute("student", `${p.first} ${p.last}`); sender.setAttribute("lock-details", ""); }
    sender.setAttribute("assignment", itemOf(store.doc.name, p));
    const fmtRow = el("div", { class: "bs-fmt", role: "radiogroup", "aria-label": "File to send" });
    const who = el("div", { class: "bs-who" });
    const note = el("p", { class: "hint bs-note" });
    const drawWho = () => {
      who.innerHTML = "";
      if (p) who.append(el("span", { class: "ac-av", style: { background: p.color || "#eee" } }, p.avatar || "🙂"), el("b", {}, `${p.first} ${p.last}`), el("span", { class: "hint" }, `Grade ${p.grade}`));
      else who.append(el("span", { class: "hint" }, "Type your first and last name below."));
    };
    let gen = 0, ready = ""; // jumpstart-3d: format clicks overlap (an STL takes a while to make): only the newest click's file is sent
    // jumpstart-3d: "Ready" when a code is really on screen, whichever load put it there (the password box reloads the file by itself)
    sender.addEventListener("beam-ready", () => { if (ready) note.textContent = `Ready: ${ready}`; });
    const load = async () => {
      const my = ++gen; // jumpstart-3d
      fmtRow.querySelectorAll("button").forEach((b) => b.setAttribute("aria-checked", b.dataset.fmt === f ? "true" : "false"));
      note.textContent = "Getting your file ready…";
      ready = ""; if (sender.clear) sender.clear(); // jumpstart-3d: the other format's code and file go at once (a key in the password box meanwhile reloads nothing), and Start waits for this one
      let file = null;
      try { file = app.makeExportFile ? await app.makeExportFile(f) : null; } catch (e) { file = null; }
      if (!back || my !== gen) return; // jumpstart-3d: a newer click took over
      if (!file) { note.textContent = "Nothing to send yet. Make something first (holes on their own aren't sent)."; return; }
      const name = sender.details.student || (p ? `${p.first} ${p.last}` : "");
      const [first, ...rest] = name.trim().split(/\s+/);
      const details = { student: name, first: p ? p.first : first || "", last: p ? p.last : rest.join(" "), assignment: sender.details.assignment, design: store.doc.name || "", format: f, app: "JumpStart 3D " + VERSION };
      if (p) details.grade = String(p.grade);
      ready = file.name; // jumpstart-3d: beam-ready says "Ready" once its code is on screen
      try { await sender.load(new File([file.bytes], file.name), { details }); } // jumpstart-3d: null if a newer load took over
      catch (e) { if (my === gen) note.textContent = e.message; }
    };
    for (const [v, icon, label, hint] of FORMATS) fmtRow.append(el("button", { class: "btn bs-opt", role: "radio", "data-fmt": v, "aria-checked": "false", title: `${label} (${hint})`, onclick: () => { f = v; try { localStorage.setItem(FMT_KEY, v); } catch (e) {} load(); } }, el("span", { class: "bs-ic" }, icon), el("b", {}, label), el("small", {}, hint)));
    drawWho();
    back = el("div", { class: "modal-back", id: "beam-send", onclick: (e) => { if (e.target === back) close(); } });
    back.append(el("div", { class: "modal bs-modal", role: "dialog", "aria-label": "Send to Class Quest" },
      el("header", {}, el("h2", {}, "📡 Send to my teacher"), el("button", { class: "xbtn", "aria-label": "Close", html: ICON.close, onclick: close })),
      el("div", { class: "mbody bs-body" },
        el("div", { class: "bs-step" }, el("span", { class: "bs-n" }, "1"), el("b", {}, "What do you want to send?")),
        fmtRow,
        el("div", { class: "bs-step" }, el("span", { class: "bs-n" }, "2"), el("b", {}, "Check your name, then press ▶ Show my code"), who, note),
        sender)));
    back.addEventListener("keydown", (e) => { if (e.key === "Escape" && !document.fullscreenElement) close(); });
    document.body.append(back);
    await load();
    app.onExport && app.onExport("beam");
  }
  return { open, close };
}
