// Run with: node --test test/   (mocks @forge/api via a stub in node_modules path resolution)
import { test } from 'node:test';
import assert from 'node:assert';
import { escapeQuery, cleanExcerpt, adfToText } from '../src/index.js';

test('escapeQuery strips quotes and collapses whitespace', () => {
  assert.strictEqual(escapeQuery('  say "hi"   there\\ '), 'say hi there');
});
test('cleanExcerpt removes highlight markers and html', () => {
  assert.strictEqual(cleanExcerpt('@@@hl@@@Use@@@endhl@@@ <b>Postgres</b> &amp; more'), 'Use Postgres & more');
});
test('adfToText flattens documents', () => {
  const doc = { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Hello' }, { type: 'text', text: 'world' }] }] };
  assert.strictEqual(adfToText(doc), 'Hello world');
});
