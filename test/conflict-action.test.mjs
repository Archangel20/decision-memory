// Tests for the Rovo action findRecordedDecisions (conflict check), with @forge/api stubbed.
import { test } from 'node:test';
import assert from 'node:assert';
import api from '@forge/api';
import { findRecordedDecisions, extractIssueKey, topicKeywords } from '../src/index.js';

const page = (id, title, { status = 'Accepted', date = '2025-01-01', alts = [], decision = 'x' } = {}) => ({
  id, title,
  body: { storage: { value:
    `<h2>Decision</h2><p>${decision}</p><h2>Context</h2><p>c</p><h2>Rationale</h2><p>r</p>` +
    `<h2>Alternatives considered</h2><ul>${alts.map((a) => `<li><strong>${a}</strong>: why not</li>`).join('')}</ul>` +
    `<p><strong>Status:</strong> ${status}</p><p><strong>Date:</strong> ${date}</p>` } },
  _links: { webui: `/spaces/ENG/pages/${id}` }, space: { key: 'ENG' }, version: { number: 1 },
});
const PAGES = [
  page('1', 'Decision: Use PostgreSQL over MongoDB as primary datastore', { alts: ['MongoDB', 'DynamoDB'] }),
  page('2', 'Decision: Build the public API with REST, not GraphQL', { alts: ['GraphQL', 'gRPC', 'tRPC'], date: '2025-04-18' }),
  page('3', 'Decision: Stay a modular monolith, no microservices before 2027', { alts: ['Microservices'] }),
];
const DM6 = {
  key: 'DM-6',
  fields: {
    summary: 'Proposal: introduce a GraphQL gateway for the mobile app',
    description: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Stand up a GraphQL gateway in front of our services.' }] }] },
  },
};
const ok = (body) => ({ ok: true, status: 200, json: async () => body, text: async () => JSON.stringify(body) });
const fail = (status) => ({ ok: false, status, json: async () => ({}), text: async () => 'nope' });

/** Install a fake Forge backend. keywordHits: what the siteSearch keyword query returns. */
function stub({ keywordHits = [], issueStatus = 200, listFails = false } = {}) {
  const calls = [];
  const requestConfluence = async (url) => {
    const u = decodeURIComponent(String(url?.value_ ?? url));
    calls.push(u);
    if (u.includes('/rest/api/content/search')) {
      if (listFails) return fail(500);
      return ok({ results: PAGES, _links: { base: 'https://x.atlassian.net/wiki' } });
    }
    if (u.includes('/rest/api/search')) return ok({ results: keywordHits, _links: { base: 'https://x.atlassian.net/wiki' } });
    return fail(404);
  };
  const requestJira = async (url) => {
    const u = String(url?.value_ ?? url);
    calls.push(u);
    if (u.includes('/rest/api/3/issue/DM-6')) return issueStatus === 200 ? ok(DM6) : fail(issueStatus);
    return fail(404);
  };
  api.asUser = () => ({ requestConfluence, requestJira });
  return calls;
}

test('extractIssueKey finds keys in text', () => {
  assert.equal(extractIssueKey('Does DM-6 conflict with any past decision?'), 'DM-6');
  assert.equal(extractIssueKey('', 'dm-12'), 'DM-12');
  assert.equal(extractIssueKey('introduce a GraphQL gateway'), null);
});

test('topicKeywords drops issue keys and filler words', () => {
  assert.equal(topicKeywords('Does DM-6 conflict with any past decision?'), '');
});

test('issueKey input: fetches DM-6 and flags the REST decision (keyword search empty -> fallback)', async () => {
  const calls = stub({ keywordHits: [] });
  const r = await findRecordedDecisions({ issueKey: 'DM-6' });
  assert.equal(r.checked, true);
  assert.equal(r.issueKey, 'DM-6');
  assert.equal(r.conflictFound, true);
  assert.equal(r.verdict, 'contradiction');
  assert.match(r.conflicts[0].name, /REST, not GraphQL/);
  assert.match(r.conflicts[0].reasons[0], /GraphQL/);
  assert.equal(r.fallbackUsed, true);
  assert.equal(r.checkedCount, 3);
  assert.ok(calls.some((c) => c.includes('/rest/api/3/issue/DM-6')));
  assert.match(r.instruction, /CONTRADICTION WARNING/);
});

test('issue key given only as topic "DM-6" (the old failure path) still flags the conflict', async () => {
  stub({ keywordHits: [] });
  const r = await findRecordedDecisions({ topic: 'DM-6' });
  assert.equal(r.issueKey, 'DM-6');
  assert.equal(r.conflictFound, true);
});

test('full question passed as topic still resolves the issue key', async () => {
  stub({ keywordHits: [] });
  const r = await findRecordedDecisions({ topic: 'Does DM-6 conflict with any past decision?' });
  assert.equal(r.issueKey, 'DM-6');
  assert.equal(r.conflictFound, true);
});

test('fallback: keyword search misses the conflicting decision, full listing is still checked', async () => {
  stub({ keywordHits: [{ title: 'Decision: Use PostgreSQL over MongoDB as primary datastore', url: '/x' }] });
  const r = await findRecordedDecisions({ topic: 'Introduce a GraphQL gateway' });
  assert.equal(r.fallbackUsed, false);
  assert.equal(r.keywordHitCount, 1);
  assert.equal(r.conflictFound, true);
  assert.match(r.conflicts[0].name, /REST/);
});

test('proposal with no conflict returns conflictFound false', async () => {
  stub();
  const r = await findRecordedDecisions({ topic: 'Add dark mode to the settings page' });
  assert.equal(r.checked, true);
  assert.equal(r.conflictFound, false);
  assert.notEqual(r.verdict, 'contradiction');
});

test('unreadable issue returns checked false, never "no conflicts"', async () => {
  stub({ issueStatus: 404 });
  const r = await findRecordedDecisions({ issueKey: 'DM-6' });
  assert.equal(r.checked, false);
  assert.equal(r.conflictFound, null);
  assert.match(r.error, /DM-6/);
  assert.match(r.instruction, /NOT completed/);
});

test('decision listing failure returns checked false', async () => {
  stub({ listFails: true });
  const r = await findRecordedDecisions({ issueKey: 'DM-6' });
  assert.equal(r.checked, false);
});

test('no inputs returns an error', async () => {
  stub();
  const r = await findRecordedDecisions({});
  assert.equal(r.checked, false);
});
