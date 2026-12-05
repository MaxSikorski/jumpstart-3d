// Opens or updates the one GitHub issue "Nightly failures" after a nightly run (.github/workflows/nightly.yml).
// It never closes anything. Needs: NEEDS (the workflow's `needs` as JSON), RUN_URL, REF, GH_TOKEN, GITHUB_REPOSITORY, and the
// Playwright JSON reports downloaded to REPORT_DIR (default "reports"), one folder per job named results-<job id>-<part>.
// Gate jobs (the Chromium shards and golden exports) decide the run's colour. Advisory jobs (export judge, chat judge, fuzz; 2026-12-05) run with
// continue-on-error, which makes needs.<job>.result "success" even when they fail, so their real conclusion is read from the run's job list (RUN_ID,
// gh run view); they are listed in a section of their own and open the issue too. Lighthouse only reports. Firefox and WebKit moved to
// cross-browser.yml, whose summary job runs this file with --cross-summary <dir> <expected reports>.
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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

// Advisory job ids and the job names they show in the run (continue-on-error in nightly.yml)
export const ADVISORY = { judge: "export judge", "chat-judge": "chat judge", fuzz: "fuzz" };
// jumpstart-3d: the Lighthouse loading check only reports until a CI baseline is committed (test/README.md)
const REPORT_ONLY = new Set(["lighthouse"]);

// reports: { "<job id>": [spec strings] }; needs: the `needs` object (job id -> { result }); jobs: the run's jobs ({ name, conclusion }) from the API.
export function buildReport({ needs, reports, quarantined = [], runUrl, ref, jobs = [] }) {
  const bad = (r) => r && r !== "success" && r !== "skipped";
  // an advisory job's own conclusion wins over needs (continue-on-error reports success there)
  const resultOf = (id) => (ADVISORY[id] && jobs.some((j) => j.name === ADVISORY[id]) ? jobs.find((j) => j.name === ADVISORY[id]).conclusion : needs[id].result);
  const failedJobs = Object.keys(needs).filter((id) => bad(resultOf(id)));
  const blockingJobs = failedJobs.filter((id) => !ADVISORY[id] && !REPORT_ONLY.has(id));
  const advisoryJobs = failedJobs.filter((id) => ADVISORY[id]);
  const lines = [`Latest failing run: ${runUrl} (branch \`${ref}\`).`, ""];
  const list = (specs) => {
    const shown = specs.slice(0, MAX_SPECS).map((s) => `- ${s}`);
    if (specs.length > MAX_SPECS) shown.push(`- ... and ${specs.length - MAX_SPECS} more (see the run)`);
    return shown;
  };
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
  if (quarantined.length) {
    lines.push("## Quarantined tests (skipped until fixed)", ...quarantined.map((q) => `- ${q}`), "");
  }
  return { open: blockingJobs.length + advisoryJobs.length > 0, body: lines.join("\n").slice(0, 60000) };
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

// cross-browser.yml's summary: failing specs per project from every results-cross-*/pw-report.json in dir. Fails closed: fewer readable reports
// than expected is not ok (a timed-out or cancelled shard uploads none, and "no failures" must never come from "no report").
export function crossSummary(dir, expected) {
  const found = existsSync(dir) ? readdirSync(dir).filter((n) => n.startsWith("results-cross-")).sort() : [];
  const unreadable = [], byProject = {};
  let read = 0;
  for (const name of found) {
    let rep;
    try { rep = JSON.parse(readFileSync(join(dir, name, "pw-report.json"), "utf8")); } catch { unreadable.push(name); continue; }
    read++;
    for (const spec of failingSpecs(rep)) { const p = /\[([^\]]+)\]$/.exec(spec)?.[1] ?? "?"; (byProject[p] ??= []).push(spec.replace(/ \[[^\]]+\]$/, "")); }
  }
  const ok = read >= expected && unreadable.length === 0;
  const lines = ["## Firefox and WebKit", ""];
  lines.push(ok ? `${read} of ${expected} shard reports read.` : `MISSING: ${expected - read} of ${expected} shard reports${unreadable.length ? ` (unreadable: ${unreadable.join(", ")})` : ""}: a shard that timed out, was cancelled or failed to set up uploads none, so its tests are not covered.`, "");
  const projects = Object.keys(byProject).sort();
  if (!projects.length) lines.push("No failing specs in the reports that were read.");
  for (const p of projects) lines.push(`### ${p} (${byProject[p].length})`, ...byProject[p].slice(0, MAX_SPECS).map((x) => `- ${x}`), "");
  return { ok, text: lines.join("\n") };
}

function main() {
  if (process.argv[2] === "--cross-summary") {
    const { ok, text } = crossSummary(process.argv[3] || "reports", Number(process.argv[4] || 24));
    console.log(text);
    if (!ok) process.exitCode = 1;
    return;
  }
  const needs = JSON.parse(process.env.NEEDS);
  const reports = collectReports(process.env.REPORT_DIR || "reports", Object.keys(needs));
  const gh = (...args) => execFileSync("gh", [...args, "--repo", process.env.GITHUB_REPOSITORY], { encoding: "utf8" });
  // the advisory jobs' real conclusions (continue-on-error hides them from needs); unreadable means the needs results alone
  let jobs = [];
  if (process.env.RUN_ID) { try { jobs = JSON.parse(gh("run", "view", process.env.RUN_ID, "--json", "jobs")).jobs ?? []; } catch (e) { console.log("could not read the run's jobs: " + e.message); } }
  const { open, body } = buildReport({ needs, reports, quarantined: quarantinedTests(), runUrl: process.env.RUN_URL, ref: process.env.REF, jobs });
  console.log(body);
  if (!open) { console.log("Nothing failed: no issue opened or changed."); return; }
  const existing = JSON.parse(gh("issue", "list", "--state", "open", "--search", `"${TITLE}" in:title`, "--json", "number,title")).find((i) => i.title === TITLE);
  writeFileSync("nightly-issue.md", body);
  if (existing) console.log(gh("issue", "edit", String(existing.number), "--body-file", "nightly-issue.md"));
  else console.log(gh("issue", "create", "--title", TITLE, "--body-file", "nightly-issue.md"));
}

if (import.meta.url === `file://${process.argv[1]}`) main();
