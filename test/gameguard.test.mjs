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
