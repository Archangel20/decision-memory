// End-to-end check of record-decision + supersedes against the live site, using throwaway pages that are deleted afterwards.
import { liveClient, call } from './liveClient.mjs';
import { recordDecisionPage, listDecisions } from '../src/lib/store.js';

const a = await recordDecisionPage(liveClient, { title: 'TEMP check alpha', decision: 'Use alpha.', alternatives: 'Beta: slower; Gamma', spaceKey: 'ENG' });
console.log('A', a);
await new Promise((r) => setTimeout(r, 6000)); // wait for search index
const b = await recordDecisionPage(liveClient, { title: 'TEMP check beta', decision: 'Use beta instead.', supersedes: 'TEMP check alpha' });
console.log('B', b);
await new Promise((r) => setTimeout(r, 6000));
const ds = (await listDecisions(liveClient)).filter((d) => d.name.startsWith('TEMP check'));
console.log(ds.map((d) => ({ name: d.name, status: d.status, supersedes: d.supersedes, by: d.supersededBy, alts: d.alternatives.map((x) => x.option) })));
const bad = await recordDecisionPage(liveClient, { title: 'x', decision: 'y', supersedes: 'no such decision' });
console.log('bad ref ->', bad);
for (const d of ds) await call('DELETE', `/wiki/rest/api/content/${d.id}`);
console.log('cleaned up', ds.length);
