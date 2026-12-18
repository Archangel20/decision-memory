/**
 * UI Kit pieces shared by the dashboard (Confluence) and the issue panel (Jira).
 * Only components exported by @forge/react may be used (no div/span/etc).
 *
 * Copy conventions used everywhere: "decision" (not ADR), sentence case headings, one clear next step per warning.
 */
import React from 'react';
import { Lozenge, Link, Stack, Text, Inline, SectionMessage, Strong, Heading, Button, Em } from '@forge/react';
import { describeIssue } from '../lib/logic.js';

/** Colour a status Lozenge. */
export function StatusLozenge({ status }) {
  const appearance =
    { Accepted: 'success', Proposed: 'inprogress', Superseded: 'removed', Deprecated: 'moved', Rejected: 'removed' }[status] ||
    'default';
  return <Lozenge appearance={appearance}>{status}</Lozenge>;
}

/** Link that opens in a new tab. */
export function DecisionLink({ decision, children }) {
  const label = children || decision.name || decision.title;
  return decision.url ? (
    <Link href={decision.url} openNewTab>
      {label}
    </Link>
  ) : (
    <Text>{label}</Text>
  );
}

/** "Accepted | 2025-04-18 | decided by API Guild" metadata line used under a decision title. */
function DecisionMeta({ decision }) {
  const owner = decision.decidedBy ? decision.decidedBy.replace(/\s*\(.*\)\s*$/, '') : '';
  return (
    <Inline space="space.100" alignBlock="center">
      <StatusLozenge status={decision.status} />
      {decision.date ? <Text>{decision.date}</Text> : null}
      {owner ? <Text>Decided by {owner}</Text> : null}
    </Inline>
  );
}

/**
 * One conflicting decision: why it conflicts, a "View decision" link and suggested next steps.
 * `onRecordSuperseding` (dashboard) opens the record form; otherwise `dashboardUrl` (Jira) links to it.
 */
function ConflictCard({ finding, onRecordSuperseding, dashboardUrl }) {
  const d = finding.decision;
  const owner = d.decidedBy ? d.decidedBy.replace(/\s*\(.*\)\s*$/, '') : 'the decision owner';
  return (
    <SectionMessage appearance="warning" title={`Conflicts with: ${d.name}`}>
      <Stack space="space.150">
        <DecisionMeta decision={d} />
        {finding.issues.map((i, n) => (
          <Text key={n}>{describeIssue(i)}</Text>
        ))}
        <Text>
          <Strong>Suggested next step: </Strong>
          discuss this with {owner}. If the situation has genuinely changed, record a superseding decision so the history stays honest.
        </Text>
        <Inline space="space.200" alignBlock="center">
          <DecisionLink decision={d}>View decision</DecisionLink>
          {onRecordSuperseding ? (
            <Button appearance="primary" onClick={() => onRecordSuperseding(d)}>Record a superseding decision</Button>
          ) : dashboardUrl ? (
            <Link href={dashboardUrl} openNewTab>Record a superseding decision</Link>
          ) : null}
        </Inline>
      </Stack>
    </SectionMessage>
  );
}

/** A related (non-conflicting) decision: one compact block. */
function RelatedItem({ finding }) {
  const d = finding.decision;
  return (
    <Stack space="space.050">
      <Inline space="space.100" alignBlock="center">
        <StatusLozenge status={d.status} />
        <DecisionLink decision={d} />
        {d.date ? <Text>{d.date}</Text> : null}
      </Inline>
      {finding.explicitlyReferenced ? <Text><Em>This item links to the decision.</Em></Text> : null}
      {finding.supersededNote ? <Text><Em>{finding.supersededNote}</Em></Text> : null}
    </Stack>
  );
}

/** Renders the result of checkProposal / issueDecisions: a verdict banner, conflict cards, then related decisions. */
export function CheckResult({ result, onRecordSuperseding, dashboardUrl, subject = 'This text' }) {
  if (!result) return null;
  if (result.error) {
    return (
      <SectionMessage appearance="error" title="Could not check against past decisions">
        <Text>{result.error}</Text>
      </SectionMessage>
    );
  }
  const conflicts = result.findings.filter((f) => f.conflict);
  const related = result.findings.filter((f) => !f.conflict);
  const n = result.checkedDecisions;
  return (
    <Stack space="space.200">
      {conflicts.length ? (
        <Stack space="space.150">
          <Heading as="h3">
            {conflicts.length === 1 ? 'Possible conflict with a past decision' : `Possible conflicts with ${conflicts.length} past decisions`}
          </Heading>
          {conflicts.map((f) => (
            <ConflictCard key={f.decision.id} finding={f} onRecordSuperseding={onRecordSuperseding} dashboardUrl={dashboardUrl} />
          ))}
        </Stack>
      ) : (
        <SectionMessage appearance={related.length ? 'information' : 'confirmation'} title={related.length ? 'No conflicts found' : 'Nothing related found'}>
          <Text>
            {related.length
              ? `${subject} does not contradict any recorded decision. ${related.length === 1 ? 'One decision is' : `${related.length} decisions are`} worth reading first.`
              : `${subject} does not match any recorded decision, so there is nothing to conflict with.`}
          </Text>
        </SectionMessage>
      )}
      {related.length ? (
        <Stack space="space.100">
          <Heading as="h3">Related decisions</Heading>
          {related.map((f) => (
            <RelatedItem key={f.decision.id} finding={f} />
          ))}
        </Stack>
      ) : null}
      <Text>
        <Em>Checked against {n} recorded decision{n === 1 ? '' : 's'} using keywords and rejected alternatives. The Rovo agent adds semantic judgement.</Em>
      </Text>
    </Stack>
  );
}
