// jumpstart-3d: JumpStart Academy's data half (src/academyprofile.js, split from the JumpStart original 3.0.8.62's academy.js),
// run in node: node --test test/academyprofile.test.mjs
// 1. The window (academy.js with qr.js) is not part of the data module: it loads on first use, one shared import, a toast and
//    a retry if it fails; report() still answers at once (the tutorial closes when it passes).
// 2. Data safety: an opened profile file with a stored profile's id is merged (nothing mastered lost, earliest date kept), or
//    added as a new profile when the name differs; caps of 200 profiles and 512 KB; a failed save says so; Remove.
// 3. Wire formats stay the original's: the QR text Class Quest reads, and the profile file the Download button writes.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initAcademy, cleanState, mergeMastered, qrText, KEY, MAX_PROFILES, MAX_BYTES, MAX_MASTERED } from "../src/academyprofile.js";

// a localStorage stand-in; quota: setItem throws once the stored text would pass it
function fakeStorage(seed = {}, quota = Infinity) {
  const m = new Map(Object.entries(seed));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { if (String(v).length > quota) { const e = new Error("QuotaExceededError"); e.name = "QuotaExceededError"; throw e; } m.set(k, String(v)); }, removeItem: (k) => m.delete(k), _m: m };
}
function setup({ seed, quota, failLoads = 0, name = "" } = {}) {
  const ls = fakeStorage(seed ? { [KEY]: JSON.stringify(seed) } : {}, quota);
  Object.defineProperty(globalThis, "localStorage", { value: ls, configurable: true, writable: true });
  const toasts = [], calls = [];
  let loads = 0, docName = name;
  const loadUI = async () => {
    loads++;
    if (loads <= failLoads) throw new Error("Failed to fetch dynamically imported module");
    return { initAcademyUI: (app, core) => { calls.push(["init", typeof core.importProfile]); return { open: () => calls.push(["open"]), showQR: (p, id, o) => calls.push(["qr", id, o]), showCheck: (rep, bad) => calls.push(["check", bad.map((b) => b.title)]) }; } };
  };
  const app = { toast: (msg, kind) => toasts.push([msg, kind || ""]), tutorials: { list: [] } };
  const academy = initAcademy(app, { docName: () => docName, loadUI });
  return { academy, app, ls, toasts, calls, loads: () => loads, setName: (n) => { docName = n; }, stored: () => JSON.parse(ls.getItem(KEY)) };
}
const tick = () => new Promise((r) => setTimeout(r, 0));
const maria = (mastered = {}, extra = {}) => ({ id: "apmaria1", first: "Maria", last: "Lopez", grade: 5, avatar: "🦊", color: "#fde68a", mastered, created: 1, ...extra });
const rec = (date, lesson = 1, title = "Gem trophy") => ({ date, xp: lesson ? 30 : 15, lesson, title });
const file = (p) => ({ app: "jumpstart-academy", v: 1, profile: p });
// reach the functions the window calls (the loader is handed core): capture it
function withCore(opts) {
  let captured;
  const s = setup(opts);
  const academy = initAcademy(s.app, { docName: () => "", loadUI: async () => ({ initAcademyUI: (app, c) => { captured = c; return { open() {}, showQR() {}, showCheck() {} }; } }) });
  return { ...s, academy, core: async () => { await academy.load(); return captured; } };
}

test("the data module loads in node without the window or the QR encoder", () => {
  const text = readFileSync(new URL("../src/academyprofile.js", import.meta.url), "utf8");
  assert.equal(/^\s*import\s/m.test(text), false, "academyprofile.js has no static imports (so qr.js and the window stay out of startup)");
  assert.match(text, /import\("\.\/academy\.js"\)/, "the window is a dynamic import");
  const app = readFileSync(new URL("../src/app.js", import.meta.url), "utf8");
  assert.match(app, /import \{ initAcademy \} from "\.\/academyprofile\.js"/);
  assert.doesNotMatch(app, /from "\.\/academy\.js"/, "app.js must not import the window statically");
});

test("open() loads the window once, shared by quick clicks; profile() needs no window", async () => {
  const s = setup({ seed: { profiles: [maria()], active: "apmaria1" } });
  assert.equal(s.academy.profile().first, "Maria");
  assert.equal(s.loads(), 0, "nothing loaded at startup");
  assert.equal(s.academy.ui, null);
  await Promise.all([s.academy.open(), s.academy.open(), s.academy.home()]);
  assert.equal(s.loads(), 1, "one shared import");
  assert.deepEqual(s.calls.filter((c) => c[0] === "open").length, 3);
  assert.ok(s.academy.ui);
});

test("a window that fails to load says so, and the next click tries again", async () => {
  const s = setup({ failLoads: 1 });
  await s.academy.open();
  assert.equal(s.toasts.length, 1);
  assert.match(s.toasts[0][0], /^Could not open JumpStart Academy: Failed to fetch/);
  assert.equal(s.toasts[0][1], "err");
  await s.academy.open();
  assert.equal(s.loads(), 2, "retried");
  assert.deepEqual(s.calls.at(-1), ["open"]);
});

test("report() answers at once: a pass is mastered and saved before the window loads", async () => {
  const s = setup({ seed: { profiles: [maria()], active: "apmaria1" }, name: "Lopez, Maria, Gem trophy" });
  const tut = { id: "b-t-gem", title: "Gem trophy", item: "Gem trophy", mode: "beginner" };
  const passed = s.academy.report({ tut, steps: [{ k: 0, title: "Name it", status: "ok" }], ok: true }, {});
  assert.equal(passed, true, "a boolean, not a promise (tutorials.js closes the tutorial on true)");
  const m = s.stored().profiles[0].mastered["b-t-gem"];
  assert.equal(m.xp, 30); assert.equal(m.lesson, 1); assert.match(m.date, /^\d{4}-\d{2}-\d{2}$/);
  await tick(); await tick();
  assert.deepEqual(s.calls.find((c) => c[0] === "qr"), ["qr", "b-t-gem", { fresh: true, levelUp: null, newBadge: true }]);
  // the same tutorial again: not fresh, no double XP
  assert.equal(s.academy.report({ tut, steps: [], ok: true }), true);
  await tick(); await tick();
  assert.equal(s.calls.filter((c) => c[0] === "qr").at(-1)[2].fresh, false);
  assert.equal(Object.keys(s.stored().profiles[0].mastered).length, 1);
});

test("report() on unfinished work or a design without the student's name returns false and shows what to fix", async () => {
  const s = setup({ seed: { profiles: [maria()], active: "apmaria1" }, name: "Untitled" });
  const tut = { id: "b-t-gem", title: "Gem trophy", item: "Gem trophy", mode: "beginner" };
  assert.equal(s.academy.report({ tut, steps: [{ k: 0, title: "Cylinder", status: "todo" }], ok: false }, {}), false);
  await tick(); await tick();
  assert.deepEqual(s.calls.find((c) => c[0] === "check"), ["check", ["Cylinder", "Your name on the design"]]);
  assert.deepEqual(s.stored().profiles[0].mastered, {}, "nothing mastered");
  s.setName("Lopez, Maria, Gem");
  assert.equal(s.academy.report({ tut, steps: [{ k: 0, title: "Cylinder", status: "ok" }], ok: true }, {}), true);
  // no profile: undefined (falsy), like the original
  const none = setup();
  assert.equal(none.academy.report({ tut, steps: [], ok: true }), undefined);
});

test("opening an older copy of the same profile merges: nothing mastered is lost, the earliest date wins", async () => {
  const stored = maria({ "b-t-gem": rec("2026-11-05"), "b-bookmark": rec("2026-11-06", 2, "Bookmark") });
  const s = withCore({ seed: { profiles: [stored], active: null } });
  const c = await s.core();
  // the file: an older download (gem done earlier there, no bookmark), plus one the stored copy lacks; the name in another case
  const kept = c.importProfile(file(maria({ "b-t-gem": rec("2026-11-01"), "b-marker": rec("2026-11-02", 3, "Marker") }, { first: "maria", grade: 9, avatar: "🐼" })));
  assert.ok(kept);
  const after = s.stored();
  assert.equal(after.profiles.length, 1, "not added twice");
  assert.equal(after.active, "apmaria1");
  const p = after.profiles[0];
  assert.deepEqual(Object.keys(p.mastered).sort(), ["b-bookmark", "b-marker", "b-t-gem"]);
  assert.equal(p.mastered["b-t-gem"].date, "2026-11-01", "earliest date kept");
  assert.equal(p.mastered["b-bookmark"].date, "2026-11-06", "not rolled back by the older file");
  assert.equal(p.first, "Maria"); assert.equal(p.grade, 5); assert.equal(p.avatar, "🦊", "this computer's copy keeps its details");
  assert.match(s.toasts.at(-1)[0], /1 mastered tutorial added/);
  // opening the same file again changes nothing
  c.importProfile(file(maria({ "b-t-gem": rec("2026-11-01") })));
  assert.equal(Object.keys(s.stored().profiles[0].mastered).length, 3);
  assert.match(s.toasts.at(-1)[0], /already had everything/);
});

test("a file with a stored profile's id but another student's name is added as a new profile, replacing nobody", async () => {
  const s = withCore({ seed: { profiles: [maria({ "b-t-gem": rec("2026-11-05") })], active: "apmaria1" } });
  const c = await s.core();
  const kept = c.importProfile(file({ id: "apmaria1", first: "Sam", last: "Chen", grade: 7, mastered: { "b-keychain": rec("2026-11-07") } }));
  const after = s.stored();
  assert.equal(after.profiles.length, 2);
  assert.notEqual(kept.id, "apmaria1");
  assert.equal(after.active, kept.id);
  const m = after.profiles.find((p) => p.id === "apmaria1");
  assert.equal(m.first, "Maria"); assert.deepEqual(Object.keys(m.mastered), ["b-t-gem"], "Maria untouched");
  assert.match(s.toasts.at(-1)[0], /as a new profile/);
});

test("not a profile file: refused with the original's message", async () => {
  const s = withCore();
  const c = await s.core();
  assert.equal(c.importProfile({ app: "other", profile: maria() }), null);
  assert.equal(c.importProfile(null), null);
  assert.equal(c.importProfile(file({ id: "x", first: "", last: "Y" })), null);
  assert.equal(s.toasts.length, 3);
  assert.ok(s.toasts.every(([m, k]) => m === "That isn't a JumpStart Academy profile file." && k === "err"));
  assert.equal(s.ls.getItem(KEY), null, "nothing written");
});

test(`no new profile past ${MAX_PROFILES} profiles`, async () => {
  const many = Array.from({ length: MAX_PROFILES }, (_, i) => ({ id: "p" + i, first: "F" + i, last: "L" + i, grade: 6 }));
  const s = withCore({ seed: { profiles: many, active: null } });
  const c = await s.core(), before = s.ls.getItem(KEY);
  assert.equal(c.addProfile({ id: "new1", first: "New", last: "Kid", grade: 5 }), null);
  assert.equal(c.importProfile(file({ id: "new2", first: "Other", last: "Kid", grade: 5 })), null);
  assert.equal(s.ls.getItem(KEY), before, "nothing written");
  assert.equal(s.toasts.length, 2);
  assert.ok(s.toasts.every(([m, k]) => /as many Academy profiles as it can/.test(m) && k === "err"));
  // removing one makes room
  assert.equal(c.removeProfile("p0"), true);
  assert.ok(c.addProfile({ id: "new1", first: "New", last: "Kid", grade: 5 }));
  assert.equal(s.stored().profiles.length, MAX_PROFILES);
});

test(`no new profile once the Academy would store more than ${MAX_BYTES / 1024} KB`, async () => {
  const big = (i) => { const m = {}; for (let k = 0; k < 500; k++) m[("tutorial-" + k).padEnd(60, "x")] = { date: "2026-11-01", xp: 15, lesson: 0, title: "T".repeat(80) }; return { id: "b" + i, first: "Big" + i, last: "Profile", grade: 8, mastered: m, created: 1 }; }; // about 98 KB stored each
  const s = withCore({ seed: { profiles: [0, 1, 2, 3, 4].map(big), active: null } });
  const c = await s.core();
  assert.ok(JSON.stringify(c.state()).length < MAX_BYTES, "five fit (about 488 KB)");
  assert.equal(c.importProfile(file(big(5))), null, "the sixth would pass 512 KB");
  assert.match(s.toasts.at(-1)[0], /512 KB/);
  assert.equal(c.state().profiles.length, 5);
  assert.ok(c.addProfile({ id: "small", first: "Small", last: "One", grade: 5 }), "a small profile still fits");
});

// jumpstart-3d: third review: a change whose save fails is dropped (the toast says so), never kept in the page to be retried later
test("a failed save shows a toast and is dropped; a pass still shows its QR code", async () => {
  const s = withCore({ quota: 10 });
  const c = await s.core();
  assert.equal(c.addProfile({ id: "apx", first: "Ana", last: "Ruiz", grade: 4 }), null, "not saved, so not kept");
  assert.equal(s.toasts.length, 1);
  assert.match(s.toasts[0][0], /^Could not save your Academy profile on this computer/);
  assert.equal(s.toasts[0][1], "err");
  assert.equal(s.academy.profile(), null);
  assert.deepEqual(c.state().profiles, [], "the page shows what is stored");
  // storage fills up after Maria was saved: her pass answers and shows its QR code (with the lesson), but nothing is stored
  const f = withCore({ seed: { profiles: [maria()], active: "apmaria1" }, quota: 10 });
  const fc = await f.core();
  const tut = { id: "b-t-gem", title: "Gem trophy", item: "Gem trophy", mode: "beginner" };
  const shown = [];
  const academy = initAcademy(f.app, { docName: () => "Lopez, Maria, Gem trophy", loadUI: async () => ({ initAcademyUI: () => ({ showQR: (p, id, o) => shown.push([p, id, o]) }) }) });
  assert.equal(academy.report({ tut, steps: [], ok: true }), true);
  await tick(); await tick();
  assert.equal(shown[0][1], "b-t-gem");
  assert.equal(shown[0][0].mastered["b-t-gem"].xp, 30, "the QR code has the lesson");
  assert.equal(shown[0][2].fresh, false, "not saved, so not shown as freshly mastered (fourth review)"); // jumpstart-3d
  assert.deepEqual(f.stored().profiles[0].mastered, {}, "not stored");
  assert.deepEqual(Object.keys(academy.profile().mastered), [], "and not shown as mastered in the page");
  assert.match(f.toasts.at(-1)[0], /^Could not save your Academy profile/);
  assert.equal(fc.state().profiles.length, 1);
});

test("Remove from this computer: the profile goes, and the active one is cleared", async () => {
  const s = withCore({ seed: { profiles: [maria(), { id: "ap2", first: "Sam", last: "Chen", grade: 7 }], active: "apmaria1" } });
  const c = await s.core();
  assert.equal(c.removeProfile("apmaria1"), true);
  assert.deepEqual(s.stored(), { profiles: s.stored().profiles, active: null });
  assert.deepEqual(s.stored().profiles.map((p) => p.first), ["Sam"]);
  assert.equal(s.academy.profile(), null);
  assert.equal(c.removeProfile("nobody"), false);
});

test("merging stays within 500 mastered tutorials and ignores what cleanProfile drops", () => {
  const a = {}, b = {};
  for (let i = 0; i < 400; i++) a["a" + i] = rec("2026-01-01");
  for (let i = 0; i < 400; i++) b["b" + i] = rec("2026-01-01");
  assert.equal(Object.keys(mergeMastered(a, b)).length, 500);
  assert.equal(mergeMastered({ x: rec("") }, { x: rec("2026-01-02") }).x.date, "2026-01-02", "a dated record beats an undated one");
  assert.equal(Object.getPrototypeOf(mergeMastered({}, {})), null);
});

test("wire formats: the QR text Class Quest reads and the downloaded profile file are the original's", async () => {
  assert.equal(qrText({ first: "Maria", last: "Lopez", grade: 5 }, "b-t-gem", "Gem trophy", 1, "2026-12-09"), "JS3DQ1|Maria|Lopez|5|b-t-gem|1|Gem trophy|2026-12-09|7f27a3");
  assert.equal(qrText({ first: "A|B", last: "C\nD", grade: 9 }, "a-pot", "Pot", 0, "2026-01-01").split("|").length, 9, "separators in names are removed");
  // the profile file the window's Download button writes ({ app, v: 1, profile }) opens again, same fields
  const s = withCore();
  const c = await s.core();
  const p = maria({ "b-t-gem": rec("2026-11-05") });
  const text = JSON.stringify({ app: "jumpstart-academy", v: 1, profile: p }, null, 1);
  const back = c.importProfile(JSON.parse(text));
  assert.deepEqual({ ...back, mastered: { ...back.mastered } }, p);
  assert.deepEqual(cleanState({ profiles: "x" }), { profiles: [], active: null }, "a broken store does not break the chooser");
});

// jumpstart-3d: review of the 3.0.8.62 port: two tabs open for one student. Each tab loaded the profiles once, so the second tab's
// save wrote its old copy over the first tab's work. Now every change is made to what is stored at that moment, and a tab follows
// the other's saves (the storage event). Two separate module instances share one fake localStorage, as two tabs share the real one.
test("two tabs: mastering different lessons for one student keeps both, and a tab follows the other's saves", async () => {
  const ls = fakeStorage({ [KEY]: JSON.stringify({ profiles: [maria(), { id: "ap2", first: "Sam", last: "Chen", grade: 7 }], active: "apmaria1" }) });
  Object.defineProperty(globalThis, "localStorage", { value: ls, configurable: true, writable: true });
  const listeners = [];
  const saved = Object.getOwnPropertyDescriptor(globalThis, "addEventListener");
  Object.defineProperty(globalThis, "addEventListener", { value: (type, fn) => listeners.push([type, fn]), configurable: true, writable: true });
  try {
    const tab = async (q) => {
      const mod = await import("../src/academyprofile.js?" + q);
      const toasts = [], captured = {};
      const app = { toast: (m, k) => toasts.push([m, k || ""]), tutorials: { list: [] } };
      const academy = mod.initAcademy(app, { docName: () => "Lopez, Maria, Thing", loadUI: async () => ({ initAcademyUI: (a, c) => { captured.core = c; return { open() {}, showQR() {}, showCheck() {} }; } }) });
      await academy.load();
      return { academy, core: captured.core, toasts };
    };
    const A = await tab("tabA"), B = await tab("tabB");
    const pass = (t, id, title) => t.academy.report({ tut: { id, title, item: title, mode: "beginner" }, steps: [], ok: true }, {});
    assert.equal(pass(A, "b-t-gem", "Gem trophy"), true);
    assert.equal(pass(B, "b-bookmark", "Bookmark"), true); // B never saw A's save
    const stored = () => JSON.parse(ls.getItem(KEY));
    assert.deepEqual(Object.keys(stored().profiles[0].mastered).sort(), ["b-bookmark", "b-t-gem"], "the second save keeps the first tab's lesson");
    // the storage event: A hears B's save and shows it without a reload
    for (const [type, fn] of listeners.filter(([t]) => t === "storage")) fn({ key: KEY, newValue: ls.getItem(KEY) });
    assert.deepEqual(Object.keys(A.academy.profile().mastered).sort(), ["b-bookmark", "b-t-gem"], "tab A follows tab B's save");
    // A removes Sam; B (which still lists Sam) edits Maria: Sam stays removed, and Maria keeps both lessons
    assert.equal(A.core.removeProfile("ap2"), true);
    const bMaria = B.core.state().profiles.find((p) => p.id === "apmaria1");
    assert.ok(B.core.updateProfile(bMaria, { avatar: "🐼" }));
    assert.deepEqual(stored().profiles.map((p) => p.id), ["apmaria1"], "a removed profile is not brought back by the other tab");
    assert.equal(stored().profiles[0].avatar, "🐼");
    assert.deepEqual(Object.keys(stored().profiles[0].mastered).sort(), ["b-bookmark", "b-t-gem"]);
    // each tab keeps its own active student when the other switches
    assert.ok(A.core.addProfile({ id: "ap3", first: "Lee", last: "Park", grade: 6 }));
    pass(B, "b-marker", "Garden plant marker");
    assert.equal(B.academy.profile().id, "apmaria1", "B is still Maria's tab");
    assert.deepEqual(Object.keys(stored().profiles.find((p) => p.id === "apmaria1").mastered).sort(), ["b-bookmark", "b-marker", "b-t-gem"]);
    assert.deepEqual(stored().profiles.map((p) => p.id), ["apmaria1", "ap3"], "Lee, added by A, kept by B's save");
    assert.deepEqual(A.toasts.concat(B.toasts).filter(([, k]) => k === "err"), []);
    // jumpstart-3d: fourth review: A removes Maria while B is still working as her. A removal wins: B's pass is not saved and
    // never brings her back; B is told, and B now shows what is stored (no student picked)
    assert.equal(A.core.removeProfile("apmaria1"), true);
    assert.equal(pass(B, "b-t-pyramid", "Pyramid paperweight"), true, "the pass still answers (the tutorial closes)");
    assert.deepEqual(stored().profiles.map((p) => p.id), ["ap3"], "Maria stays removed");
    assert.equal(B.academy.profile(), null, "B refreshed");
    assert.deepEqual(B.toasts.at(-1), ["This student was removed on this computer (in another window), so this lesson was not saved.", "err"]);
  } finally {
    if (saved) Object.defineProperty(globalThis, "addEventListener", saved); else delete globalThis.addEventListener;
  }
});

// jumpstart-3d: second review of the 3.0.8.62 port. Two tabs again, as above (two module instances, one storage), but the storage
// can be made to fail for a while. (1) A tab whose save failed held its old copy and, once storage worked again, wrote it whole
// over the other tab's newer lesson. Now every write starts from what is stored and adds only this tab's own unsaved changes.
// (2) An Edit form left open in one tab brought back a profile the other tab had removed. Now a removal wins: the edit is refused
// with a message.
async function twoTabs() {
  const m = new Map([[KEY, JSON.stringify({ profiles: [maria(), { id: "ap2", first: "Sam", last: "Chen", grade: 7 }], active: "apmaria1" })]]);
  let failing = false;
  const ls = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { if (failing) throw Object.assign(new Error("QuotaExceededError"), { name: "QuotaExceededError" }); m.set(k, String(v)); }, removeItem: (k) => m.delete(k) };
  Object.defineProperty(globalThis, "localStorage", { value: ls, configurable: true, writable: true });
  const tab = async (q) => {
    const mod = await import("../src/academyprofile.js?" + q);
    const toasts = [], captured = {};
    const app = { toast: (msg, k) => toasts.push([msg, k || ""]), tutorials: { list: [] } };
    const academy = mod.initAcademy(app, { docName: () => "Lopez, Maria, Thing", loadUI: async () => ({ initAcademyUI: (a, c) => { captured.core = c; return { open() {}, showQR() {}, showCheck() {} }; } }) });
    await academy.load();
    return { academy, core: captured.core, toasts };
  };
  const pass = (t, id, title) => t.academy.report({ tut: { id, title, item: title, mode: "beginner" }, steps: [], ok: true }, {});
  const stored = () => JSON.parse(m.get(KEY));
  return { tab, pass, stored, fail: (v) => { failing = v; } };
}

test("two tabs: a tab whose save failed does not write its old copy over the other tab's lesson later", async () => {
  const t = await twoTabs();
  const A = await t.tab("failA"), B = await t.tab("failB");
  t.fail(true);
  assert.equal(t.pass(A, "b-t-gem", "Gem trophy"), true, "A's pass still shows its QR code");
  assert.match(A.toasts.at(-1)[0], /^Could not save your Academy profile/);
  t.fail(false);
  assert.equal(t.pass(B, "b-bookmark", "Bookmark"), true); // B saves its lesson
  A.core.setActive("ap2"); // storage works again: A switches student
  const mariaNow = t.stored().profiles.find((p) => p.id === "apmaria1");
  assert.deepEqual(Object.keys(mariaNow.mastered), ["b-bookmark"], "B's lesson stays; A's failed save was dropped (A was told), not replayed"); // jumpstart-3d: third review
  assert.deepEqual(Object.keys(A.core.state().profiles.find((p) => p.id === "apmaria1").mastered), ["b-bookmark"], "A shows what is stored");
  assert.equal(A.academy.profile().id, "ap2");
  // A's next change after a success writes nothing old: B removes Sam, A switches back, Sam stays removed
  assert.equal(B.core.removeProfile("ap2"), true);
  A.core.setActive("apmaria1");
  assert.deepEqual(t.stored().profiles.map((p) => p.id), ["apmaria1"]);
});

test("two tabs: saving a stale Edit form for a profile removed in the other tab is refused with a message", async () => {
  const t = await twoTabs();
  const A = await t.tab("editA"), B = await t.tab("editB");
  const aSam = A.core.state().profiles.find((p) => p.id === "ap2"); // A's Edit form is open on Sam
  assert.equal(B.core.removeProfile("ap2"), true);
  assert.equal(A.core.updateProfile(aSam, { ...aSam, avatar: "🐼" }), null);
  assert.deepEqual(t.stored().profiles.map((p) => p.id), ["apmaria1"], "Sam stays removed");
  assert.match(A.toasts.at(-1)[0], /removed from this computer/);
  assert.equal(A.toasts.at(-1)[1], "err");
  assert.equal(A.core.state().profiles.some((p) => p.id === "ap2"), false, "A shows the removal now");
  // an edit that failed to save, for a profile then removed elsewhere, is dropped too rather than brought back later
  const aMaria = A.core.state().profiles.find((p) => p.id === "apmaria1");
  t.fail(true);
  assert.equal(A.core.updateProfile(aMaria, { ...aMaria, avatar: "🐙" }), null, "not saved, so dropped (third review)"); // jumpstart-3d
  assert.equal(A.core.state().profiles.find((p) => p.id === "apmaria1").avatar, "🦊");
  t.fail(false);
  assert.equal(B.core.removeProfile("apmaria1"), true);
  assert.ok(A.core.addProfile({ id: "ap9", first: "Lee", last: "Park", grade: 6 }));
  assert.deepEqual(t.stored().profiles.map((p) => p.id), ["ap9"], "Maria's removal wins over A's unsaved edit");
});

// jumpstart-3d: third review of the 3.0.8.62 port. A failed save used to wait in a replay queue and run again before every later
// write, on whatever was stored by then. Two bugs came from that: a replayed lesson brought back a profile the other tab had
// removed, and a replayed addition, refused by the caps at replay time, was still written (201 profiles). Now there is no queue: a
// change is one read-modify-write on what is stored at that moment, and a failed write drops the change (the toast says so).
test("two tabs: a lesson whose save failed does not bring back a profile the other tab removed later", async () => {
  const t = await twoTabs();
  const A = await t.tab("ghostA"), B = await t.tab("ghostB");
  t.fail(true);
  assert.equal(t.pass(A, "b-t-gem", "Gem trophy"), true, "the pass still answers (the QR code shows)");
  assert.match(A.toasts.at(-1)[0], /^Could not save your Academy profile/);
  t.fail(false);
  assert.equal(B.core.removeProfile("apmaria1"), true);
  assert.ok(A.core.addProfile({ id: "ap9", first: "Lee", last: "Park", grade: 6 }), "A's next change saves");
  assert.deepEqual(t.stored().profiles.map((p) => p.id), ["ap2", "ap9"], "Maria stays removed");
  assert.equal(A.core.state().profiles.some((p) => p.id === "apmaria1"), false, "A shows what is stored");
});

test(`two tabs: an addition whose save failed is not written later past ${MAX_PROFILES} profiles`, async () => {
  const t = await twoTabs();
  const A = await t.tab("capA"), B = await t.tab("capB");
  for (let i = 2; i < MAX_PROFILES - 1; i++) assert.ok(B.core.addProfile({ id: "f" + i, first: "F" + i, last: "L" + i, grade: 6 })); // 199 stored
  assert.equal(t.stored().profiles.length, MAX_PROFILES - 1);
  t.fail(true);
  assert.equal(A.core.addProfile({ id: "fa", first: "Ann", last: "Add", grade: 6 }), null, "a failed save is not kept");
  assert.match(A.toasts.at(-1)[0], /^Could not save your Academy profile/);
  t.fail(false);
  assert.ok(B.core.addProfile({ id: "fb", first: "Bo", last: "Add", grade: 6 }), "B fills the last slot");
  A.core.setActive("ap2");
  assert.equal(t.stored().profiles.length, MAX_PROFILES, "never more than the cap");
  assert.equal(t.stored().profiles.some((p) => p.id === "fa"), false, "A's failed addition is gone");
  assert.equal(A.core.state().profiles.length, MAX_PROFILES);
});

test("full or unreadable storage: switching student still works in this tab; nothing half-saved; a lesson never brings a removed profile back", async () => {
  // storage full: picking a student is this tab's own choice, so it holds (with the toast); the stored choice is unchanged
  const s = withCore({ seed: { profiles: [maria(), { id: "ap2", first: "Sam", last: "Chen", grade: 7 }], active: "apmaria1" }, quota: 10 });
  const c = await s.core();
  c.setActive("ap2");
  assert.equal(s.academy.profile().id, "ap2");
  assert.equal(s.stored().active, "apmaria1");
  assert.match(s.toasts.at(-1)[0], /^Could not save your Academy profile/);
  c.setActive("nobody");
  assert.equal(s.academy.profile(), null, "only a stored profile can be picked");
  // storage that cannot be read at all: every change says so and writes nothing; a pass still answers with its QR code
  const u = withCore({ seed: { profiles: [maria()], active: "apmaria1" } });
  const uc = await u.core();
  const shown = [];
  const academy = initAcademy(u.app, { docName: () => "Lopez, Maria, Gem", loadUI: async () => ({ initAcademyUI: () => ({ showQR: (p, id) => shown.push([p, id]) }) }) });
  u.ls.getItem = () => { throw new Error("SecurityError"); };
  let wrote = 0; u.ls.setItem = () => { wrote++; };
  assert.equal(uc.removeProfile("apmaria1"), false);
  assert.equal(uc.addProfile({ id: "n1", first: "New", last: "Kid", grade: 5 }), null);
  assert.equal(academy.report({ tut: { id: "b-t-gem", title: "Gem trophy", item: "Gem", mode: "beginner" }, steps: [], ok: true }), true);
  await tick(); await tick();
  assert.equal(shown[0][0].mastered["b-t-gem"].lesson, 1, "the QR code comes from this tab's copy, with the lesson");
  assert.deepEqual(Object.keys(academy.profile().mastered), [], "not shown as mastered: it was not saved");
  assert.equal(wrote, 0, "never writes what it could not read first");
  assert.ok(u.toasts.filter(([m]) => /^Could not save/.test(m)).length >= 2);
  // two tabs: B removed Maria and then filled the last slot; A's pass never brings her back (fourth review: not even within the cap)
  const t = await twoTabs();
  const A = await t.tab("capbackA"), B = await t.tab("capbackB");
  assert.equal(B.core.removeProfile("apmaria1"), true);
  for (let i = 1; i < MAX_PROFILES; i++) assert.ok(B.core.addProfile({ id: "g" + i, first: "G" + i, last: "L" + i, grade: 6 }));
  assert.equal(t.stored().profiles.length, MAX_PROFILES);
  assert.equal(t.pass(A, "b-t-gem", "Gem trophy"), true, "the pass still answers");
  assert.equal(t.stored().profiles.length, MAX_PROFILES);
  assert.equal(t.stored().profiles.some((p) => p.id === "apmaria1"), false);
  assert.match(A.toasts.at(-1)[0], /^This student was removed on this computer/); // jumpstart-3d: fourth review
});

// jumpstart-3d: fourth review of the 3.0.8.62 port (rf4-academy)
test("two tabs: a lesson passed for a student the other tab removed is dropped and never re-added, even within the caps", async () => {
  const t = await twoTabs();
  const A = await t.tab("goneA"), B = await t.tab("goneB");
  assert.equal(B.core.removeProfile("apmaria1"), true); // A has not heard of it (no storage event delivered)
  assert.equal(A.academy.profile().id, "apmaria1", "A still works as Maria");
  assert.equal(t.pass(A, "b-t-gem", "Gem trophy"), true, "the pass still answers (the tutorial closes)");
  assert.deepEqual(t.stored().profiles.map((p) => p.id), ["ap2"], "Maria is not re-added");
  assert.deepEqual(A.toasts.at(-1), ["This student was removed on this computer (in another window), so this lesson was not saved.", "err"]);
  assert.equal(A.academy.profile(), null, "A refreshed: it shows what is stored");
  assert.equal(A.core.state().profiles.some((p) => p.id === "apmaria1"), false);
});

test("a lesson that was not saved (failed write, unreadable storage) is not reported as freshly mastered", async () => {
  const tut = { id: "b-t-gem", title: "Gem trophy", item: "Gem trophy", mode: "beginner" };
  const run = async (quota, breakRead) => {
    const s = setup({ seed: { profiles: [maria()], active: "apmaria1" }, quota, name: "Lopez, Maria, Gem trophy" });
    if (breakRead) s.ls.getItem = () => { throw new Error("SecurityError"); };
    assert.equal(s.academy.report({ tut, steps: [], ok: true }), true, "the pass still answers (the QR code shows)");
    await tick(); await tick();
    return s.calls.find((c) => c[0] === "qr")[2];
  };
  assert.deepEqual(await run(10), { fresh: false, levelUp: null, newBadge: false }, "a failed save: no Mastered! banner, XP or badge");
  assert.deepEqual(await run(Infinity, true), { fresh: false, levelUp: null, newBadge: false }, "unreadable storage: the same");
  assert.equal((await run()).fresh, true, "a saved lesson is still fresh");
});

test("a storage event never rolls this tab back past its own newer write: the tab re-reads the store", async () => {
  const ls = fakeStorage({ [KEY]: JSON.stringify({ profiles: [maria()], active: "apmaria1" }) });
  Object.defineProperty(globalThis, "localStorage", { value: ls, configurable: true, writable: true });
  const listeners = [];
  const saved = Object.getOwnPropertyDescriptor(globalThis, "addEventListener");
  Object.defineProperty(globalThis, "addEventListener", { value: (type, fn) => listeners.push([type, fn]), configurable: true, writable: true });
  try {
    const mod = await import("../src/academyprofile.js?rollback");
    const app = { toast() {}, tutorials: { list: [] } };
    const academy = mod.initAcademy(app, { docName: () => "Lopez, Maria, Gem", loadUI: async () => ({ initAcademyUI: () => ({ showQR() {} }) }) });
    const older = ls.getItem(KEY); // what another tab wrote; its event arrives late, after this tab's own newer write
    assert.equal(academy.report({ tut: { id: "b-t-gem", title: "Gem trophy", item: "Gem", mode: "beginner" }, steps: [], ok: true }), true);
    for (const [type, fn] of listeners.filter(([ty]) => ty === "storage")) fn({ key: KEY, newValue: older });
    assert.deepEqual(Object.keys(academy.profile().mastered), ["b-t-gem"], "this tab's own newer lesson is still shown");
  } finally {
    if (saved) Object.defineProperty(globalThis, "addEventListener", saved); else delete globalThis.addEventListener;
  }
});

// a store exactly `gap` characters under the 512 KB cap: Maria (small) plus big profiles, the last ones' titles trimmed to land on it
function nearCap(gap) {
  const big = (i, n = 500) => { const m = {}; for (let k = 0; k < n; k++) m[("tutorial-" + k).padEnd(60, "x")] = { date: "2026-11-01", xp: 15, lesson: 0, title: "T".repeat(80) }; return { id: "b" + i, first: "Big" + i, last: "Profile", grade: 8, mastered: m, created: 1 }; };
  const seed = { profiles: [maria(), ...[0, 1, 2, 3, 4].map((i) => big(i)), big(5, 300)], active: "apmaria1" };
  let over = JSON.stringify(cleanState(seed)).length - (MAX_BYTES - gap);
  assert.ok(over >= 0, "the seed starts at or over the target");
  for (const m of Object.values(seed.profiles.at(-1).mastered)) { if (over <= 0) break; const cut = Math.min(over, m.title.length); m.title = m.title.slice(cut); over -= cut; }
  assert.equal(JSON.stringify(cleanState(seed)).length, MAX_BYTES - gap);
  return seed;
}

test(`mastering a lesson or editing a profile also stays within ${MAX_BYTES / 1024} KB`, async () => {
  const s = withCore({ seed: nearCap(10), name: "Lopez, Maria, Gem trophy" });
  const c = await s.core(), before = s.ls.getItem(KEY);
  assert.equal(c.updateProfile(c.profile(), { first: "Mariaaaaaaaaaaaaaaaaaaaaaaaaaa" }), null, "a longer name would pass the cap");
  assert.match(s.toasts.at(-1)[0], /as many Academy profiles as it can/);
  assert.equal(s.ls.getItem(KEY), before, "nothing written");
  const shown = [];
  const academy = initAcademy(s.app, { docName: () => "Lopez, Maria, Gem trophy", loadUI: async () => ({ initAcademyUI: () => ({ showQR: (p, id, o) => shown.push([p, id, o]) }) }) });
  assert.equal(academy.report({ tut: { id: "b-t-gem", title: "Gem trophy", item: "Gem", mode: "beginner" }, steps: [], ok: true }), true, "the pass still answers");
  await tick(); await tick();
  assert.equal(s.ls.getItem(KEY), before, "the lesson would pass the cap: nothing written");
  assert.match(s.toasts.at(-1)[0], /as many Academy profiles as it can/);
  assert.equal(shown[0][2].fresh, false, "not shown as freshly mastered");
  assert.deepEqual(Object.keys(academy.profile().mastered), []);
  assert.ok(c.updateProfile(c.profile(), { avatar: "🐼" }), "a small edit that fits is still saved");
});

// jumpstart-3d: fifth review: the write path keeps the read path's cap on one student's mastered tutorials, so a lesson that
// says "saved" is still there when the Academy is reopened
test(`a student with ${MAX_MASTERED} mastered tutorials: a new lesson is refused with a toast, never saved and then dropped on read`, async () => {
  const full500 = {};
  for (let i = 0; i < MAX_MASTERED; i++) full500["t" + i] = rec("2026-01-01", 0, "T" + i);
  const s = setup({ name: "Lopez, Maria, Gem trophy" });
  const c = await (async () => { let core; const a = initAcademy(s.app, { docName: () => "", loadUI: async () => ({ initAcademyUI: (app, k) => { core = k; return {}; } }) }); await a.load(); return core; })();
  assert.ok(c.importProfile(file(maria(full500))), `a profile file with ${MAX_MASTERED} mastered tutorials opens`);
  assert.equal(Object.keys(s.stored().profiles[0].mastered).length, MAX_MASTERED);
  const before = s.ls.getItem(KEY), toasts = s.toasts.length;
  const tut = { id: "b-t-gem", title: "Gem trophy", item: "Gem trophy", mode: "beginner" };
  const shown = [];
  const academy = initAcademy(s.app, { docName: () => "Lopez, Maria, Gem trophy", loadUI: async () => ({ initAcademyUI: () => ({ showQR: (p, id, o) => shown.push([p, id, o]) }) }) });
  assert.equal(academy.report({ tut, steps: [], ok: true }), true, "the pass still answers (the QR code shows)");
  await tick(); await tick();
  assert.equal(shown.length, 1, "the QR code still shows");
  assert.equal(shown[0][2].fresh, false, "not shown as freshly mastered (nothing was saved)");
  assert.equal(s.ls.getItem(KEY), before, "nothing written");
  assert.equal(s.toasts.length, toasts + 1);
  assert.match(s.toasts.at(-1)[0], new RegExp(`${MAX_MASTERED} tutorials`));
  assert.equal(s.toasts.at(-1)[1], "err");
  // whatever was written reads back whole: the stored state is exactly what cleanState keeps
  assert.equal(JSON.stringify(cleanState(s.stored())), s.ls.getItem(KEY), "the read path keeps everything the write path stored");
  // a lesson already among the 500 is not a new record: no toast, still fine
  const again = setup({ seed: s.stored(), name: "Lopez, Maria, T0" });
  again.academy.report({ tut: { id: "t0", title: "T0", item: "T0", mode: "beginner" }, steps: [], ok: true });
  assert.equal(again.toasts.length, 0, "a lesson already recorded needs no room");
  // one under the cap: the 500th is saved and reads back
  const room = { ...full500 }; delete room.t499;
  const one = setup({ seed: { profiles: [maria(room)], active: "apmaria1" }, name: "Lopez, Maria, Gem trophy" });
  one.academy.report({ tut, steps: [], ok: true });
  assert.equal(Object.keys(one.stored().profiles[0].mastered).length, MAX_MASTERED);
  assert.ok(cleanState(one.stored()).profiles[0].mastered["b-t-gem"], "the 500th lesson survives the read");
});
