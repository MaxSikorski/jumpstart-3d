import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const license = 'LICENSES/MIT-jumpstart-3d-original.txt';
const pattern = ['si' + 'wek', 'j' + 'si' + 'wek'].join('|');
function offenders(output) {
  return output.split('\n').filter(Boolean).filter(line => {
    const match = /^(.*?):(\d+):(.*)$/.exec(line);
    return !match || (match[1] !== license && !/Copyright \(c\)/i.test(match[3]));
  });
}
if (process.argv.slice(2).join(' ') === '--self-test') {
  const name = 'J.' + 'Si' + 'wek';
  const sample = [`x:1:${name}`, `x:2:Copyright (c) ${name}`, `${license}:3:${name}`].join('\n');
  const found = offenders(sample);
  if (found.length !== 1 || found[0] !== `x:1:${name}`) throw new Error('name check self-test failed');
  console.log('name check self-test passed');
} else if (process.argv.length !== 2) {
  console.error('Usage: node tools/agent/name-check.mjs [--self-test]'); process.exitCode = 2;
} else {
  const result = spawnSync('git', ['grep', '-n', '-i', '-E', pattern], { cwd: root, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (result.error || (result.status !== 0 && result.status !== 1)) {
    console.error('git grep failed:', result.error?.message || result.stderr); process.exitCode = 2;
  } else {
    const found = offenders(result.stdout);
    if (found.length) {
      console.error('Name check found unallowed lines:');
      for (const line of found) console.error(line.length > 500 ? line.slice(0, 500) + '… [line truncated]' : line);
      process.exitCode = 1;
    } else console.log('Name check passed');
  }
}
