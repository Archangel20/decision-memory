/**
 * Decision Memory - service layer. Every function takes a `client` (see forgeClient.js) so the same logic
 * powers the Rovo actions, the UI resolver and the local verification scripts.
 */
import {
  DECISION_LABEL,
  parseDecisionPage,
  resolveSupersession,
  sortDecisions,
  checkProposal,
  buildDecisionBody,
  findDecisionRef,
  markSupersededStorage,
} from './logic.js';

const EXPAND = 'body.storage,version,history,space';
const PAGE_SIZE = 50;
const MAX_PAGES = 4; // safety cap: 200 decisions

/** All pages labelled "decision", parsed, with supersession resolved, newest first. */
export async function listDecisions(client) {
  const cql = `label = "${DECISION_LABEL}" AND type = page ORDER BY lastmodified DESC`;
  const out = [];
  for (let i = 0; i < MAX_PAGES; i += 1) {
    const data = await client.confluence.search(cql, EXPAND, i * PAGE_SIZE, PAGE_SIZE);
    const base = data._links?.base || '';
    for (const p of data.results || []) out.push(parseDecisionPage(p, base));
    if ((data.results || []).length < PAGE_SIZE) break;
  }
  return sortDecisions(resolveSupersession(out));
}

/** Plain text + explicitly linked Confluence page ids for a Jira issue (summary and ADF description). */
export function issueProposal(issue) {
  const summary = issue?.fields?.summary || '';
  const description = issue?.fields?.description;
  const referencedIds = new Set();
  for (const url of adfUrls(description)) {
    const m = String(url).match(/\/pages\/(\d+)/);
    if (m) referencedIds.add(m[1]);
  }
  return { summary, text: `${summary}\n${adfText(description)}`, referencedIds };
}

/** Collect href targets from an ADF document (links and inline cards). */
function adfUrls(node, acc = []) {
  if (!node || typeof node !== 'object') return acc;
  if (node.type === 'inlineCard' && node.attrs?.url) acc.push(node.attrs.url);
  for (const m of node.marks || []) if (m.type === 'link' && m.attrs?.href) acc.push(m.attrs.href);
  for (const c of node.content || []) adfUrls(c, acc);
  return acc;
}

function adfText(node) {
  if (!node) return '';
  if (node.type === 'text') return node.text || '';
  return (node.content || []).map(adfText).join(node.type === 'doc' ? '\n' : ' ');
}

/** Contradiction check for free text. */
export async function checkProposalText(client, text) {
  const decisions = await listDecisions(client);
  return checkProposal(text, decisions);
}

/** Related decisions (and a contradiction check) for a Jira issue. */
export async function decisionsForIssue(client, issueKey) {
  const [issue, decisions] = await Promise.all([client.jira.getIssue(issueKey), listDecisions(client)]);
  // Decisions the issue links to explicitly (Confluence page URLs in the description).
  const { summary, text, referencedIds } = issueProposal(issue);
  const result = checkProposal(text, decisions, { referencedIds });
  return { issueKey, summary, ...result };
}

/**
 * Create a decision page, optionally superseding an earlier decision.
 * @param {object} payload { title, decision, context, rationale, alternatives, spaceKey, supersedes }
 */
export async function recordDecisionPage(client, payload) {
  const title = String(payload?.title || '').trim();
  const decision = String(payload?.decision || '').trim();
  if (!title || !decision) return { error: 'Both a title and the decision text are required.' };

  // Resolve the decision being superseded (page id or title) before creating anything.
  let old = null;
  const supersedesRef = String(payload?.supersedes || '').trim();
  if (supersedesRef) {
    old = findDecisionRef(await listDecisions(client), supersedesRef);
    if (!old) {
      return { error: `Could not find a single recorded decision matching "${supersedesRef}" to supersede. Use its exact title or page id.` };
    }
  }

  let spaceKey = String(payload?.spaceKey || '').trim() || old?.space || (await client.confluence.firstSpaceKey());
  if (!spaceKey) return { error: 'No Confluence space available. Provide a spaceKey.' };

  const pageTitle = /^decision\s*:/i.test(title) ? title : `Decision: ${title}`;
  const date = new Date().toISOString().slice(0, 10);
  const page = await client.confluence.createPage({
    type: 'page',
    title: pageTitle,
    space: { key: spaceKey },
    body: {
      storage: {
        representation: 'storage',
        value: buildDecisionBody({ ...payload, decision, date, status: 'Accepted', supersedesTitle: old?.title }),
      },
    },
    metadata: { labels: [{ prefix: 'global', name: DECISION_LABEL }] },
  });

  const result = {
    created: true,
    title: page.title,
    spaceKey,
    url: `${page._links?.base || ''}${page._links?.webui || ''}`,
  };

  // Mark the old record as superseded. The new page already exists, so a failure here is reported, not thrown.
  if (old) {
    try {
      const full = await client.confluence.search(`id = ${old.id}`, 'body.storage,version', 0, 1);
      const current = full.results?.[0];
      await client.confluence.updatePage(old.id, {
        id: old.id,
        type: 'page',
        title: old.title,
        version: { number: (current?.version?.number || old.version || 1) + 1, message: `Superseded by ${page.title}` },
        body: { storage: { representation: 'storage', value: markSupersededStorage(current?.body?.storage?.value, page.title) } },
      });
      result.supersededDecision = { title: old.title, id: old.id };
    } catch (e) {
      result.warning = `Created the new decision, but could not mark "${old.title}" as superseded: ${e.message}`;
    }
  }
  return result;
}
