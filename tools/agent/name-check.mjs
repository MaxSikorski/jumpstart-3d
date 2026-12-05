// Fails if the original author's personal name comes back anywhere in the tracked files (Max, 2026-12-01: he asked not to be named).
// Only the MIT copyright notice keeps it: the license file itself, and the "Copyright (c)" line in src/index.html.
// Scans file names and file contents, after decoding \uXXXX and \xXX escapes, so an escaped spelling is caught too.
// Usage: node tools/agent/name-check.mjs [--self-test]
import { spawnSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const license = 'LICENSES/MIT-jumpstart-3d-original.txt';
const noticeFiles = new Set(['src/index.html']); // files whose "Copyright (c)" line may keep the name
const name = new RegExp('(?<![a-z0-9])(j\.?)?' + 'si' + 'wek(?![a-z0-9])', 'i'); // a whole word, so base64 model data does not trip it
const decode = (s) => s.replace(/\\u\{([0-9a-f]+)\}|\\u([0-9a-f]{4})|\\x([0-9a-f]{2})/gi, (_, a, b, c) => String.fromCodePoint(parseInt(a || b || c, 16)));

export function offenders(files) { // files: [{ file, text }]
  const out = [];
  for (const { file, text } of files) {
    if (name.test(decode(file))) out.push(`${file}: the file name`);
    if (file === license || text == null) continue;
    text.split('\n').forEach((line, i) => {
      if (!name.test(decode(line))) return;
      if (noticeFiles.has(file) && /Copyright \(c\)/i.test(line)) return;
      out.push(`${file}:${i + 1}:${line.length > 300 ? line.slice(0, 300) + '…' : line}`);
    });
  }
  return out;
}

function tracked() {
  const r = spawnSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) throw new Error('git ls-files failed: ' + r.stderr);
  return r.stdout.split('\0').filter(Boolean).map((file) => {
    let text = null;
    try {
      const p = path.join(root, file);
      if (statSync(p).size < 40 * 1024 * 1024) { const buf = readFileSync(p); if (!buf.subarray(0, 8000).includes(0)) text = buf.toString('utf8'); }
    } catch { /* deleted in the working tree */ }
    return { file, text };
  });
}

const args = process.argv.slice(2);
if (args.join(' ') === '--self-test') {
  const n = 'J.' + 'Si' + 'wek';
  const found = offenders([
    { file: 'a.js', text: `ok\n// by ${n}` },
    { file: 'b.js', text: `Copyright (c) ${n}` },
    { file: 'src/index.html', text: `Copyright (c) 2026 ${n}` },
    { file: license, text: n },
    { file: 'c.js', text: '"Si\\u0077ek"' },
    { file: `docs/${n}.md`, text: 'fine' },
  ]);
  const want = ['a.js:2:', 'b.js:1:', 'c.js:1:', `docs/${n}.md: the file name`];
  if (found.length !== want.length || !want.every((w, i) => found[i].startsWith(w))) { console.error('name check self-test failed:', found); process.exit(1); }
  console.log('name check self-test passed');
} else if (args.length) {
  console.error('Usage: node tools/agent/name-check.mjs [--self-test]'); process.exitCode = 2;
} else {
  const found = offenders(tracked());
  if (found.length) { console.error('Name check found unallowed lines:'); for (const l of found) console.error(l); process.exitCode = 1; }
  else console.log('Name check passed');
}
