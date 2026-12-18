/**
 * Decision Memory - Forge Rovo agent actions (MVP).
 *
 * Three actions back the agent (and, via rovo:mcp, an MCP server):
 *   1. searchDecisionMemory  - search Confluence (CQL) + Jira (JQL), return cited excerpts
 *   2. findRecordedDecisions - search ONLY pages labelled "decision" (used for contradiction checks)
 *   3. recordDecision        - write a decision record as a Confluence page labelled "decision"
 *                              (optionally superseding an earlier decision)
 *
 * The dashboard / Jira issue panel resolvers live in resolver.js and share src/lib with these actions.
 *
 * All calls use api.asUser() so results respect the invoking user's permissions.
 */
import api, { route } from '@forge/api';
import { createForgeClient } from './lib/forgeClient.js';
import { recordDecisionPage, listDecisions, issueProposal } from './lib/store.js';
import { checkProposal, describeIssue } from './lib/logic.js';

const DECISION_LABEL = 'decision';
const MAX_RESULTS = 8;
const EXCERPT_LEN = 400;

// ---------- small helpers ----------

/** Escape a user string for safe use inside a double-quoted CQL/JQL string literal. */
export function escapeQuery(text) {
  return String(text || '')
    .replace(/[\\"]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);
}

/** Strip HTML tags / Confluence highlight markers and collapse whitespace. */
export function cleanExcerpt(text, max = EXCERPT_LEN) {
  const t = String(text || '')
    .replace(/@@@(end)?hl@@@/g, '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
  return t.length > max ? `${t.slice(0, max)}...` : t;
}

/** Flatten an Atlassian Document Format (ADF) node into plain text. */
export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';
  const inner = (node.content || []).map(adfToText).join(node.type === 'doc' ? '\n' : ' ');
  return inner;
}

async function readJson(response, what) {
  if (!response.ok) {
    const body = await response.text();
    console.error(`${what} failed: ${response.status} ${body.slice(0, 300)}`);
    throw new Error(`${what} failed with HTTP ${response.status}`);
  }
  return response.json();
}

// ---------- Confluence ----------

async function searchConfluence(cql) {
  const res = await api
    .asUser()
    .requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=${MAX_RESULTS}`, {
      headers: { Accept: 'application/json' },
    });
  const data = await readJson(res, 'Confluence search');
  const base = data._links?.base || '';
  return (data.results || [])
    .filter((r) => r.content || r.title)
    .map((r) => ({
      source: 'confluence',
      type: r.content?.type || r.entityType || 'content',
      title: cleanExcerpt(r.title || r.content?.title, 200),
      excerpt: cleanExcerpt(r.excerpt),
      lastModified: r.lastModified || null,
      space: r.resultGlobalContainer?.title || null,
      url: `${base}${r.url || r.content?._links?.webui || ''}`,
    }));
}

// ---------- Jira ----------

async function searchJira(jql) {
  const res = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jql,
      maxResults: MAX_RESULTS,
      fields: ['summary', 'status', 'resolution', 'issuetype', 'updated', 'description'],
    }),
  });
  const data = await readJson(res, 'Jira search');
  // Build browse links from the site URL of the first call context.
  return (data.issues || []).map((i) => ({
    source: 'jira',
    key: i.key,
    title: i.fields?.summary,
    status: i.fields?.status?.name,
    resolution: i.fields?.resolution?.name || null,
    issueType: i.fields?.issuetype?.name,
    lastModified: i.fields?.updated,
    excerpt: cleanExcerpt(adfToText(i.fields?.description)),
    // Relative; made absolute by the caller using the site base URL.
    url: `/browse/${i.key}`,
  }));
}

/** Resolve the site base URL (https://<site>.atlassian.net) via a cheap Jira call. */
async function getSiteBase() {
  const res = await api.asUser().requestJira(route`/rest/api/3/serverInfo`, {
    headers: { Accept: 'application/json' },
  });
  const data = await readJson(res, 'Jira serverInfo');
  return String(data.baseUrl || '').replace(/\/$/, '');
}

// ---------- Actions ----------

/** Action 1: search both Confluence and Jira, decisions first. */
export async function searchDecisionMemory(payload) {
  const q = escapeQuery(payload?.query);
  if (!q) return { error: 'Please provide a search query.' };

  const decisionCql = `label = "${DECISION_LABEL}" AND siteSearch ~ "${q}" ORDER BY lastmodified DESC`;
  const pagesCql = `siteSearch ~ "${q}" AND type in (page, blogpost) ORDER BY lastmodified DESC`;
  const jql = `text ~ "${q}" ORDER BY updated DESC`;

  // Run all searches in parallel; a failure in one source must not hide the others.
  const [decisions, pages, issues, base] = await Promise.all([
    searchConfluence(decisionCql).catch((e) => ({ failed: e.message })),
    searchConfluence(pagesCql).catch((e) => ({ failed: e.message })),
    searchJira(jql).catch((e) => ({ failed: e.message })),
    getSiteBase().catch(() => ''),
  ]);

  const warnings = [];
  const take = (r, name) => {
    if (r && r.failed) {
      warnings.push(`${name} search unavailable: ${r.failed}`);
      return [];
    }
    return r;
  };

  const decisionList = take(decisions, 'Confluence decision-record');
  const decisionUrls = new Set(decisionList.map((d) => d.url));
  const otherPages = take(pages, 'Confluence').filter((p) => !decisionUrls.has(p.url));
  const jiraIssues = take(issues, 'Jira').map((i) => ({ ...i, url: `${base}${i.url}` }));

  return {
    query: q,
    recordedDecisions: decisionList.map((d) => ({ ...d, isRecordedDecision: true })),
    confluencePages: otherPages,
    jiraIssues,
    warnings,
    note:
      'Cite every claim using the url field. recordedDecisions are pages labelled "decision" and are the most authoritative source.',
  };
}

/** Find a Jira issue key (e.g. "DM-6") inside free text, or null. */
export function extractIssueKey(...values) {
  for (const v of values) {
    const m = String(v || '').match(/\b([A-Z][A-Z0-9]{1,9}-\d+)\b/i);
    if (m) return m[1].toUpperCase();
  }
  return null;
}

const FILLER = /^(the|and|for|with|any|past|does|this|that|conflict|conflicts|conflicting|decision|decisions|proposal|proposals|issue|contradict|contradicts|against|recorded|our|are|there)$/i;

/** Meaningful keywords of a topic for the (context-only) keyword search; issue keys and filler removed. */
export function topicKeywords(topic) {
  return escapeQuery(String(topic || '').replace(/\b[A-Z][A-Z0-9]{1,9}-\d+\b/gi, ' '))
    .split(' ')
    .map((w) => w.replace(/^[^\w+#]+|[^\w+#]+$/g, ''))
    .filter((w) => w.length >= 3 && !FILLER.test(w))
    .slice(0, 8)
    .join(' ');
}

const clip = (t, n = 300) => {
  const s = String(t || '').replace(/\s+/g, ' ').trim();
  return s.length > n ? `${s.slice(0, n)}...` : s;
};

function shapeFinding(f, byId) {
  return {
    title: f.decision.title,
    name: f.decision.name,
    status: f.decision.status,
    date: f.decision.date,
    url: f.decision.url,
    decision: clip(byId.get(f.decision.id)?.decision),
    reasons: f.issues.map(describeIssue),
    supersededNote: f.supersededNote || null,
    explicitlyReferenced: f.explicitlyReferenced || false,
  };
}

/** Merge two check results over the same decision set (union of findings, conflicts first). */
function mergeResults(a, b) {
  const byId = new Map();
  for (const f of [...a.findings, ...b.findings]) {
    const prev = byId.get(f.decision.id);
    if (!prev) {
      byId.set(f.decision.id, { ...f, issues: [...f.issues] });
      continue;
    }
    for (const i of f.issues) if (!prev.issues.some((p) => p.type === i.type && p.term === i.term)) prev.issues.push(i);
    prev.conflict = prev.conflict || f.conflict;
    prev.relevance = Math.max(prev.relevance, f.relevance);
  }
  const findings = [...byId.values()]
    .sort((x, y) => Number(y.conflict) - Number(x.conflict) || y.relevance - x.relevance)
    .slice(0, 6);
  const conflicts = findings.filter((f) => f.conflict);
  const verdict = conflicts.length ? 'contradiction' : findings.length ? 'related' : 'none';
  const headline = conflicts.length
    ? `CONTRADICTION WARNING: conflicts with ${conflicts.length} recorded decision${conflicts.length > 1 ? 's' : ''}: ${conflicts
        .map((c) => `"${c.decision.name}"`)
        .join(', ')}.`
    : findings.length
      ? `No conflicting decisions found. ${findings.length} related decision${findings.length > 1 ? 's' : ''} to read.`
      : 'No recorded decisions look related to this text.';
  return { ...a, verdict, headline, findings, checkedDecisions: a.checkedDecisions ?? b.checkedDecisions };
}

const notChecked = (error, extra = {}) => ({
  checked: false,
  conflictFound: null,
  ...extra,
  error,
  instruction: 'The check was NOT completed. Do not say there are no conflicts; tell the user the check could not be completed and why.',
});

/**
 * Action 2: contradiction check against formally recorded decisions (label = decision).
 *
 * Inputs: issueKey (e.g. "DM-6") and/or topic (proposal text). An issue key inside the topic is picked up too.
 *
 * The verdict never depends on a keyword search: the action loads EVERY recorded decision (a label listing,
 * which does not rely on the full-text index) and runs the same deterministic check as the Jira
 * "Related decisions" panel. A keyword search is still run for context; when it returns nothing (e.g. the
 * topic was just an issue key, or the search index lags), the full listing is what gets checked
 * (fallbackUsed = true).
 */
export async function findRecordedDecisions(payload, context) {
  const inputs = payload && typeof payload === 'object' ? payload : {};
  const topic = String(inputs.topic || '').trim().slice(0, 4000);
  const contextKey = context?.extension?.issue?.key || null;
  const issueKey = extractIssueKey(inputs.issueKey, topic) || (topic ? null : extractIssueKey(contextKey));
  if (!issueKey && !topic) return notChecked('Please provide a Jira issue key (issueKey) or a proposal (topic).');

  const client = createForgeClient();

  let decisions;
  try {
    decisions = await listDecisions(client);
  } catch (e) {
    return notChecked(`Could not load the recorded decisions: ${e.message}`, { issueKey: issueKey || null });
  }

  let issueSummary = null;
  let result = null;
  if (issueKey) {
    let issue;
    try {
      issue = await client.jira.getIssue(issueKey);
    } catch (e) {
      return notChecked(`Could not read Jira issue ${issueKey}: ${e.message}`, { issueKey });
    }
    const { summary, text, referencedIds } = issueProposal(issue);
    issueSummary = summary;
    result = checkProposal(text, decisions, { referencedIds });
  }
  // Proposal text given alongside (or instead of) the issue.
  const topicText = topic && extractIssueKey(topic) !== topic.toUpperCase() ? topic : '';
  if (topicText || !result) {
    const topicResult = checkProposal(topicText || topic, decisions);
    result = result ? mergeResults(result, topicResult) : topicResult;
  }

  // Keyword search, only for context and to report whether the fallback listing was needed.
  const kw = topicKeywords(`${issueSummary || ''} ${topic}`);
  let keywordHitCount = 0;
  if (kw) {
    try {
      const hits = await searchConfluence(`label = "${DECISION_LABEL}" AND siteSearch ~ "${kw}" ORDER BY lastmodified DESC`);
      keywordHitCount = hits.length;
    } catch (e) {
      keywordHitCount = 0;
    }
  }

  const byId = new Map(decisions.map((d) => [d.id, d]));
  const conflicts = result.findings.filter((f) => f.conflict).map((f) => shapeFinding(f, byId));
  const related = result.findings.filter((f) => !f.conflict).map((f) => shapeFinding(f, byId));
  const conflictFound = conflicts.length > 0;

  return {
    checked: true,
    issueKey: issueKey || null,
    issueSummary,
    topic: topic || null,
    verdict: result.verdict,
    conflictFound,
    headline: result.headline,
    conflicts,
    relatedDecisions: related,
    checkedDecisions: decisions.map((d) => ({ name: d.name, status: d.status, date: d.date, url: d.url })),
    checkedCount: decisions.length,
    keywordHitCount,
    fallbackUsed: keywordHitCount === 0,
    instruction: conflictFound
      ? 'conflictFound is true. Start the reply with "CONTRADICTION WARNING", cite each conflict with its url, status and date, and explain its reasons. Do NOT say there are no conflicts.'
      : decisions.length
        ? 'conflictFound is false. You may say "No conflicting recorded decisions found" and list relatedDecisions.'
        : 'No recorded decisions exist yet. Say that no decisions have been recorded, not that the proposal was checked against past decisions.',
  };
}

/**
 * Action 3: create a Confluence page labelled "decision". Optional `supersedes` (title or page id of an earlier
 * decision) links the new record to the old one and marks the old one as Superseded.
 */
export async function recordDecision(payload) {
  return recordDecisionPage(createForgeClient(), payload);
}
