// Opens or updates the one GitHub issue "Nightly failures" after a nightly run (.github/workflows/nightly.yml).
// It never closes anything. Needs: NEEDS (the workflow's `needs` as JSON), RUN_URL, REF, GH_TOKEN, GITHUB_REPOSITORY, and the
// Playwright JSON reports downloaded to REPORT_DIR (default "reports"), one folder per job named results-<job id>-<part>.
// Gate jobs (the Chromium shards and golden exports) decide the run's colour. Advisory jobs (export judge, chat judge, fuzz; 2026-12-05) run with
// continue-on-error, which makes needs.<job>.result "success" even when they fail, so their real conclusion is read from the run's job list (RUN_ID,
// gh run view); they are listed in a section of their own and open the issue too. Lighthouse only reports. Firefox and WebKit moved to
// cross-browser.yml, whose summary job runs this file with --cross-summary <dir> <ledger.json>.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { classify, reportTests, validate } from "./known-failures.mjs";

export const TITLE = "Nightly failures";
const MAX_SPECS = 40;

// Failing specs in a Playwright JSON report, as "file › title [project]".
export function failingSpecs(report) {
  const out = [];
  const walk = (suite) => {
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        if (t.status === "unexpected") out.push(`${spec.file} › ${spec.title} [${t.projectName}]`);
      }
    }
    for (const s of suite.suites ?? []) walk(s);
  };
  for (const s of report.suites ?? []) walk(s);
  return out;
}

// A list of specs, at most MAX_SPECS, then how many more.
const list = (specs) => {
  const shown = specs.slice(0, MAX_SPECS).map((s) => `- ${s}`);
  if (specs.length > MAX_SPECS) shown.push(`- ... and ${specs.length - MAX_SPECS} more (see the run)`);
  return shown;
};

// Advisory job ids and the job names they show in the run (continue-on-error in nightly.yml)
export const ADVISORY = { judge: "export judge", "chat-judge": "chat judge", fuzz: "fuzz" };
// jumpstart-3d: the Lighthouse loading check only reports until a CI baseline is committed (test/README.md)
const REPORT_ONLY = new Set(["lighthouse"]);

// reports: { "<job id>": [spec strings] }; needs: the `needs` object (job id -> { result }); jobs: the run's jobs ({ name, conclusion }) from the API,
// or null when they could not be read (then the advisory jobs' status is unknown: said in the body, and `unknown` makes the report job fail visibly).
export function buildReport({ needs, reports, quarantined = [], runUrl, ref, jobs = [] }) {
  const unknown = jobs === null && Object.keys(needs).some((id) => ADVISORY[id]);
  jobs = jobs ?? [];
  const bad = (r) => r && r !== "success" && r !== "skipped";
  // an advisory job's own conclusion wins over needs (continue-on-error reports success there)
  const resultOf = (id) => (ADVISORY[id] && jobs.some((j) => j.name === ADVISORY[id]) ? jobs.find((j) => j.name === ADVISORY[id]).conclusion : needs[id].result);
  const failedJobs = Object.keys(needs).filter((id) => bad(resultOf(id)));
  const blockingJobs = failedJobs.filter((id) => !ADVISORY[id] && !REPORT_ONLY.has(id));
  const advisoryJobs = failedJobs.filter((id) => ADVISORY[id]);
  const lines = [`Latest failing run: ${runUrl} (branch \`${ref}\`).`, ""];
  if (blockingJobs.length) {
    lines.push("## Failing");
    for (const id of blockingJobs) {
      lines.push(`**${id}**: ${resultOf(id)}`);
      lines.push(...list(reports[id] ?? []), "");
    }
  }
  if (advisoryJobs.length) {
    lines.push("## Advisory (not blocking)");
    for (const id of advisoryJobs) lines.push(`**${id}**: ${resultOf(id)}`, ...list(reports[id] ?? []), "");
  }
  if (unknown) lines.push("## Advisory status unknown", "The run's job list could not be read, so the export judge, chat judge and fuzz results are unknown (continue-on-error reports them as success to the workflow). Look at the run.", "");
  if (quarantined.length) {
    lines.push("## Quarantined tests (skipped until fixed)", ...quarantined.map((q) => `- ${q}`), "");
  }
  return { open: blockingJobs.length + advisoryJobs.length > 0, unknown, body: lines.join("\n").slice(0, 60000) };
}

// The issue body names its run (".../actions/runs/<id>"); run ids grow with time, so an older run that finishes later never overwrites a newer report.
export function shouldReplace(existingBody, runId) {
  const m = /\/actions\/runs\/(\d+)/.exec(existingBody || "");
  return !m || Number(runId) >= Number(m[1]);
}

export function quarantinedTests(testDir = "test") {
  const out = [];
  for (const f of readdirSync(testDir).filter((n) => /\.spec\.mjs$/.test(n))) {
    readFileSync(join(testDir, f), "utf8").split("\n").forEach((line, i) => {
      if (/\/\/\s*quarantined:/.test(line)) out.push(`${f}:${i + 1} ${line.trim()}`);
    });
  }
  return out;
}

function collectReports(dir, ids) {
  const reports = {};
  if (!existsSync(dir)) return reports;
  for (const name of readdirSync(dir)) {
    const id = ids.filter((i) => name.startsWith(`results-${i}-`)).sort((a, b) => b.length - a.length)[0];
    if (!id) continue;
    const file = join(dir, name, "pw-report.json");
    if (!existsSync(file)) continue;
    (reports[id] ??= []).push(...failingSpecs(JSON.parse(readFileSync(file, "utf8"))));
  }
  return reports;
}

// The 24 Firefox/WebKit shard artifacts cross-browser.yml uploads (browser x build x 6 parts).
export const CROSS_SHARDS = ["firefox", "webkit"].flatMap((b) => ["site", "single"].flatMap((build) => [1, 2, 3, 4, 5, 6].map((i) => `results-cross-${b}-${build}-${i}`)));

// The named shards determine coverage. A loose report can still show failures if download-artifact flattened it.
export function crossSummary(dir, ledger = [], today = new Date().toISOString().slice(0, 10), expected = CROSS_SHARDS) {
  const names = existsSync(dir) ? readdirSync(dir).filter((n) => n.startsWith("results-cross-")).sort() : [];
  const problems = [], reports = [];
  let covered = 0;
  for (const name of expected) {
    if (!names.includes(name)) { problems.push(`${name}: missing`); continue; }
    let report;
    try { report = JSON.parse(readFileSync(join(dir, name, "pw-report.json"), "utf8")); }
    catch { problems.push(`${name}: unreadable`); continue; }
    let tests;
    try { tests = reportTests(report); }
    catch (error) { problems.push(`${name}: invalid report (${error.message})`); continue; }
    reports.push(report);
    if (report.errors?.length) {
      const message = String(report.errors[0]?.message ?? report.errors[0]).split("\n")[0].slice(0, 200);
      problems.push(`${name}: setup error: ${message}`);
      continue;
    }
    if (tests.some((t) => t.results.some((r) => r.status === "interrupted"))) {
      problems.push(`${name}: interrupted (not every test ran)`);
      continue;
    }
    if (!tests.some((t) => t.results.some((r) => r.status !== "skipped"))) { problems.push(`${name}: no test ran`); continue; }
    // the report must be this shard's: its config says the shard, and every test is in this browser and build (an artifact can be misnamed)
    const slot = /^results-cross-(firefox|webkit)-(site|single)-(\d+)(?:-a\d+)?$/.exec(name);
    if (slot) {
      const sh = report.config?.shard, project = `${slot[2]}-${slot[1]}`;
      if (!sh || sh.current !== Number(slot[3]) || sh.total !== 6) { problems.push(`${name}: not shard ${slot[3]}/6 (the report says ${sh ? `${sh.current}/${sh.total}` : "no shard"})`); continue; }
      const other = tests.find((t) => t.project !== project);
      if (other) { problems.push(`${name}: holds ${other.project} results, not ${project}`); continue; }
    }
    if (tests.some((t) => (!t.results.length && t.status !== "skipped") ||
        (t.status === "skipped" && t.expectedStatus && t.expectedStatus !== "skipped"))) {
      problems.push(`${name}: incomplete (not every scheduled test ran)`);
      continue;
    }
    covered++;
  }
  const extra = names.filter((n) => !expected.includes(n));
  if (existsSync(join(dir, "pw-report.json"))) {
    try {
      const report = JSON.parse(readFileSync(join(dir, "pw-report.json"), "utf8"));
      reportTests(report);
      reports.push(report);
    } catch {}
    extra.push("(one report with no shard name)");
  }
  const { errors, warnings } = validate(ledger, today);
  const classified = classify(reports, errors.length ? [] : ledger, today);
  const changed = classified.changed.filter((entry) => entry.reason !== "not-run");
  const notRun = classified.changed.filter((entry) => entry.reason === "not-run");
  const lines = ["## Firefox and WebKit", ""];
  if (problems.length) {
    lines.push(`MISSING: ${expected.length - covered} of ${expected.length} shard reports are not usable, so their tests are not covered. Rerun the whole workflow, not single shards (reports expire after 3 days, and a rerun shard that fails before uploading leaves the old report):`, ...list(problems), "");
  } else {
    lines.push(`${covered} of ${expected.length} shard reports read.`, "");
  }
  if (extra.length) lines.push(`Reports that are not one of the ${expected.length}: ${extra.join(", ")}`, "");
  if (errors.length) lines.push("### Invalid known-failures ledger", ...list(errors), "");
  if (warnings.length) lines.push("### Known-failures ledger review", ...list(warnings), "");
  lines.push(`**${classified.new.length} NEW / ${changed.length} CHANGED / ${classified.fixed.length} FIXED / ${classified.known.length} KNOWN**`, "");
  const label = ({ file, title, project }) => `${file} › ${title.join(" › ")} [${project}]`;
  const issue = (reason, signature) => signature ? `${reason}: ${signature}` : reason;
  if (classified.new.length) lines.push("### NEW", ...list(classified.new.map((entry) => `${label(entry)} — ${issue(entry.reason, entry.signature)}`)), "");
  if (changed.length) lines.push("### CHANGED", ...list(changed.map((entry) => `${label(entry)} — ${issue(entry.reason, entry.observedSignature)} (ledger: ${entry.signature})`)), "");
  if (classified.fixed.length) lines.push("### FIXED: passed this time (many Firefox/WebKit failures are flaky; remove an entry after a few clean runs)", ...list(classified.fixed.map(label)), "");
  if (notRun.length) lines.push("### Ledger tests that DID NOT RUN", ...list(notRun.map(label)), "");
  // a known failure that no longer runs (renamed, removed, newly skipped) is red until its entry is taken out; a skip entry is expected not to run
  const ok = !problems.length && !errors.length && !classified.new.length && !changed.length && !notRun.some((e) => e.mode !== "skip");
  return { ok, text: lines.join("\n") };
}

function main() {
  if (process.argv[2] === "--cross-summary") {
    const [, , , dir = "reports", ledgerFile = "test/known-failures.json", attempt] = process.argv;
    let ledger;
    try { ledger = JSON.parse(readFileSync(ledgerFile, "utf8")); }
    catch (error) {
      console.log(`Could not read the known-failures ledger at ${ledgerFile}: ${error.message}`);
      process.exitCode = 1;
      return;
    }
    // with the run attempt, only this attempt's reports count (a partial rerun cannot reuse an older attempt's report: rerun the whole workflow)
    const expected = /^\d+$/.test(attempt ?? "") ? CROSS_SHARDS.map((n) => `${n}-a${attempt}`) : CROSS_SHARDS;
    const { ok, text } = crossSummary(dir, ledger, undefined, expected);
    console.log(text);
    if (!ok) process.exitCode = 1;
    return;
  }
  const needs = JSON.parse(process.env.NEEDS);
  const reports = collectReports(process.env.REPORT_DIR || "reports", Object.keys(needs));
  const gh = (...args) => execFileSync("gh", [...args, "--repo", process.env.GITHUB_REPOSITORY], { encoding: "utf8" });
  // the advisory jobs' real conclusions (continue-on-error hides them from needs): three tries, then "unknown" (null), never a silent "success"
  let jobs = [];
  if (process.env.RUN_ID) {
    jobs = null;
    for (let i = 0; i < 3 && jobs === null; i++) {
      try { const j = JSON.parse(gh("run", "view", process.env.RUN_ID, "--json", "jobs")).jobs; if (Array.isArray(j) && Object.values(ADVISORY).every((n) => j.some((x) => x.name === n))) jobs = j; }
      catch (e) { console.log("could not read the run's jobs: " + e.message); }
      if (jobs === null && i < 2) execFileSync("sleep", ["10"]);
    }
  }
  const { open, unknown, body } = buildReport({ needs, reports, quarantined: quarantinedTests(), runUrl: process.env.RUN_URL, ref: process.env.REF, jobs });
  console.log(body);
  if (unknown) process.exitCode = 1; // the report job runs with continue-on-error: a red mark on it, never a red nightly
  if (!open) { console.log("Nothing failed: no issue opened or changed."); return; }
  const existing = JSON.parse(gh("issue", "list", "--state", "open", "--search", `"${TITLE}" in:title`, "--json", "number,title,body")).find((i) => i.title === TITLE);
  writeFileSync("nightly-issue.md", body);
  if (existing && !shouldReplace(existing.body, process.env.RUN_ID)) { console.log(`Issue #${existing.number} already reports a newer run: left as it is.`); return; }
  if (existing) console.log(gh("issue", "edit", String(existing.number), "--body-file", "nightly-issue.md"));
  else console.log(gh("issue", "create", "--title", TITLE, "--body-file", "nightly-issue.md"));
}

if (import.meta.url === `file://${process.argv[1]}`) main();
