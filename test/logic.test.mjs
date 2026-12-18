import { test } from 'node:test';
import assert from 'node:assert';
import {
  parseDecisionPage, resolveSupersession, filterDecisions, checkProposal, buildDecisionBody,
  markSupersededStorage, findDecisionRef, stripStorage,
} from '../src/lib/logic.js';

const link = (t) => `<ac:link><ri:page ri:content-title="${t}"/><ac:plain-text-link-body><![CDATA[${t}]]></ac:plain-text-link-body></ac:link>`;
const page = (id, title, { status = 'Accepted', date = '2025-01-01', alts = [], decision = 'x', supersedes, supersededBy } = {}) => ({
  id, title,
  body: { storage: { value:
    `<h2>Decision</h2><p>${decision}</p><h2>Context</h2><p>c</p><h2>Rationale</h2><p>r</p>` +
    `<h2>Alternatives considered</h2><ul>${alts.map((a) => `<li><strong>${a}</strong>: why not</li>`).join('')}</ul>` +
    `<p><strong>Status:</strong> ${status}</p><p><strong>Date:</strong> ${date}</p>` +
    (supersedes ? `<p><strong>Supersedes:</strong> ${link(supersedes)}</p>` : '') +
    (supersededBy ? `<p><strong>Superseded by:</strong> ${link(supersededBy)}</p>` : '') } },
  _links: { webui: `/spaces/ENG/pages/${id}` }, space: { key: 'ENG' }, version: { number: 1 },
});
const parse = (...ps) => resolveSupersession(ps.map((p) => parseDecisionPage(p, 'https://x.atlassian.net/wiki')));

const PG = page('1', 'Decision: Use PostgreSQL over MongoDB as primary datastore', { alts: ['MongoDB', 'DynamoDB'], decision: 'Use PostgreSQL 16.' });
const REST = page('2', 'Decision: Build the public API with REST, not GraphQL', { alts: ['GraphQL', 'gRPC'] });
const LD = page('3', 'Decision: Use LaunchDarkly for feature flags', { alts: ['Homegrown flags'] });
const UNL = page('4', 'Decision: Move feature flags to self-hosted Unleash', { alts: ['LaunchDarkly'], supersedes: 'Decision: Use LaunchDarkly for feature flags' });

test('parseDecisionPage extracts structured fields', () => {
  const [d] = parse(PG);
  assert.equal(d.name, 'Use PostgreSQL over MongoDB as primary datastore');
  assert.equal(d.status, 'Accepted');
  assert.equal(d.date, '2025-01-01');
  assert.deepEqual(d.alternatives.map((a) => a.option), ['MongoDB', 'DynamoDB']);
  assert.equal(d.url, 'https://x.atlassian.net/wiki/spaces/ENG/pages/1');
});

test('supersession is resolved from the newer decision', () => {
  const ds = parse(LD, UNL);
  const ld = ds.find((d) => d.id === '3');
  assert.equal(ld.status, 'Superseded');
  assert.deepEqual(ld.supersededBy, ['Decision: Move feature flags to self-hosted Unleash']);
});

test('filterDecisions matches words and status', () => {
  const ds = parse(PG, REST, LD, UNL);
  assert.equal(filterDecisions(ds, { query: 'graphql' }).length, 1);
  assert.equal(filterDecisions(ds, { status: 'Superseded' }).length, 1);
  assert.equal(filterDecisions(ds, { query: 'flags', status: 'Accepted' }).length, 1);
});

test('proposal that uses a rejected alternative is a contradiction', () => {
  const r = checkProposal('Introduce a GraphQL gateway for the mobile app', parse(PG, REST));
  assert.equal(r.verdict, 'contradiction');
  assert.equal(r.findings[0].decision.id, '2');
});

test('moving away from a rejected option is not a contradiction', () => {
  const r = checkProposal('Migrate legacy MongoDB sessions to PostgreSQL', parse(PG, REST));
  assert.notEqual(r.verdict, 'contradiction');
});

test('replacing the chosen technology is a contradiction', () => {
  const r = checkProposal('Replace PostgreSQL with a document database', parse(PG));
  assert.equal(r.verdict, 'contradiction');
});

test('superseded decisions do not raise conflicts but are noted', () => {
  const r = checkProposal('Set up Homegrown flags for the checkout', parse(LD, UNL));
  assert.notEqual(r.verdict, 'contradiction');
});

test('explicitly referenced decisions never conflict', () => {
  const r = checkProposal('Migrate sessions off MongoDB', parse(PG), { referencedIds: new Set(['1']) });
  assert.equal(r.verdict, 'related');
});

test('unrelated text finds nothing', () => {
  assert.equal(checkProposal('Add dark mode to the settings page', parse(PG, REST)).verdict, 'none');
});

test('buildDecisionBody + parse round-trip including supersedes', () => {
  const body = buildDecisionBody({ decision: 'Adopt X', context: 'ctx', rationale: 'why', alternatives: 'Yak: slow; Zed', date: '2026-11-01', supersedesTitle: 'Decision: Old' });
  const [d] = parse({ id: '9', title: 'Decision: New', body: { storage: { value: body } }, _links: {} });
  assert.equal(d.status, 'Accepted');
  assert.equal(d.date, '2026-11-01');
  assert.deepEqual(d.supersedes, ['Decision: Old']);
  assert.deepEqual(d.alternatives.map((a) => a.option), ['Yak', 'Zed']);
});

test('markSupersededStorage flips status and adds the link once', () => {
  const html = '<p><strong>Status:</strong> Accepted</p>';
  const out = markSupersededStorage(markSupersededStorage(html, 'Decision: New'), 'Decision: New');
  assert.match(stripStorage(out), /Status: Superseded/);
  assert.equal((out.match(/Superseded by/g) || []).length, 1);
});

test('findDecisionRef by id, exact and unique partial title', () => {
  const ds = parse(PG, REST);
  assert.equal(findDecisionRef(ds, '2').id, '2');
  assert.equal(findDecisionRef(ds, 'decision: use postgresql over mongodb as primary datastore').id, '1');
  assert.equal(findDecisionRef(ds, 'graphql').id, '2');
  assert.equal(findDecisionRef(ds, 'decision'), null);
});
