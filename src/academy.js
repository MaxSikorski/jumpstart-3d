// JumpStart 3D Academy (v3.0.8.3): a student profile (name, grade, avatar) that follows the
// JumpStart curriculum for grades 4–5, 6–8 or 9–10. Each lesson is a tutorial; when a student
// finishes one, "Check my work" checks the design against every step of the tutorial, explains
// anything that isn't right and lets them go back and fix it. A tutorial that passes is mastered:
// the student earns XP (levels and badges like Class Quest's) and gets a QR code with their
// name, grade and the tutorial, which their teacher scans into Class Quest. Profiles are kept in
// this browser, and can be downloaded and opened again (or on another computer). Nothing is
// sent anywhere.
// jumpstart-3d: this is the Academy's window (profiles, lessons, leaderboard, QR codes); it loads the first time it is shown.
// The profiles, XP and the checking live in academyprofile.js, which loads at startup and hands this module `core`.
import { el } from "./util.js";
import { ICON } from "./icons.js";
import { qrEncode, qrCanvas } from "./qr.js";
import { BANDS, XP_EXTRA, bandOf, qrText, newProfileId } from "./academyprofile.js"; // jumpstart-3d: the data half
export { BANDS, LEVEL_XP, XP_LESSON, XP_EXTRA, bandOf, qrText, checksum, cleanProfile } from "./academyprofile.js"; // jumpstart-3d: the original's exports, still here
const AVATARS = ["🦊", "🐼", "🐯", "🐸", "🐙", "🦉", "🐢", "🦄", "🐝", "🦖", "🐬", "🦁", "🐧", "🐨", "🦋", "🐳", "🦜", "🐲", "🦔", "🐻", "🐰", "🐮", "🐵", "🦩", "🤖", "👾", "🚀", "🛸", "⚡", "🔥", "🌟", "🌈", "🎨", "🎸", "⚽", "🏀", "🎮", "🧩", "💎", "🍕"];
const AV_COLORS = ["#fde68a", "#bbf7d0", "#bfdbfe", "#fecaca", "#ddd6fe", "#fbcfe8", "#a5f3fc", "#fed7aa", "#e9d5ff", "#d9f99d"];

export function initAcademyUI(app, core) { // jumpstart-3d: was initAcademy; the data comes from core (academyprofile.js)
  const { profile, xpOf, levelOf, badges, tutTitle } = core;
  const S = () => core.state(); // jumpstart-3d: core replaces its state object on a change, so read it each time
  const download = (name, blobOrUrl) => {
    const a = document.createElement("a"), own = typeof blobOrUrl !== "string"; a.href = own ? URL.createObjectURL(blobOrUrl) : blobOrUrl; a.download = name; document.body.append(a); a.click();
    setTimeout(() => { a.remove(); if (own) URL.revokeObjectURL(a.href); }, 1500); // jumpstart-3d: let the object URL go
  };

  // ------------------------------------------------------------------ the window
  let back = null;
  function shell(title, body) {
    closeWin();
    back = el("div", { class: "modal-back", id: "academy", onclick: (e) => { if (e.target === back) closeWin(); } });
    back.append(el("div", { class: "modal tut-modal ac-modal", role: "dialog", "aria-label": title },
      el("header", {}, el("h2", {}, "🎓 " + title), el("button", { class: "xbtn", "aria-label": "Close", html: ICON.close, onclick: () => closeWin() })),
      el("div", { class: "mbody" }, body)));
    back.addEventListener("keydown", (e) => { if (e.key === "Escape") closeWin(); });
    document.body.append(back);
  }
  function closeWin() { if (back) back.remove(); back = null; }
  function open() { const p = profile(); if (p) home(p); else welcome(); }

  function welcome() {
    const list = S().profiles; // jumpstart-3d
    shell("JumpStart Academy", el("div", { class: "ac-col" },
      el("p", { class: "tut-intro" }, "Make your Academy profile, pick an avatar, and work through your grade's course one tutorial at a time. When you finish a tutorial, JumpStart checks your work. Get it right and you master it: you earn XP and a QR code your teacher scans to put you on the class leaderboard."),
      list.length ? el("div", {}, el("small", { class: "bk-ph" }, "Profiles on this computer"), el("div", { class: "ac-plist" }, ...list.map((p) => el("button", { class: "ac-pick", onclick: () => { core.setActive(p.id); home(p); } }, avatar(p), el("b", {}, `${p.first} ${p.last}`), el("span", {}, `Grade ${p.grade}`))))) : "", // jumpstart-3d: core.setActive
      el("div", { class: "ac-row" },
        el("button", { class: "btn primary", id: "ac-new", onclick: () => editProfile(null) }, "➕ New profile"),
        el("label", { class: "btn", id: "ac-openfile" }, "📂 Open a profile file", el("input", { type: "file", accept: ".json,application/json", style: { display: "none" }, onchange: (e) => openFile(e.target.files[0]) }))),
      el("p", { class: "hint" }, "Your profile stays on this computer (nothing is sent anywhere). Download it to keep it safe or to use it on another computer.")));
  }
  const avatar = (p, big) => el("span", { class: "ac-av" + (big ? " big" : ""), style: { background: p.color || "#eee" } }, p.avatar || "🙂");

  function editProfile(p) {
    const isNew = !p;
    const d = p ? { ...p } : { id: newProfileId(), first: "", last: "", grade: 5, avatar: AVATARS[Math.floor(Math.random() * AVATARS.length)], color: AV_COLORS[Math.floor(Math.random() * AV_COLORS.length)], mastered: {}, created: Date.now() };
    const first = el("input", { type: "text", id: "ac-first", value: d.first, placeholder: "First name", maxlength: 30 });
    const last = el("input", { type: "text", id: "ac-last", value: d.last, placeholder: "Last name", maxlength: 30 });
    const grade = el("select", { id: "ac-grade" }, ...[4, 5, 6, 7, 8, 9, 10].map((g) => el("option", { value: g, selected: d.grade === g }, `Grade ${g}`)));
    const prev = el("div", { class: "ac-prev" });
    const drawPrev = () => { prev.innerHTML = ""; prev.append(avatar(d, true), el("div", {}, el("b", {}, `${first.value || "First"} ${last.value || "Last"}`), el("div", { class: "hint" }, BANDS[bandOf(+grade.value)].name + " · " + BANDS[bandOf(+grade.value)].course))); };
    const avs = el("div", { class: "ac-avs" }, ...AVATARS.map((a) => el("button", { class: "ac-avb" + (a === d.avatar ? " on" : ""), "aria-label": "Avatar " + a, onclick: (e) => { d.avatar = a; avs.querySelectorAll(".ac-avb").forEach((b) => b.classList.remove("on")); e.currentTarget.classList.add("on"); drawPrev(); } }, a)));
    const cols = el("div", { class: "ac-avs" }, ...AV_COLORS.map((c) => el("button", { class: "ac-col-b" + (c === d.color ? " on" : ""), style: { background: c }, "aria-label": "Colour", onclick: (e) => { d.color = c; cols.querySelectorAll(".ac-col-b").forEach((b) => b.classList.remove("on")); e.currentTarget.classList.add("on"); drawPrev(); } })));
    [first, last, grade].forEach((i) => i.addEventListener("input", drawPrev));
    drawPrev();
    shell(isNew ? "New Academy profile" : "Edit your profile", el("div", { class: "ac-col" }, prev,
      el("div", { class: "ac-row" }, first, last, grade),
      el("small", { class: "bk-ph" }, "Pick your avatar"), avs, el("small", { class: "bk-ph" }, "And its colour"), cols,
      el("p", { class: "hint" }, "Use your real first and last name: they go on your QR codes so your teacher knows they're yours."),
      el("div", { class: "ac-row" },
        el("button", { class: "btn", onclick: () => (isNew ? (S().profiles.length ? welcome() : closeWin()) : home(p)) }, "Cancel"),
        el("button", { class: "btn primary", id: "ac-save", onclick: () => {
          const f = first.value.trim(), l = last.value.trim();
          if (!f || !l) { app.toast("Type your first and last name.", "err"); return; }
          d.first = f; d.last = l; d.grade = +grade.value;
          // jumpstart-3d: core checks the profile and the storage caps; a refused new profile keeps this window open
          const kept = isNew ? core.addProfile(d) : core.updateProfile(p, d);
          if (!kept) return;
          home(kept);
          if (isNew) app.toast(`Welcome to the Academy, ${kept.first}!`);
        } }, isNew ? "Make my profile" : "Save"))));
    // jumpstart-3d: only when nothing else has focus yet: on a slow machine the late focus pulled typing out of Last name into First name
    setTimeout(() => { const f = document.activeElement; if (!f || f === document.body || !f.closest || !f.closest("input, select, textarea, button")) first.focus(); }, 50);
  }

  function home(p) {
    const b = bandOf(p.grade), B = BANDS[b], lv = levelOf(p), m = p.mastered || {};
    const lessons = el("div", { class: "ac-units" });
    B.units.forEach((u, i) => {
      const box = el("div", { class: "ac-unit" }, el("div", { class: "ac-unit-h" }, el("span", {}, u[1]), el("b", {}, `Unit ${i + 1}: ${u[0]}`)));
      B.lessons.slice(i * 3, i * 3 + 3).forEach(([title, tid], j) => {
        const n = i * 3 + j + 1, done = tid && m[tid];
        box.append(el("div", { class: "ac-lesson" + (done ? " done" : ""), id: "ac-l" + n },
          el("span", { class: "ac-ln" }, done ? "✓" : n),
          el("div", { class: "ac-lt" }, el("b", {}, title), el("span", { class: "hint" }, tid ? (done ? `Mastered ${done.date} · +${done.xp} XP` : tutTitle(tid) !== title ? "Tutorial: " + tutTitle(tid) : "Tutorial") : "Your teacher checks this one")),
          tid ? el("div", { class: "ac-lb" },
            done ? el("button", { class: "btn", title: "Show the QR code again", onclick: () => showQR(p, tid) }, "QR") : "",
            el("button", { class: "btn" + (done ? "" : " primary"), onclick: () => { closeWin(); app.tutorials.start(tid); } }, done ? "Again" : "Start")) : ""));
      });
      lessons.append(box);
    });
    const extras = Object.entries(m).filter(([, x]) => !x.lesson);
    const board = S().profiles.map((q) => ({ q, xp: xpOf(q) })).sort((a, z) => z.xp - a.xp);
    shell("JumpStart Academy", el("div", { class: "ac-col" },
      el("div", { class: "ac-me" }, avatar(p, true),
        el("div", { class: "ac-me-t" }, el("b", { class: "ac-name" }, `${p.first} ${p.last}`), el("span", {}, `Grade ${p.grade} · ${B.name}: ${B.course}`),
          el("span", { class: "ac-lvl" }, `Level ${lv.n} · ${lv.title} · ${lv.xp} XP`), el("div", { class: "ac-bar" }, el("i", { style: { width: Math.min(100, lv.pct * 100) + "%" } })),
          el("span", { class: "hint" }, lv.next ? `${lv.next - lv.xp} XP to Level ${lv.n + 1}` : "Top level!")),
        el("div", { class: "ac-me-b" },
          el("button", { class: "btn", id: "ac-edit", onclick: () => editProfile(p) }, "✏️ Edit"),
          el("button", { class: "btn", id: "ac-download", title: "Save your profile as a file (keep it safe, or open it on another computer)", onclick: () => download(`JumpStart Academy - ${p.first} ${p.last}.json`, new Blob([JSON.stringify({ app: "jumpstart-academy", v: 1, profile: p }, null, 1)], { type: "application/json" })) }, "⬇️ Download"),
          el("button", { class: "btn", id: "ac-switch", onclick: () => { core.setActive(null); welcome(); } }, "Switch"), // jumpstart-3d: core.setActive
          // jumpstart-3d: a shared classroom computer can let a profile go (its downloaded file still opens it again)
          el("button", { class: "btn", id: "ac-remove", title: "Remove this profile from this computer", onclick: () => {
            if (!confirm(`Remove ${p.first} ${p.last}'s Academy profile from this computer?\n\nTheir mastered tutorials and QR codes go with it, unless the profile was downloaded as a file.`)) return;
            if (core.removeProfile(p.id)) app.toast(`Removed ${p.first}'s profile from this computer.`);
            welcome();
          } }, "🗑️ Remove from this computer"),
          el("button", { class: "btn primary", id: "ac-send", title: "Send your design (STL, 3MF or the project) to your teacher's Class Quest as codes on the screen", onclick: () => { closeWin(); app.beamSend && app.beamSend.open(); } }, "📡 Send design"))),
      el("div", { class: "ac-badges" }, ...badges(p).map(([ic, nm, how, got]) => el("span", { class: "ac-badge" + (got ? "" : " off"), title: `${nm}: ${how}` }, ic))),
      el("p", { class: "tut-intro" }, "Start a lesson's tutorial. When you're done, click 🎓 Check my work (or Finish). If anything isn't right, it tells you what to fix. Master it to earn XP and a QR code for your teacher."),
      lessons,
      extras.length ? el("div", {}, el("small", { class: "bk-ph" }, "Extra tutorials mastered (+" + XP_EXTRA + " XP each)"), el("div", { class: "ac-extra" }, ...extras.map(([id, x]) => el("button", { class: "btn", title: "Show its QR code", onclick: () => showQR(p, id) }, "✓ " + (x.title || tutTitle(id)))))) : el("p", { class: "hint" }, `Any other tutorial counts too: master it for ${XP_EXTRA} XP.`),
      board.length > 1 ? el("div", {}, el("small", { class: "bk-ph" }, "Leaderboard on this computer"), el("ol", { class: "ac-board" }, ...board.map(({ q, xp }) => el("li", { class: q === p ? "me" : "" }, avatar(q), el("b", {}, `${q.first} ${q.last[0] || ""}.`), el("span", {}, `${xp} XP`))))) : "",
      el("p", { class: "hint" }, "Your class leaderboard is in your teacher's Class Quest: they scan your QR codes to add your XP.")));
  }
  function openFile(f) {
    if (!f) return;
    if (f.size > 1e6) { app.toast("That isn't a JumpStart Academy profile file.", "err"); return; } // jumpstart-3d: a profile is a few KB
    f.text().then((t) => JSON.parse(t)).then(
      (d) => { const kept = core.importProfile(d); if (kept) home(kept); }, // jumpstart-3d: core checks, merges or adds it, within the caps
      () => app.toast("That isn't a JumpStart Academy profile file.", "err"));
  }

  // ------------------------------------------------------------------ the result of checking work (core.report decides)
  // jumpstart-3d: core.report works out what is wrong; this shows it. rep: { tut, steps: [{ k, title, status, how, when }], ok }
  function showCheck(rep, bad, extra, opts = {}) {
    const list = el("ol", { class: "ac-check" });
    for (const s of rep.steps) {
      const good = s.status === "ok" || s.status === "auto" || s.status === "manual";
      list.append(el("li", { class: good ? "good" : "bad" }, el("span", { class: "ac-tick" }, good ? "✓" : "✗"), el("div", {}, el("b", {}, `${s.k + 1}. ${s.title}`),
        !good ? el("div", { class: "ac-why" }, s.status === "changed" ? "This was done, but your design has changed since and it isn't right any more." : "This isn't done yet, or isn't quite right.") : "",
        !good && s.how ? el("div", { class: "ac-fix" }, el("b", {}, "How: "), s.how) : "",
        !good && s.when ? el("div", { class: "hint" }, s.when) : "",
        !good ? el("button", { class: "btn", onclick: () => { closeWin(); opts.fix && opts.fix(s.k); } }, "Go to this step") : "",
        good && s.status === "manual" ? el("div", { class: "hint" }, "Checked by you (the app can't check this one).") : "")));
    }
    for (const e of extra) list.append(el("li", { class: "bad" }, el("span", { class: "ac-tick" }, "✗"), el("div", {}, el("b", {}, e.title), el("div", { class: "ac-why" }, e.why), el("div", { class: "ac-fix" }, el("b", {}, "How: "), e.fix), el("button", { class: "btn", onclick: () => { closeWin(); opts.fix && opts.fix(e.k); } }, "Go to the naming step"))));
    const first = bad[0];
    shell("Check my work", el("div", { class: "ac-col" },
      el("div", { class: "ac-verdict bad" }, el("b", {}, `Almost! ${bad.length} thing${bad.length === 1 ? "" : "s"} to fix in "${rep.tut.title}"`), el("span", {}, "Fix them, then click 🎓 Check my work again.")),
      list,
      el("div", { class: "ac-row" }, el("button", { class: "btn primary", id: "ac-fixfirst", onclick: () => { closeWin(); opts.fix && opts.fix(first.k); } }, "Go fix it"))));
  }
  function showQR(p, tutId, o = {}) {
    const m = (p.mastered || {})[tutId]; if (!m) return;
    const title = m.title || tutTitle(tutId), text = qrText(p, tutId, title, m.lesson, m.date);
    const q = qrEncode(text), qc = qrCanvas(q, 7, 4);
    // a picture with the code and who / what it's for (for printing or saving)
    const W = Math.max(qc.width, 420), H = qc.height + 120, c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, W, H); x.drawImage(qc, (W - qc.width) / 2, 0);
    x.fillStyle = "#111"; x.textAlign = "center"; x.font = "700 22px system-ui, sans-serif"; x.fillText(`${p.first} ${p.last} · Grade ${p.grade}`, W / 2, qc.height + 30);
    x.font = "600 17px system-ui, sans-serif"; x.fillText((m.lesson ? `Lesson ${m.lesson}: ` : "Extra: ") + title, W / 2, qc.height + 60, W - 20);
    x.font = "15px system-ui, sans-serif"; x.fillStyle = "#555"; x.fillText(`Mastered ${m.date} · +${m.xp} XP · JumpStart 3D Academy`, W / 2, qc.height + 88, W - 20);
    const url = c.toDataURL("image/png");
    shell(o.fresh ? "Mastered! 🎉" : "Your QR code", el("div", { class: "ac-col ac-center" },
      o.fresh ? el("div", { class: "ac-verdict good" }, el("b", {}, `You mastered "${title}"!`), el("span", {}, `+${m.xp} XP${o.levelUp ? ` · Level up: ${o.levelUp.title}!` : ""}${o.newBadge ? " · New badge!" : ""}`)) : "",
      el("img", { src: url, alt: `QR code: ${p.first} ${p.last}, grade ${p.grade}, ${title}`, class: "ac-qr", id: "ac-qr" }),
      el("p", { class: "tut-intro" }, "Show this to your teacher to scan with Class Quest. It puts your XP on the class leaderboard."),
      el("details", { class: "ac-codebox" }, el("summary", {}, "No camera? The code to type or paste"), el("code", { id: "ac-code" }, text),
        el("button", { class: "btn", onclick: () => { (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(() => app.toast("Copied"), () => app.toast("Select the code and copy it")); } }, "Copy")),
      el("div", { class: "ac-row" },
        el("button", { class: "btn", id: "ac-qrdl", onclick: () => download(`${p.first} ${p.last} - ${title}.png`, url) }, "⬇️ Download QR"),
        el("button", { class: "btn primary", onclick: () => home(p) }, "Academy"))));
    back.querySelector(".ac-modal").dataset.qr = text;
  }
  return { open, home: open, showCheck, showQR, close: closeWin }; // jumpstart-3d: what academyprofile.js calls
}
