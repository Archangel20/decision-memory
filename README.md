# Decision Memory (Atlassian Forge, Codegeist 2026)

**Your team's decisions, remembered.**

Decision Memory is a Forge app for Jira and Confluence. It remembers the decisions your team has recorded (Confluence pages labelled `decision`) and warns you when a new ticket or proposal contradicts one.

- **Rovo agent** ("Decision Memory"): answers "why did we decide X?" and "has this been done before?" with cited Jira and Confluence sources, flags proposals that contradict recorded decisions, and records new decisions as Confluence pages labelled `decision`.
- **Rovo MCP** (`rovo:mcp`): exposes the two read actions (search decisions, find recorded decisions) to MCP clients.
- **Confluence dashboard** (`confluence:globalPage`, UI Kit): lists every decision page with status, date and supersedes link, with search and a status filter. A second tab, "Check a proposal", runs the deterministic contradiction check without Rovo.
- **Jira issue panel** ("Related decisions", `jira:issuePanel`): checks the open issue against recorded decisions (try DM-6).
- **Supersedes**: `record-decision` accepts `supersedes` (page id or title) to mark the old decision as Superseded and link both pages.

Shared logic: `src/lib/logic.js` (pure), `src/lib/store.js` (uses a client object), `src/resolver.js`.

- App id: `ari:cloud:ecosystem::app/63d775a3-33cd-4da9-be3a-5c921f57922e`
- Demo site: a Codegeist 2026 developer site with Rovo enabled (Jira + Confluence)
- Judges can install the app with the install link in `submission/judge-install-link.txt`.
- Demo video: https://youtu.be/a6oA7_MSeQQ

## Develop and deploy

```
npm install
forge deploy -e development --non-interactive
# after a scope change: forge install --upgrade ...
```

## Demo data and checks

- `python3 scripts/seed.py` seeds Confluence space ENG and Jira project DM (idempotent; needs `SITE`, `FORGE_EMAIL` and `FORGE_API_TOKEN` environment variables).
- `node scripts/live-check.mjs` and `node scripts/supersede-check.mjs` run the logic against a live site.
- `npm test` runs unit tests.

## Submission materials

`submission/` holds the Devpost story, judge install link, built-with list, video script and checklist.

## Roadmap (planned, not built)

- Teamwork Graph integration (needs early access program enrolment)
- Bitbucket pull request checks
- `rovo:skill` for the contradiction-check playbook
- Automatic suggestions to record a decision
