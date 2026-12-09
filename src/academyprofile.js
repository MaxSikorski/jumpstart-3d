// jumpstart-3d: JumpStart Academy's data (the JumpStart original 3.0.8.3's academy.js, split in two). This small part loads at
// startup because the tutorials and Send to Class Quest read the student's profile synchronously: the profiles in this
// browser, XP, levels, badges, the QR text, checking a tutorial report and mastering it. The Academy window, its QR codes
// and the leaderboard (academy.js with qr.js) load the first time they are shown, one shared import, a toast if it fails.
// app.academy keeps the original's method names (open, profile, report, home), so its callers do not change.
// Nothing here touches the page, so test/academyprofile.test.mjs runs it in node.

// ------------------------------------------------------------------ the curriculum (the same as Class Quest's)
// each lesson: [title, tutorial id] (null: checked by the teacher, no tutorial)
export const BANDS = {
  "45": { name: "Grades 4–5", course: "Design Explorers", color: "#ea580c",
    levels: ["Sprout Maker", "Shape Shaper", "Hole Hunter", "Pattern Pal", "Print Pilot", "Sculptor", "Builder", "Inventor", "Master Maker", "Legend Maker"],
    units: [["Welcome to 3D design", "🧊"], ["Size and position", "📏"], ["Holes, hollows and soft edges", "🕳️"], ["Copy, mirror and patterns", "🪞"], ["Measure, fit and print", "🖨️"], ["Sculpting characters", "🗿"], ["Buildings and landscapes", "🏡"]],
    lessons: [["Gem trophy", "b-t-gem"], ["Bookmark with your name", "b-bookmark"], ["Garden plant marker", "b-marker"], ["Pyramid paperweight", "b-t-pyramid"], ["Name keychain", "b-keychain"], ["Toy barn", "b-t-barn"], ["Planter pot", "b-t-planter"], ["Soap dish", "b-t-soap"], ["Coaster with drainage channels", "b-coaster"], ["Direction sign", "b-t-arrow"], ["Tic-tac-toe game", "b-tictac"], ["Lighthouse", "b-t-lighthouse"], ["Phone stand (measure and lock)", "b-t-measure"], ["Get it ready to print", "b-printprep"], ["Measure your print", null], ["Pebble pet", "c-pebble"], ["Monster head", "c-monster"], ["Hollow egg ornament", "c-t-egg"], ["Garden shed", "h-shed"], ["Landscape basics: a yard", "l-yard"], ["Will it flood?", "l-flood"]] },
  "68": { name: "Grades 6–8", course: "Design Engineers", color: "#2563eb",
    levels: ["Apprentice", "Technician", "Modeler", "Designer", "Prototyper", "Engineer", "Lead Engineer", "Chief Engineer", "Innovator", "Visionary"],
    units: [["How things get made", "🧊"], ["Precision and angles", "📐"], ["Fit and printing", "🖨️"], ["Sketch-based CAD", "✏️"], ["Mechanisms", "⚙️"], ["Characters and joints", "🗿"], ["Buildings and scale", "🏢"]],
    lessons: [["Name keychain", "b-keychain"], ["Star cookie cutter", "b-cutter"], ["Rocket with fins", "b-rocket"], ["Trinket tray with dividers", "b-tray"], ["Phone stand", "b-phone"], ["Desk organizer with your name", "b-desk"], ["Clearance test gauge", "b-fitgauge"], ["Box with a lid that fits", "b-lidbox"], ["Get it ready to print", "b-printprep"], ["Coaster with drainage channels", "a-coaster"], ["Washers and spacers", "a-washers"], ["Chess pawn (revolve)", "a-pawn"], ["Gear pair", "a-t-gears"], ["Hinged trinket box", "b-t-hinge"], ["Rubber-band racer", "b-proj-racer"], ["Monster head", "c-monster"], ["Hollow egg ornament", "c-t-egg"], ["Your first action figure", "c-fig1"], ["Two-room cabin", "h-cabin"], ["Floor plan drawing", "h-t-plan"], ["Will it flood?", "l-flood"]] },
  "910": { name: "Grades 9–10", course: "Product Design and Engineering", color: "#7c3aed",
    levels: ["Intern", "Associate", "Drafter", "Engineer I", "Engineer II", "Senior Engineer", "Lead Engineer", "Principal", "Chief Engineer", "Fellow"],
    units: [["Sketch-based modelling", "✏️"], ["Parametric shapes", "🏺"], ["Strength and orientation", "🪝"], ["Design for manufacturing", "🖨️"], ["Mechanisms", "🔩"], ["Products and documentation", "📦"], ["Architecture and site", "🏘️"]],
    lessons: [["Washers and spacers", "a-washers"], ["Phone stand from a side profile", "a-phone"], ["Desk name plate", "a-plate"], ["Revolved plant pot", "a-pot"], ["Lofted vase", "a-vase"], ["Cable organizer", "a-cables"], ["Wall hook with screw holes", "a-hook"], ["Shelf bracket with gussets", "a-bracket"], ["Get it ready to print", "b-printprep"], ["Clearance test gauge", "b-fitgauge"], ["Box with a press-fit lid", "a-snapbox"], ["Snug-fit lid", "a-t-lid"], ["Bolt and nut (threads)", "a-bolt"], ["Toy car with spinning wheels", "a-car"], ["Link bracelet", "a-chain"], ["Electronics case", "a-enclosure"], ["Two-colour badge", "a-t-badge"], ["Documentation pack", null], ["L-shaped ranch", "h-ranch"], ["Two-storey house at 1:48", "h-twostory"], ["Will it flood?", "l-flood"]] },
};
export const LEVEL_XP = [0, 100, 250, 450, 700, 1000, 1350, 1750, 2200, 2700];
export const XP_LESSON = 30, XP_EXTRA = 15;
export const bandOf = (grade) => (grade <= 5 ? "45" : grade <= 8 ? "68" : "910");
export const KEY = "jumpstart3d.academy.v1";
// jumpstart-3d: a cap on what the Academy keeps in this browser, so opened profile files cannot fill the storage the design
// rescue copies also need. A real class is far below it (30 students who mastered every lesson come to about 360 KB).
export const MAX_PROFILES = 200, MAX_BYTES = 512 * 1024, MAX_MASTERED = 500;

// the QR code's text: JS3DQ1|first|last|grade|tutorial id|lesson|title|date|check (Class Quest reads it: do not change)
export function qrText(p, tutId, title, lesson, date) {
  const clean = (s) => String(s || "").replace(/[|\n\r]/g, " ").trim().slice(0, 40);
  const body = ["JS3DQ1", clean(p.first), clean(p.last), p.grade, tutId, lesson || 0, clean(title).slice(0, 60), date].join("|");
  return body + "|" + checksum(body);
}
export function checksum(s) { let h = 0x811c9dc5; for (const ch of new TextEncoder().encode(s)) { h ^= ch; h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, "0").slice(0, 6); }

// jumpstart-3d: a profile comes from this browser or from a file anyone can hand over, so every
// field is checked before use: names and avatar are short plain text, the colour is a #rrggbb
// (a CSS url() would fetch from the web), the grade is 4 to 10, and mastered tutorials are
// plain records. Anything else is dropped; a profile without an id or a name is not opened.
const cleanText = (v, n) => (typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, n) : ""); // jumpstart-3d
export function cleanProfile(raw) { // jumpstart-3d
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const id = cleanText(raw.id, 40), first = cleanText(raw.first, 30), last = cleanText(raw.last, 30);
  if (!id || !first || !last) return null;
  const g = Math.round(Number(raw.grade));
  const mastered = Object.create(null);
  if (raw.mastered && typeof raw.mastered === "object" && !Array.isArray(raw.mastered)) {
    for (const [k, m] of Object.entries(raw.mastered).slice(0, MAX_MASTERED)) {
      if (!/^[A-Za-z0-9_.-]{1,60}$/.test(k) || k === "__proto__" || !m || typeof m !== "object") continue;
      const xp = Number(m.xp), lesson = Math.round(Number(m.lesson)), date = cleanText(m.date, 10);
      mastered[k] = { date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "", xp: Number.isFinite(xp) ? Math.min(XP_LESSON, Math.max(0, xp)) : 0, lesson: Number.isFinite(lesson) && lesson > 0 && lesson <= 30 ? lesson : 0, title: cleanText(m.title, 80) };
    }
  }
  return {
    id, first, last, grade: Number.isFinite(g) ? Math.min(10, Math.max(4, g)) : 5,
    avatar: cleanText(raw.avatar, 16) || "🙂", color: typeof raw.color === "string" && /^#[0-9a-f]{6}$/i.test(raw.color) ? raw.color : "#eeeeee",
    mastered, created: Number.isFinite(raw.created) ? raw.created : Date.now(),
  };
}
export const cleanState = (raw) => { // jumpstart-3d: the stored list, cleaned the same way (no duplicate ids)
  const seen = new Set(), profiles = [];
  for (const p of raw && Array.isArray(raw.profiles) ? raw.profiles.slice(0, MAX_PROFILES) : []) { const c = cleanProfile(p); if (c && !seen.has(c.id)) { seen.add(c.id); profiles.push(c); } }
  const active = raw && typeof raw.active === "string" && seen.has(raw.active) ? raw.active : null;
  return { profiles, active };
};
// jumpstart-3d: two copies of one student's mastered tutorials, joined: every tutorial either copy mastered, and where both
// did, the earlier record (a missing date counts as the latest). Opening an older download no longer rolls work back.
export function mergeMastered(a, b) {
  const out = Object.create(null), when = (m) => (m && m.date) || "9999-99-99";
  for (const src of [a, b]) for (const [k, m] of Object.entries(src || {})) {
    if (!(k in out)) { if (Object.keys(out).length < MAX_MASTERED) out[k] = m; } else if (when(m) < when(out[k])) out[k] = m;
  }
  return out;
}
const samePerson = (p, q) => p.first.toLowerCase() === q.first.toLowerCase() && p.last.toLowerCase() === q.last.toLowerCase(); // jumpstart-3d
export const newProfileId = () => "ap" + Math.random().toString(36).slice(2, 9);

// deps: docName() gives the open design's name (app.js passes store.doc.name); loadUI() imports the window (academy.js).
export function initAcademy(app, { docName = () => "", loadUI = () => import("./academy.js") } = {}) { // jumpstart-3d: split from the window
  // jumpstart-3d: two tabs open on one computer share the store, so the store is the one source of truth. A change is a small
  // function (add this profile, record this lesson, ...) run on what is stored at that moment, never a whole copy written back:
  // another tab's saves, additions and removals since this tab loaded all stay. If the write fails (storage full or turned off)
  // the change waits in `pending` and is run again, in order, on the stored state before every later write and when another tab
  // saves, so it is neither lost nor allowed to bring back an old copy. Each tab keeps its own active student (`active`).
  const empty = () => ({ profiles: [], active: null });
  const read = () => { try { return localStorage.getItem(KEY); } catch (e) { return undefined; } }; // undefined: could not read
  const parse = (t) => { try { return t ? cleanState(JSON.parse(t)) : empty(); } catch (e) { return empty(); } }; // checked, not trusted
  let base = read() ?? null; // the store's text as last read or written
  let active = parse(base).active, pending = [];
  const rebuild = () => { // the stored state with this tab's unsaved changes on top (fresh objects each time)
    const L = parse(base);
    for (const op of pending) op(L);
    L.active = L.profiles.some((p) => p.id === active) ? active : null;
    return L;
  };
  let S = rebuild();
  const fresh = (t = read()) => { if (t !== undefined) base = t; S = rebuild(); active = S.active; return S; };
  // run op(state) on the latest state and save it; op returns false to change nothing (then nothing is written)
  const change = (op) => {
    fresh();
    const next = rebuild();
    if (op(next) === false) return false;
    next.active = next.profiles.some((p) => p.id === next.active) ? next.active : null;
    S = next; active = next.active;
    const text = JSON.stringify(next);
    try { localStorage.setItem(KEY, text); base = text; pending = []; }
    catch (e) { pending.push(op); app.toast("Could not save your Academy profile on this computer (its storage is full or turned off). Use ⬇️ Download to keep a copy.", "err"); }
    return true;
  };
  // jumpstart-3d: another tab saved: show it here at once (the window reads core.state() each time it draws)
  if (typeof addEventListener === "function") addEventListener("storage", (e) => { if (e.key === KEY) fresh(e.newValue); else if (e.key === null) fresh(); });
  const fits = (next) => next.profiles.length <= MAX_PROFILES && JSON.stringify(next).length <= MAX_BYTES; // jumpstart-3d
  const full = () => app.toast(`This computer already keeps as many Academy profiles as it can (${MAX_PROFILES} profiles or ${MAX_BYTES / 1024} KB). Remove one you no longer need first.`, "err"); // jumpstart-3d
  const profile = () => S.profiles.find((p) => p.id === S.active) || null;
  const xpOf = (p) => Object.values(p.mastered || {}).reduce((a, m) => a + (m.xp || 0), 0);
  const levelOf = (p) => { const xp = xpOf(p); let i = 0; while (i < LEVEL_XP.length - 1 && xp >= LEVEL_XP[i + 1]) i++; return { n: i + 1, title: BANDS[bandOf(p.grade)].levels[i], xp, cur: LEVEL_XP[i], next: LEVEL_XP[i + 1], pct: LEVEL_XP[i + 1] ? (xp - LEVEL_XP[i]) / (LEVEL_XP[i + 1] - LEVEL_XP[i]) : 1 }; };
  const lessonOf = (p, tutId) => { const L = BANDS[bandOf(p.grade)].lessons; const k = L.findIndex((l) => l[1] === tutId); return k >= 0 ? k + 1 : 0; };
  const badges = (p) => {
    const B = BANDS[bandOf(p.grade)], m = p.mastered || {}, has = (id) => !!m[id], lv = levelOf(p);
    const out = [["🎉", "First Build", "Master your first tutorial", Object.keys(m).length >= 1]];
    B.units.forEach((u, i) => { const ids = B.lessons.slice(i * 3, i * 3 + 3).map((l) => l[1]).filter(Boolean); out.push([u[1], u[0], `Master every tutorial in Unit ${i + 1}`, ids.length > 0 && ids.every(has)]); });
    out.push(["🧭", "Explorer", "Master 5 tutorials from outside your course", Object.values(m).filter((x) => !x.lesson).length >= 5]);
    out.push(["🏃", "Halfway There", "Master 10 lessons of your course", Object.values(m).filter((x) => x.lesson).length >= 10]);
    out.push(["💎", "1,000 XP Club", "Reach 1,000 XP", lv.xp >= 1000], ["👑", "2,000 XP Club", "Reach 2,000 XP", lv.xp >= 2000]);
    return out;
  };
  const tutTitle = (id) => { const t = app.tutorials && app.tutorials.list.find((x) => x.id === id); return t ? t.title : id; };
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

  // ------------------------------------------------------------------ changing the profiles (the window calls these)
  // jumpstart-3d: each is one change() (see above), so it also works when run again on a newer stored state
  const byId = (s, id) => s.profiles.find((q) => q.id === id) || null;
  const setActive = (id) => { change((s) => { s.active = id; }); };
  // a profile into the state: a new id is added (within the caps), the same student's copy is merged (nothing mastered lost);
  // gives "added", "merged", or null (the caps, or the id now belongs to someone else)
  const put = (s, prof) => {
    const old = byId(s, prof.id);
    if (old && !samePerson(old, prof)) return null;
    if (old) old.mastered = mergeMastered(old.mastered, prof.mastered); else s.profiles.push(cleanProfile(prof)); // a copy
    s.active = prof.id;
    return fits(s) ? (old ? "merged" : "added") : null;
  };
  const freeId = (p) => { while (byId(S, p.id)) p.id = newProfileId(); }; // S: fresh() was just run
  function addProfile(d) { // jumpstart-3d: a new profile, within the caps; gives the kept profile, or null (and a toast)
    const p = cleanProfile(d);
    if (!p) { app.toast("Type your first and last name.", "err"); return null; }
    fresh(); freeId(p);
    if (!change((s) => (put(s, p) === "added" ? undefined : false))) { full(); return null; }
    return byId(S, p.id);
  }
  function updateProfile(p0, d) { // jumpstart-3d: an edit keeps the id and the mastered tutorials, and is checked like the rest
    let gone = false, bad = false;
    // jumpstart-3d: two tabs: the stored copy is edited (it has the other tab's lessons); one removed there stays removed
    const ok = change((s) => {
      const p = byId(s, p0.id);
      if (!p) { gone = true; return false; }
      const c = cleanProfile({ ...p, ...d, id: p.id, mastered: p.mastered });
      if (!c) { bad = true; return false; }
      Object.assign(p, c); s.active = p.id;
    });
    if (gone) app.toast(`${p0.first || "This"}'s profile was removed from this computer (in another window), so this edit was not saved. Open its downloaded file to bring it back.`, "err");
    else if (bad) app.toast("Type your first and last name.", "err");
    return ok ? byId(S, p0.id) : null;
  }
  // jumpstart-3d: an opened profile file. Same id and same name: the two copies are merged (nothing mastered is lost, the
  // earlier date wins). Same id but another name (a copied file): it is added as a new profile, so nobody's is replaced.
  function importProfile(d) {
    const prof = d && typeof d === "object" && d.app === "jumpstart-academy" ? cleanProfile(d.profile) : null; // every field checked
    if (!prof) { app.toast("That isn't a JumpStart Academy profile file.", "err"); return null; }
    const old = byId(fresh(), prof.id), had = old ? Object.keys(old.mastered).length : 0;
    const merging = !!old && samePerson(old, prof);
    if (old && !merging) freeId(prof);
    let how = null;
    if (!change((s) => { const r = put(s, prof); how ??= r; return r ? undefined : false; })) { full(); return null; }
    const kept = byId(S, prof.id);
    if (how === "merged") { const added = Object.keys(kept.mastered).length - had; app.toast(added > 0 ? `Opened ${kept.first}'s profile: ${added} mastered tutorial${added === 1 ? "" : "s"} added to the copy on this computer.` : `Opened ${kept.first}'s profile (this computer already had everything in it).`); }
    else app.toast(old ? `Opened ${kept.first}'s profile as a new profile (another profile on this computer had the same id).` : `Opened ${kept.first}'s profile.`);
    return kept;
  }
  function removeProfile(id) { // jumpstart-3d: "Remove from this computer" (the downloaded file, if any, still opens it again)
    return change((s) => { const n = s.profiles.length; s.profiles = s.profiles.filter((p) => p.id !== id); if (s.profiles.length === n) return false; });
  }
  // the student mastered a tutorial: record it once, and say what changed (for the window)
  function master(p0, tut) {
    let rec = null, lv0 = 0, b0 = 0, was = null;
    // jumpstart-3d: two tabs: recorded in the stored copy (with the other tab's lessons). The student is working in this tab
    // right now, so a profile removed in the other tab meanwhile is kept with this tab's copy rather than losing the work.
    change((s) => {
      let p = byId(s, p0.id);
      if (!p) { const c = cleanProfile(p0); if (!c) return false; s.profiles.push((p = c)); }
      if (!rec) { // the first run decides; a run again (after a failed save) records the same lesson and date
        was = p.mastered[tut.id] || null; lv0 = levelOf(p).n; b0 = badges(p).filter((x) => x[3]).length;
        rec = was || { date: today(), xp: lessonOf(p, tut.id) ? XP_LESSON : XP_EXTRA, lesson: lessonOf(p, tut.id), title: tut.title };
      }
      if (p.mastered[tut.id]) return false; // already stored: nothing to write
      p.mastered[tut.id] = { ...rec }; s.active = p.id;
    });
    const p = byId(S, p0.id) || p0, lv = levelOf(p), newB = badges(p).filter((x) => x[3]).length > b0;
    return { fresh: !was, levelUp: lv.n > lv0 ? lv : null, newBadge: newB, p }; // jumpstart-3d: p: the profile as now stored
  }

  // ------------------------------------------------------------------ the window, loaded on first use
  const core = { app, state: () => S, profile, xpOf, levelOf, lessonOf, badges, tutTitle, setActive, addProfile, updateProfile, importProfile, removeProfile };
  let uiLoading, ui = null;
  const load = () => (uiLoading ??= loadUI().then(({ initAcademyUI }) => (ui = initAcademyUI(app, core))));
  async function withUI(fn) { // jumpstart-3d: like app.openMarble: one shared import, a toast (and a retry next time) if it fails
    let u;
    try { u = await load(); }
    catch (error) { uiLoading = undefined; app.toast("Could not open JumpStart Academy: " + ((error && error.message) || error), "err"); return; }
    fn(u);
  }

  // ------------------------------------------------------------------ checking work and mastering
  // rep: { tut, steps: [{ k, title, status, how, when }], ok } from the tutorial runner. The answer is given at once (the
  // tutorial closes when it passes); the window that shows it (the QR code, or what to fix) opens when it has loaded.
  function report(rep, opts = {}) {
    const p = profile(); if (!p) return;
    const extra = [];
    // the design should carry the student's name (the tutorials name it "Last, First, Item")
    const name = String(docName() || ""), nm = name.toLowerCase(); // jumpstart-3d: the name comes from app.js (no store import here)
    const nameOk = nm.includes(p.first.toLowerCase()) && nm.includes(p.last.toLowerCase());
    if (!nameOk && rep.tut.mode !== "plan") extra.push({ title: "Your name on the design", status: "bad", why: `The design is named "${name || "Untitled"}". It must include your name (${p.last}, ${p.first}) so the work is yours.`, fix: `Name it ${p.last}, ${p.first}, ${rep.tut.item}.`, k: 0 });
    const bad = [...rep.steps.filter((s) => s.status === "todo" || s.status === "changed"), ...extra];
    if (bad.length === 0) { const { p: cur, ...shown } = master(p, rep.tut); withUI((u) => u.showQR(cur, rep.tut.id, shown)); return true; } // jumpstart-3d: cur: the stored copy
    withUI((u) => u.showCheck(rep, bad, extra, opts));
    return false;
  }
  return {
    open: () => withUI((u) => u.open()), home: () => withUI((u) => u.open()), profile, report,
    load, get ui() { return ui; }, // jumpstart-3d: tests: the window module once loaded (null until then)
    _state: () => S, _qrText: qrText,
  };
}
