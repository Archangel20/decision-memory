// Verify the shared logic against the real site: node scripts/live-check.mjs
import { liveClient } from './liveClient.mjs';
import { listDecisions, checkProposalText, decisionsForIssue } from '../src/lib/store.js';

const decisions = await listDecisions(liveClient);
console.log(`\n== ${decisions.length} decisions`);
for (const d of decisions) console.log(`${d.date}  ${d.status.padEnd(10)} ${d.name}  alts=[${d.alternatives.map((a) => a.option)}] supersedes=[${d.supersedes}] by=[${d.supersededBy}]`);

const proposals = [
  'Introduce a GraphQL gateway for the mobile app',
  'Use MongoDB for the new analytics event store',
  'Create new feature flags in LaunchDarkly for the checkout experiment',
  'Replace PostgreSQL with a document database',
  'Split billing into a microservice',
  'Migrate legacy MongoDB data to PostgreSQL',
  'Add dark mode to the settings page',
  'Split the monorepo into separate repositories per team',
];
for (const p of proposals) {
  const r = await checkProposalText(liveClient, p);
  console.log(`\n> ${p}\n  ${r.verdict}: ${r.headline}`);
  for (const f of r.findings) console.log(`   - [${f.conflict ? 'CONFLICT' : 'related '}] ${f.decision.name} (${f.decision.status}) score=${f.relevance} ${f.issues.map((i) => i.type + ':' + i.term)} ${f.supersededNote || ''}`);
}

for (let n = 1; n <= 10; n++) {
  const r = await decisionsForIssue(liveClient, `DM-${n}`);
  console.log(`\nDM-${n} ${r.summary}\n  ${r.verdict}: ${r.headline}`);
  for (const f of r.findings) console.log(`   - [${f.conflict ? 'CONFLICT' : f.explicitlyReferenced ? 'linked  ' : 'related '}] ${f.decision.name} score=${f.relevance} ${f.issues.map((i) => i.type + ':' + i.term)}`);
}
