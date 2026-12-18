/**
 * Resolver behind the Decision Memory UI (Confluence dashboard + Jira issue panel).
 * It is a thin layer over src/lib/store.js - the same logic the Rovo actions use - so the contradiction check
 * can be tested without Rovo.
 */
import Resolver from '@forge/resolver';
import { createForgeClient } from './lib/forgeClient.js';
import { listDecisions, checkProposalText, decisionsForIssue, recordDecisionPage } from './lib/store.js';

const resolver = new Resolver();

const APP_ID = '63d775a3-33cd-4da9-be3a-5c921f57922e';

/** Link to the Confluence dashboard (used by the Jira panel). Null when the site or environment is unknown. */
function dashboardUrl(context) {
  const site = context?.siteUrl;
  const env = context?.environmentId;
  return site && env ? `${String(site).replace(/\/$/, '')}/wiki/apps/${APP_ID}/${env}/decision-memory` : null;
}

/** All recorded decisions (the UI filters client-side with the shared filterDecisions helper). */
resolver.define('listDecisions', async () => {
  const decisions = await listDecisions(createForgeClient());
  // Keep the payload small: the UI does not need the full context text of every decision.
  return { decisions: decisions.map((d) => ({ ...d, context: d.context.slice(0, 600) })) };
});

/** "Check a proposal" box: payload { text } */
resolver.define('checkProposal', async ({ payload }) => {
  const text = String(payload?.text || '').trim();
  if (text.length < 8) return { error: 'Describe the proposal in a sentence or two.' };
  return checkProposalText(createForgeClient(), text.slice(0, 4000));
});

/** Jira issue panel: related decisions for the current issue. payload { issueKey } (falls back to context). */
resolver.define('issueDecisions', async ({ payload, context }) => {
  const key = payload?.issueKey || context?.extension?.issue?.key;
  if (!key) return { error: 'No issue in context.' };
  const started = Date.now();
  console.log(`issueDecisions start ${key}`);
  try {
    const out = await decisionsForIssue(createForgeClient(), key);
    out.dashboardUrl = dashboardUrl(context);
    console.log(`issueDecisions ok ${key} verdict=${out.verdict} in ${Date.now() - started}ms`);
    return out;
  } catch (e) {
    // Log, then rethrow: Forge's "user must grant access" flow depends on the original error reaching the
    // platform. The panel shows the rejected invoke as an error message with a Retry button.
    console.error(`issueDecisions failed ${key}: ${e?.name || ''} ${e?.message || e}`);
    throw e;
  }
});

/** Optional: record a decision from the dashboard form. */
resolver.define('recordDecision', async ({ payload }) => recordDecisionPage(createForgeClient(), payload));

export const handler = resolver.getDefinitions();
