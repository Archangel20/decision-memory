/**
 * Decision Memory - pure logic (no Forge imports, so it runs in resolvers, in the UI bundle and in plain
 * node tests).
 *
 * Responsibilities:
 *   - parse a Confluence "decision record" page (storage format) into a structured object
 *   - filter / search a list of decisions
 *   - a deterministic, explainable "contradiction check" that compares free text (a proposal, or a Jira
 *     issue) against the recorded decisions. It is the no-LLM counterpart of the Rovo agent's Job 2.
 */

export const DECISION_LABEL = 'decision';
export const STATUSES = ['Accepted', 'Proposed', 'Superseded', 'Deprecated', 'Rejected'];

// ---------------------------------------------------------------- text helpers

/** Decode the handful of HTML entities Confluence emits. */
function decodeEntities(s) {
  return s
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Storage-format HTML -> plain text (keeps ac:link CDATA bodies, drops every tag). */
export function stripStorage(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<!\[CDATA\[(.*?)\]\]>/gs, '$1')
      .replace(/<\/(p|li|h[1-6]|tr)>/gi, '\n')
      .replace(/<[^>]*>/g, ' ')
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

const escapeRegex = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** HTML of the section that follows an <h2>/<h3> whose text starts with `heading`. */
export function sectionHtml(html, heading) {
  const re = new RegExp(`<h[1-4][^>]*>\\s*${escapeRegex(heading)}[^<]*</h[1-4]>(.*?)(?=<h[1-4][ >]|$)`, 'is');
  const m = String(html || '').match(re);
  return m ? m[1] : '';
}

/** HTML of a "<strong>Name:</strong> value" paragraph (value only), or ''. */
export function fieldHtml(html, name) {
  const re = new RegExp(`<strong>\\s*${escapeRegex(name)}\\s*:?\\s*</strong>\\s*:?\\s*(.*?)</p>`, 'is');
  const m = String(html || '').match(re);
  return m ? m[1] : '';
}

/** Page titles referenced via <ri:page ri:content-title="..."/> inside an HTML fragment. */
export function linkedTitles(fragment) {
  const out = [];
  const re = /ri:content-title="([^"]+)"/g;
  let m;
  while ((m = re.exec(fragment || ''))) out.push(decodeEntities(m[1]));
  return out;
}

/** "Decision: Use X" -> "Use X". */
export function displayTitle(title) {
  return String(title || '').replace(/^\s*decision\s*[:\-]\s*/i, '').trim();
}

function normaliseStatus(raw) {
  const t = String(raw || '').toLowerCase();
  if (!t) return 'Unknown';
  for (const s of STATUSES) if (t.includes(s.toLowerCase())) return s;
  if (t.includes('approved') || t.includes('adopted') || t.includes('decided')) return 'Accepted';
  if (t.includes('draft') || t.includes('open')) return 'Proposed';
  return 'Unknown';
}

/** Rejected options: text before ':' / ' - ' / '(' of each list item (or ;/newline separated line). */
export function parseAlternatives(html) {
  // The section may run into the trailing "<strong>Status:</strong>" paragraphs; cut there.
  const frag = sectionHtml(html, 'Alternatives').split(/<p>\s*<strong>/i)[0];
  if (!frag.trim()) return [];
  const items = [...frag.matchAll(/<li[^>]*>(.*?)<\/li>/gis)].map((m) => stripStorage(m[1]));
  const lines = items.length ? items : stripStorage(frag).split(/\n|;/);
  return lines
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => ({
      option: l.split(/\s*[:(]\s*|\s+[-\u2013\u2014]\s+/)[0].replace(/[.,]$/, '').slice(0, 60).trim(),
      detail: l,
    }))
    .filter((a) => a.option.length >= 2 && a.option.toLowerCase() !== 'not provided');
}

// ------------------------------------------------------------ parsing a page

/**
 * Convert a Confluence content object (expanded with body.storage, version, history) into a decision.
 * @param {object} page   result from /wiki/rest/api/content/search
 * @param {string} base   e.g. https://site.atlassian.net/wiki
 */
export function parseDecisionPage(page, base = '') {
  const html = page?.body?.storage?.value || '';
  const statusRaw = stripStorage(fieldHtml(html, 'Status'));
  const dateRaw = stripStorage(fieldHtml(html, 'Date') || fieldHtml(html, 'Recorded'));
  const date =
    (dateRaw.match(/\d{4}-\d{2}-\d{2}/) || [])[0] ||
    String(page?.history?.createdDate || page?.version?.when || '').slice(0, 10) ||
    null;
  const webui = page?._links?.webui || '';
  return {
    id: String(page?.id || ''),
    title: page?.title || '',
    name: displayTitle(page?.title),
    status: normaliseStatus(statusRaw),
    date,
    decision: stripStorage(sectionHtml(html, 'Decision')),
    context: stripStorage(sectionHtml(html, 'Context')),
    rationale: stripStorage(sectionHtml(html, 'Rationale')),
    alternatives: parseAlternatives(html),
    decidedBy: stripStorage(fieldHtml(html, 'Decided by')) || null,
    supersedes: linkedTitles(fieldHtml(html, 'Supersedes')),
    supersededBy: linkedTitles(fieldHtml(html, 'Superseded by')),
    space: page?.space?.key || null,
    version: page?.version?.number || null,
    url: webui ? `${base}${webui}` : null,
  };
}

/**
 * Cross-check the list: if decision B says it "Supersedes" A, then A is Superseded by B even when A's page
 * was never edited.
 */
export function resolveSupersession(decisions) {
  const byTitle = new Map(decisions.map((d) => [d.title.toLowerCase(), d]));
  for (const d of decisions) {
    for (const t of d.supersedes) {
      const old = byTitle.get(t.toLowerCase());
      if (old) {
        old.status = 'Superseded';
        if (!old.supersededBy.includes(d.title)) old.supersededBy.push(d.title);
      }
    }
  }
  return decisions;
}

/** Newest first, by date then title. */
export function sortDecisions(decisions) {
  return [...decisions].sort((a, b) => (b.date || '').localeCompare(a.date || '') || a.title.localeCompare(b.title));
}

/** Case-insensitive AND-match of every query word against the decision's text. Optional status filter. */
export function filterDecisions(decisions, { query = '', status = '' } = {}) {
  const words = String(query).toLowerCase().split(/\s+/).filter(Boolean);
  return decisions.filter((d) => {
    if (status && d.status !== status) return false;
    if (!words.length) return true;
    const hay = [d.title, d.decision, d.context, d.rationale, d.decidedBy, d.alternatives.map((a) => a.detail).join(' ')]
      .join(' ')
      .toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

// ------------------------------------------------------- contradiction check

const STOPWORDS = new Set(
  ('the and for with that this from into over than then them they their there have has had was were are not but our out ' +
    'use used using uses new all any can will would should could must may might also its via per about after before ' +
    'decision decisions proposal proposals propose proposed adopt introduce add make want need needs team teams ' +
    'service services system systems approach option options instead rather more most very each other what when ' +
    'which who how why use one two stand front later run check work start starting before open question review').split(/\s+/)
);

/** Lower-case word tokens with trivial plural stemming; stop words removed. */
export function tokenize(text) {
  return [
    ...new Set(
      String(text || '')
        .toLowerCase()
        .split(/[^a-z0-9+#.]+/)
        .map((w) => w.replace(/^[.+#]+|[.]+$/g, ''))
        .map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w))
        .filter((w) => w.length >= 3 && !STOPWORDS.has(w))
    ),
  ];
}

// Words that, shortly BEFORE a technology name, mean the text is moving away from it (so it agrees with
// a decision that rejected that technology).
const AWAY_BEFORE =
  /(away from|off|replac\w*|remov\w*|drop\w*|retir\w*|decommission\w*|deprecat\w*|sunset\w*|instead of|rather than|no longer|stop using|stop|not use|not|without|get rid of|migrat\w*|mov\w* from|switch\w* from|from)\s+(?:(?:the|our|a|legacy|old|remaining|existing|last)\s+)*$/i;
// Words that, shortly BEFORE a chosen technology, mean the text wants to get rid of it.
const REVERSAL_BEFORE = /(?:replac\w*|split\w*|break\w* (?:up|out)|drop\w*|abandon\w*|away from|migrat\w* off|stop using|get rid of|deprecat\w*|revert\w*|remov\w*|ditch\w*|sunset\w*)\s+(?:\w+\s+){0,3}/;

/** Does `text` mention `term` as a standalone word/phrase and NOT in a "moving away from it" context? */
function mentions(text, term) {
  // Match singular/plural ("microservice" for "Microservices").
  const base = term.toLowerCase().replace(/s$/, '');
  const re = new RegExp(`(^|[^a-z0-9])${escapeRegex(base)}s?(?![a-z0-9])`, 'gi');
  const lower = text;
  let m;
  let positive = false;
  let any = false;
  while ((m = re.exec(lower))) {
    any = true;
    const before = lower.slice(Math.max(0, m.index - 50), m.index + (m[1] ? m[1].length : 0));
    if (!AWAY_BEFORE.test(before)) positive = true;
  }
  return { any, positive };
}

/**
 * Technology names this decision CHOSE: capitalised words after the first title word (PostgreSQL, Unleash...)
 * and words like "monorepo"/"monolith", minus anything the decision rejected.
 */
function chosenTerms(d) {
  const rejected = new Set(d.alternatives.flatMap((a) => a.option.toLowerCase().split(/\W+/)));
  return d.name
    .split(/[^A-Za-z0-9+#.-]+/)
    .filter(Boolean)
    .filter((w, i) => (i > 0 && /^[A-Z]/.test(w)) || /(repo|lith)$/i.test(w))
    .map((w) => w.toLowerCase())
    .filter((w) => w.length >= 4 && !rejected.has(w));
}

/**
 * Compare free text with the recorded decisions.
 * @param {string} text         proposal text (title + body)
 * @param {object[]} decisions  parsed decisions (see parseDecisionPage)
 * @param {object} [opts]       { referencedIds: Set<string> } decisions the text explicitly links to - these are
 *                              treated as "informed" and never raise a contradiction.
 * @returns {{verdict:'contradiction'|'related'|'none', headline:string, findings:object[]}}
 */
export function checkProposal(text, decisions, opts = {}) {
  const referenced = opts.referencedIds || new Set();
  const lower = String(text || '').toLowerCase();
  const tokens = tokenize(text);
  const findings = [];

  for (const d of decisions) {
    const titleTokens = new Set(tokenize(d.name));
    const bodyTokens = new Set(tokenize(`${d.decision} ${d.rationale} ${d.alternatives.map((a) => a.option).join(' ')}`));
    let score = 0;
    const shared = [];
    for (const t of tokens) {
      if (titleTokens.has(t)) {
        score += 2;
        shared.push(t);
      } else if (bodyTokens.has(t)) {
        score += 1;
        shared.push(t);
      }
    }

    const issues = [];
    if (!referenced.has(d.id)) {
      // 1) The text mentions an option this decision explicitly rejected.
      for (const alt of d.alternatives) {
        const m = mentions(lower, alt.option);
        if (m.positive) {
          issues.push({ type: 'rejected-alternative', term: alt.option, detail: alt.detail });
          score += 4;
        }
      }
      // 2) The text wants to drop/replace a technology the decision chose (a proper noun in its title).
      for (const w of chosenTerms(d)) {
        const re = new RegExp(`${REVERSAL_BEFORE.source}${escapeRegex(w)}`, 'i');
        if (re.test(lower)) {
          issues.push({ type: 'reverses', term: w, detail: `Proposes dropping or replacing "${w}", which this decision chose.` });
          score += 4;
          break;
        }
      }
    }
    if (referenced.has(d.id)) score += 5;

    // Relevance threshold: an issue, an explicit reference, or enough shared vocabulary.
    if (!issues.length && !referenced.has(d.id) && score < 4) continue;

    const superseded = d.status === 'Superseded';
    findings.push({
      decision: { id: d.id, title: d.title, name: d.name, status: d.status, date: d.date, url: d.url, supersededBy: d.supersededBy },
      relevance: score,
      explicitlyReferenced: referenced.has(d.id),
      sharedTerms: shared.slice(0, 6),
      issues,
      // Superseded decisions are history, not rules: their issues do not count as contradictions.
      conflict: issues.length > 0 && !superseded && d.status !== 'Rejected' && d.status !== 'Proposed',
      supersededNote: superseded ? `Superseded${d.supersededBy.length ? ` by "${d.supersededBy.map(displayTitle).join('", "')}"` : ''}; follow the newer decision.` : null,
    });
  }

  findings.sort((a, b) => Number(b.conflict) - Number(a.conflict) || b.relevance - a.relevance);
  const top = findings.slice(0, 6);
  const conflicts = top.filter((f) => f.conflict);
  let verdict = 'none';
  let headline = 'No recorded decisions look related to this text.';
  if (conflicts.length) {
    verdict = 'contradiction';
    headline = `CONTRADICTION WARNING: conflicts with ${conflicts.length} recorded decision${conflicts.length > 1 ? 's' : ''}: ${conflicts
      .map((c) => `"${c.decision.name}"`)
      .join(', ')}.`;
  } else if (top.length) {
    verdict = 'related';
    headline = `No conflicting decisions found. ${top.length} related decision${top.length > 1 ? 's' : ''} to read.`;
  }
  return { verdict, headline, findings: top, checkedDecisions: decisions.length };
}

/** Plain-language reason for each conflicting issue, used by both UIs. */
export function describeIssue(issue) {
  if (issue.type === 'rejected-alternative') return `Proposes "${issue.term}", which this decision explicitly rejected.`;
  if (issue.type === 'reverses') return issue.detail;
  return issue.detail || issue.type;
}

// ---------------------------------------------------------- record + supersede

function escapeHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function paragraphs(s) {
  return String(s || '')
    .split(/\n+/)
    .filter((p) => p.trim())
    .map((p) => `<p>${escapeHtml(p.trim())}</p>`)
    .join('');
}

/** Link to a page in the same space by title (stored as an ac:link macro). */
export function pageLinkStorage(title) {
  const t = escapeHtml(title).replace(/"/g, '&quot;');
  return `<ac:link><ri:page ri:content-title="${t}"/><ac:plain-text-link-body><![CDATA[${title}]]></ac:plain-text-link-body></ac:link>`;
}

/** Build the storage-format body for a new decision record. */
export function buildDecisionBody({ decision, context, rationale, alternatives, status = 'Accepted', date, supersedesTitle, decidedBy }) {
  const alts = String(alternatives || '')
    .split(/\n|;/)
    .map((a) => a.trim())
    .filter(Boolean);
  const altHtml = alts.length ? `<ul>${alts.map((a) => `<li>${escapeHtml(a)}</li>`).join('')}</ul>` : '<p>Not provided.</p>';
  return (
    `<h2>Decision</h2>${paragraphs(decision)}` +
    `<h2>Context</h2>${paragraphs(context || 'Not provided.')}` +
    `<h2>Rationale</h2>${paragraphs(rationale || 'Not provided.')}` +
    `<h2>Alternatives considered</h2>${altHtml}` +
    `<p><strong>Status:</strong> ${escapeHtml(status)}</p>` +
    `<p><strong>Date:</strong> ${escapeHtml(date)}</p>` +
    (String(decidedBy || '').trim() ? `<p><strong>Decided by:</strong> ${escapeHtml(String(decidedBy).trim())}</p>` : '') +
    (supersedesTitle ? `<p><strong>Supersedes:</strong> ${pageLinkStorage(supersedesTitle)}</p>` : '') +
    `<p><em>Recorded by Decision Memory.</em></p>`
  );
}

/** Find the decision a user means by page id, exact title, or (unique) partial title. */
export function findDecisionRef(decisions, ref) {
  const r = String(ref || '').trim().toLowerCase();
  if (!r) return null;
  const exact = decisions.find((d) => d.id === r || d.title.toLowerCase() === r || d.name.toLowerCase() === r);
  if (exact) return exact;
  const partial = decisions.filter((d) => d.title.toLowerCase().includes(r));
  return partial.length === 1 ? partial[0] : null;
}

/** Rewrite an existing decision page body so it reads Status: Superseded + "Superseded by" link. */
export function markSupersededStorage(html, newTitle) {
  let out = String(html || '');
  const statusRe = /(<strong>\s*Status\s*:?\s*<\/strong>\s*:?\s*)(.*?)(<\/p>)/is;
  out = statusRe.test(out)
    ? out.replace(statusRe, '$1Superseded$3')
    : `${out}<p><strong>Status:</strong> Superseded</p>`;
  if (!/<strong>\s*Superseded by/i.test(out)) {
    out += `<p><strong>Superseded by:</strong> ${pageLinkStorage(newTitle)}</p>`;
  }
  return out;
}
