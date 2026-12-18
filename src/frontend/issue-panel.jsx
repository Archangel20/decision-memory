/**
 * Jira issue panel / issue context: decisions related to the current issue, plus a contradiction warning when the
 * issue proposes something a recorded decision rejected.
 *
 * Never spins forever: every wait has a timeout and ends in a visible error message with a Retry button.
 */
import React, { useCallback, useEffect, useState } from 'react';
import ForgeReconciler, { Button, Link, Spinner, Stack, Text, useProductContext } from '@forge/react';
import { invoke, view } from '@forge/bridge';
import { CheckResult } from './shared.jsx';

const CONTEXT_TIMEOUT_MS = 8000; // waiting for Jira to hand us the issue key
const FETCH_TIMEOUT_MS = 22000; // resolver call (Forge itself cuts functions off at 25s)

/** Reject if the promise does not settle in time, so the UI can show an error instead of a spinner. */
function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

function Panel() {
  const context = useProductContext();
  const [issueKey, setIssueKey] = useState(null);
  const [result, setResult] = useState(null);
  const [attempt, setAttempt] = useState(0);

  // Issue key: prefer the hook; if it has not arrived after a moment, ask the bridge directly.
  const hookKey = context?.extension?.issue?.key;
  useEffect(() => {
    if (hookKey) {
      setIssueKey(hookKey);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      view
        .getContext()
        .then((c) => {
          const key = c?.extension?.issue?.key;
          if (cancelled) return;
          if (key) setIssueKey(key);
          else setResult({ error: 'Jira did not tell the app which issue this panel is on. Reload the issue and try again.' });
        })
        .catch((e) => !cancelled && setResult({ error: `Could not read the issue context: ${String(e?.message || e)}` }));
    }, 1500);
    const hard = setTimeout(() => {
      if (!cancelled) setResult((r) => r || { error: 'Timed out waiting for the issue context. Reload the issue and try again.' });
    }, CONTEXT_TIMEOUT_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(hard);
    };
  }, [hookKey]);

  useEffect(() => {
    if (!issueKey) return undefined;
    let cancelled = false;
    setResult(null);
    withTimeout(invoke('issueDecisions', { issueKey }), FETCH_TIMEOUT_MS, 'The decision lookup took too long (over 20 seconds).')
      .then((r) => !cancelled && setResult(r || { error: 'The lookup returned nothing.' }))
      .catch((e) => !cancelled && setResult({ error: `Lookup failed: ${String(e?.message || e)}` }));
    return () => {
      cancelled = true;
    };
  }, [issueKey, attempt]);

  if (!result) return <Spinner label="Looking up related decisions..." />;
  return (
    <Stack space="space.150">
      <CheckResult result={result} dashboardUrl={result.dashboardUrl} subject="This issue" />
      {result.error ? (
        <Button onClick={() => { setResult(null); if (issueKey) setAttempt((n) => n + 1); else window.location.reload(); }}>Retry</Button>
      ) : (
        result.dashboardUrl ? <Link href={result.dashboardUrl} openNewTab>Open the Decision Memory dashboard</Link> : null
      )}
    </Stack>
  );
}

ForgeReconciler.render(<Panel />);
