/**
 * Decision Memory dashboard (Confluence global page).
 *  - "Decisions": every page labelled "decision" (status, date, supersedes, link) with search + status filter
 *  - "Check a proposal": runs the contradiction check without needing Rovo
 *  - "Record a decision": creates a decision page, optionally superseding an earlier one
 * Data is loaded once at the top and shared by the tabs, so switching tabs is instant.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import ForgeReconciler, {
  Box, Button, DynamicTable, EmptyState, Heading, Inline, Label, Select, Spinner, Stack, Tab, TabList, TabPanel, Tabs,
  Text, Textfield, TextArea, SectionMessage, Link, Strong,
} from '@forge/react';
import { invoke } from '@forge/bridge';
import { filterDecisions, STATUSES } from '../lib/logic.js';
import { StatusLozenge, DecisionLink, CheckResult } from './shared.jsx';

const STATUS_OPTIONS = [{ label: 'All statuses', value: '' }, ...STATUSES.map((s) => ({ label: s, value: s }))];
const NO_SUPERSEDE = { label: 'None (this is a new decision)', value: '' };
const TAB = { decisions: 0, check: 1, record: 2 };

const head = {
  cells: ['Decision', 'Status', 'Date', 'History'].map((content) => ({ key: content, content })),
};

const short = (t) => t.replace(/^Decision:\s*/i, '');

/** Table row for one decision. */
function toRow(d) {
  const history = [
    d.supersedes.length ? `Replaces ${d.supersedes.map(short).join(', ')}` : '',
    d.supersededBy.length ? `Replaced by ${d.supersededBy.map(short).join(', ')}` : '',
  ].filter(Boolean);
  return {
    key: d.id,
    cells: [
      { key: 'name', content: <DecisionLink decision={d} /> },
      { key: 'status', content: <StatusLozenge status={d.status} /> },
      { key: 'date', content: <Text>{d.date || ''}</Text> },
      { key: 'history', content: <Text>{history.join('. ') || '-'}</Text> },
    ],
  };
}

/** One-line summary: "8 decisions: 7 accepted, 1 superseded". */
function summary(decisions) {
  const counts = {};
  decisions.forEach((d) => { counts[d.status] = (counts[d.status] || 0) + 1; });
  const parts = Object.entries(counts).map(([s, n]) => `${n} ${s.toLowerCase()}`);
  return `${decisions.length} decision${decisions.length === 1 ? '' : 's'}${parts.length ? `: ${parts.join(', ')}` : ''}`;
}

function DecisionList({ decisions, onRecord }) {
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState(STATUS_OPTIONS[0]);
  const filtered = useMemo(() => filterDecisions(decisions, { query, status: status.value }), [decisions, query, status]);
  const rows = useMemo(() => filtered.map(toRow), [filtered]);
  const filtering = query.trim() || status.value;

  if (!decisions.length) {
    return (
      <EmptyState
        header="No decisions recorded yet"
        description='Decision Memory lists every Confluence page labelled "decision". Record your first one to start building your team memory.'
        primaryAction={<Button appearance="primary" onClick={onRecord}>Record a decision</Button>}
      />
    );
  }
  return (
    <Stack space="space.200">
      <Inline space="space.200" alignBlock="end">
        <Stack>
          <Textfield
            name="query"
            placeholder="Search by keyword, e.g. postgres, graphql, flags"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </Stack>
        <Stack>
          <Select options={STATUS_OPTIONS} value={status} onChange={setStatus} />
        </Stack>
      </Inline>
      <Text>{filtering ? `Showing ${rows.length} of ${decisions.length} decisions` : summary(decisions)}</Text>
      <DynamicTable
        head={head}
        rows={rows}
        rowsPerPage={15}
        emptyView={
          <EmptyState header="No decisions match" description="Try a different keyword or set the status filter back to All statuses." />
        }
      />
    </Stack>
  );
}

const EXAMPLES = [
  { label: 'GraphQL gateway', text: 'Introduce a GraphQL gateway for the mobile app' },
  { label: 'MongoDB analytics store', text: 'Use MongoDB for the new analytics event store' },
  { label: 'LaunchDarkly flags', text: 'Create new feature flags in LaunchDarkly' },
];

function ProposalChecker({ onRecordSuperseding }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  const run = async (value) => {
    setBusy(true);
    setResult(null);
    try {
      setResult(await invoke('checkProposal', { text: value }));
    } catch (e) {
      setResult({ error: String(e?.message || e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.200">
      <Text>
        Paste a proposal, ticket or design idea. Decision Memory compares it with every recorded decision and warns you
        before work starts on something the team has already ruled out.
      </Text>
      <TextArea
        name="proposal"
        placeholder="e.g. We should introduce a GraphQL gateway for the mobile app"
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Inline space="space.100" alignBlock="center">
        <Button appearance="primary" isDisabled={busy || text.trim().length < 8} onClick={() => run(text)}>
          {busy ? 'Checking...' : 'Check proposal'}
        </Button>
        <Text>Or try an example:</Text>
        {EXAMPLES.map((ex) => (
          <Button key={ex.label} onClick={() => { setText(ex.text); run(ex.text); }}>{ex.label}</Button>
        ))}
      </Inline>
      {busy ? <Spinner label="Checking against recorded decisions" /> : <CheckResult result={result} onRecordSuperseding={onRecordSuperseding} subject="This proposal" />}
    </Stack>
  );
}

function Field({ label, children }) {
  return (
    <Stack space="space.050">
      <Label labelFor="">{label}</Label>
      {children}
    </Stack>
  );
}

function RecordForm({ decisions, supersedeTarget, onRecorded }) {
  const empty = { title: '', decision: '', context: '', rationale: '', alternatives: '', decidedBy: '' };
  const [form, setForm] = useState(empty);
  const [supersedes, setSupersedes] = useState(NO_SUPERSEDE);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState(null);

  // Arriving from a conflict card: preselect the decision being replaced.
  useEffect(() => {
    if (supersedeTarget) setSupersedes({ label: short(supersedeTarget.title), value: supersedeTarget.id });
  }, [supersedeTarget]);

  const options = useMemo(
    () => [NO_SUPERSEDE, ...decisions.filter((d) => d.status !== 'Superseded').map((d) => ({ label: short(d.title), value: d.id }))],
    [decisions]
  );
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const ready = form.title.trim().length > 3 && form.decision.trim().length > 7;

  const submit = async () => {
    setBusy(true);
    setOutcome(null);
    try {
      const r = await invoke('recordDecision', { ...form, supersedes: supersedes.value });
      setOutcome(r);
      if (r && r.created) {
        setForm(empty);
        setSupersedes(NO_SUPERSEDE);
        onRecorded();
      }
    } catch (e) {
      setOutcome({ error: String(e?.message || e) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack space="space.200">
      <Text>Capture what was decided, why, and what you ruled out. It becomes a Confluence page the whole team (and the Rovo agent) can find.</Text>
      {supersedeTarget && supersedes.value === supersedeTarget.id ? (
        <SectionMessage appearance="information" title="Replacing an earlier decision">
          <Text>"{short(supersedeTarget.title)}" will be marked Superseded and linked to your new decision.</Text>
        </SectionMessage>
      ) : null}
      <Field label="Title *"><Textfield name="title" placeholder="e.g. Adopt GraphQL for the mobile BFF" value={form.title} onChange={set('title')} /></Field>
      <Field label="Decision *"><TextArea name="decision" placeholder="What did we decide?" value={form.decision} onChange={set('decision')} /></Field>
      <Field label="Context"><TextArea name="context" placeholder="What problem or situation led to this?" value={form.context} onChange={set('context')} /></Field>
      <Field label="Rationale"><TextArea name="rationale" placeholder="Why this option?" value={form.rationale} onChange={set('rationale')} /></Field>
      <Field label="Alternatives considered"><TextArea name="alternatives" placeholder="One per line, e.g. REST with BFF: rejected, more endpoints to maintain" value={form.alternatives} onChange={set('alternatives')} /></Field>
      <Field label="Decided by"><Textfield name="decidedBy" placeholder="Person or group" value={form.decidedBy} onChange={set('decidedBy')} /></Field>
      <Field label="Replaces an earlier decision?"><Select options={options} value={supersedes} onChange={setSupersedes} /></Field>
      <Inline space="space.100" alignBlock="center">
        <Button appearance="primary" isDisabled={busy || !ready} onClick={submit}>{busy ? 'Recording...' : 'Record decision'}</Button>
        {busy ? <Spinner size="small" /> : null}
      </Inline>
      {outcome?.error ? <SectionMessage appearance="error" title="Could not record the decision"><Text>{outcome.error}</Text></SectionMessage> : null}
      {outcome?.created ? (
        <SectionMessage appearance="success" title="Decision recorded">
          <Stack space="space.100">
            <Text>
              <Strong>{outcome.title}</Strong> was saved{outcome.supersededDecision ? ` and "${short(outcome.supersededDecision.title)}" is now marked Superseded` : ''}.
            </Text>
            {outcome.url ? <Link href={outcome.url} openNewTab>Open the new decision page</Link> : null}
            {outcome.warning ? <Text>{outcome.warning}</Text> : null}
          </Stack>
        </SectionMessage>
      ) : null}
    </Stack>
  );
}

function App() {
  const [decisions, setDecisions] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState(TAB.decisions);
  const [supersedeTarget, setSupersedeTarget] = useState(null);

  const load = useCallback(() => {
    invoke('listDecisions')
      .then((r) => { setDecisions(r.decisions); setError(null); })
      .catch((e) => setError(String(e?.message || e)));
  }, []);
  useEffect(load, [load]);

  const goRecord = (target) => { setSupersedeTarget(target || null); setTab(TAB.record); };

  return (
    <Stack space="space.250">
      <Stack space="space.100">
        <Heading as="h1">Decision Memory</Heading>
        <Text>Your team's institutional memory. Find out why something was decided, check new ideas against past decisions, and record new ones.</Text>
      </Stack>
      <Tabs id="dm-tabs" selected={tab} onChange={setTab}>
        <TabList>
          <Tab>Decisions</Tab>
          <Tab>Check a proposal</Tab>
          <Tab>Record a decision</Tab>
        </TabList>
        <TabPanel>
          <Box paddingBlock="space.200">
            {error ? (
              <SectionMessage appearance="error" title="Could not load decisions">
                <Stack space="space.100"><Text>{error}</Text><Button onClick={() => { setError(null); load(); }}>Try again</Button></Stack>
              </SectionMessage>
            ) : !decisions ? <Spinner label="Loading decisions" /> : <DecisionList decisions={decisions} onRecord={() => goRecord(null)} />}
          </Box>
        </TabPanel>
        <TabPanel><Box paddingBlock="space.200"><ProposalChecker onRecordSuperseding={goRecord} /></Box></TabPanel>
        <TabPanel><Box paddingBlock="space.200"><RecordForm decisions={decisions || []} supersedeTarget={supersedeTarget} onRecorded={load} /></Box></TabPanel>
      </Tabs>
    </Stack>
  );
}

ForgeReconciler.render(<App />);
