import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanGame } from '../src/gameguard.js';
import { TEMPLATES } from '../src/gametemplates.js';

test('built-in templates are unchanged', () => {
  for (const template of TEMPLATES) { const game = template.make(), before = structuredClone(game); assert.deepEqual(cleanGame(game), before, template.id); }
});
test('unsafe game fields are neutralised', () => {
  const game = { settings: { winScore: '<img src=x onerror=alert(1)>' }, assets: { evil: { kind: 'image', data: 'https://example.com/x.png' } }, entities: [
    { id: '"><b>', asset: 'hero', color: 'red"><img src=x onerror=1>' },
    { id: 'ok', asset: 'hero', color: 'red"><img src=x onerror=1>', sx: '"><img>', b: { key: { color: '"><img>' }, enemy: { speed: '"><img>' } } },
  ] };
  cleanGame(game);
  assert.equal(game.settings.winScore, 10); assert.deepEqual(game.assets, {}); assert.equal(game.entities.length, 1);
  assert.equal(game.entities[0].color, ''); assert.equal(game.entities[0].sx, 1); assert.equal(game.entities[0].b.key.color, 'gold'); assert.equal(game.entities[0].b.enemy.speed, 1.5);
});

test('missing entity IDs are unique and valid', () => {
  const game = { entities: [{ asset: 'hero' }, { id: null, asset: 'hero' }, { id: '', asset: 'hero' }, { id: '<bad>', asset: 'hero' }] };
  cleanGame(game); assert.equal(game.entities.length, 3);
  const ids = game.entities.map(e => e.id); assert.equal(new Set(ids).size, 3); assert.ok(ids.every(id => /^[\w-]{1,40}$/.test(id)));
});

test('rules, image sizes, skeletons and clips are validated', () => {
  const validClip = { id: 'idle', name: 'Idle', dur: 1, keys: [{ t: 0, root: [0, 0, 0], q: { body: [0, 0, 0, 1] } }] };
  const game = { rules: [null, { when: 'score', arg: 3, do: 'win', extra: {}, ifn: Infinity }], assets: {
    missing: { kind: 'image', data: 'data:image/png;base64,AAAA' },
    good: { kind: 'image', data: 'data:image/png;base64,AAAA', size: [1, 2, 0.1] },
    mesh: { skel: { bones: [{ name: 'body', parent: null, head: [0, 0, 0] }] }, clips: [validClip, { ...validClip, dur: Infinity }] },
    bad: { skel: { bones: [{ name: 'x', head: [NaN, 0, 0] }] }, clips: [] },
  } };
  cleanGame(game);
  assert.deepEqual(game.rules, [{ when: 'score', do: 'win', arg: 3 }]);
  assert.equal(game.assets.missing, undefined); assert.ok(game.assets.good);
  assert.deepEqual(game.assets.mesh.clips, [validClip]); assert.equal(game.assets.bad.skel, undefined);
  assert.deepEqual(cleanGame({ rules: {} }).rules, []);
});
