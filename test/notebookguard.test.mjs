import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanNotebookEntries } from '../src/notebookguard.js';
test('only embedded images and files survive', () => {
  const entries = [{kind:'image', src:'https://example.com/x'}, {kind:'image',src:'data:image/png;base64,AAAA'}, {kind:'file',src:'https://example.com/a'}, {kind:'file',src:'data:text/plain;base64,AAAA'}, {kind:'note'}];
  assert.deepEqual(cleanNotebookEntries(entries), [entries[1], entries[3], entries[4]]);
});
