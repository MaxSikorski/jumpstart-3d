import { test } from 'node:test';
import { execFileSync } from 'node:child_process';

test('name check rejects disallowed tracked mentions', () => {
  execFileSync(process.execPath, ['tools/agent/name-check.mjs', '--self-test'], { stdio: 'pipe' });
  execFileSync(process.execPath, ['tools/agent/name-check.mjs'], { stdio: 'pipe' });
});
