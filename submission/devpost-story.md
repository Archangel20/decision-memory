## Inspiration

Every team has lived this moment. Someone proposes "let's move to GraphQL" or "let's use MongoDB for this". Half the room remembers that you looked at it a year ago and said no. Nobody can say why, or where it was written down. The reasoning is scattered across Confluence pages, Jira comments and the heads of people who may have left.

We call this decision amnesia. It makes teams repeat old debates, quietly reverse past choices, and onboard new people slowly. We wanted a teammate who remembers every decision, can show the source, and speaks up before work starts on something the team already ruled out.

## What it does

**Decision Memory** turns Confluence and Jira into a searchable memory of why your team decided things.

- **Rovo agent.** Ask "Why did we choose PostgreSQL?" or "Have we tried feature flags before?". The agent searches recorded decisions first, then wider Confluence and Jira content. It answers with a short answer, the rationale, the alternatives and linked sources. It is told to cite every claim and to say plainly when nothing is found.
- **Contradiction check.** Describe a proposal and the agent compares it with recorded decisions. If it conflicts with, reverses, or ignores one, the agent warns you and links the original decision.
- **Record decisions.** Decisions are Confluence pages labelled `decision`, with status, date, rationale and alternatives considered. You can record one through the agent or the dashboard. If a new decision replaces an old one, the old page is marked **Superseded** and linked both ways.
- **Confluence dashboard.** A global page that lists every decision with a status lozenge, date and history. It has search and a status filter, a "Check a proposal" tab, and a "Record a decision" form.
- **Jira issue panel.** Open a Jira issue and a "Related decisions" panel shows the recorded decisions that matter for it. If the issue contradicts a past decision, you see a warning with a "View decision" link and a suggested next step: discuss it with the owner, or record a superseding decision.
- **Atlassian MCP.** The two read actions are also exposed through a `rovo:mcp` module, so any MCP-compatible AI tool can ask your Atlassian site "what did we decide about X?".

The contradiction check in the dashboard and the Jira panel is deterministic. It uses keywords, the rejected alternatives written in each decision, and supersession links. It does not need an LLM, so it is fast and predictable. The Rovo agent adds semantic judgement on top.

## How we built it

Decision Memory is a **Forge** app that runs entirely on Atlassian's platform. Nothing is sent to an outside service.

- **Rovo agent** (`rovo:agent`) with a prompt that enforces grounding and citations, and three **Rovo actions**: `search-decision-memory`, `find-recorded-decisions` and `record-decision`.
- **Rovo MCP** (`rovo:mcp`) exposing the two read actions as MCP tools.
- **Confluence REST API** (CQL search, page create and update, labels) and **Jira REST API** (issue search), called as the current user with `asUser()`. The app asks only for the scopes it needs: `search:confluence`, `read:confluence-content.summary`, `read:confluence-space.summary`, `write:confluence-content` and `read:jira-work`.
- **Forge UI Kit** (React) for the Confluence global page (`confluence:globalPage`) and the Jira surfaces (`jira:issuePanel` and `jira:issueContext`), with a Forge resolver as the backend.
- One shared, pure JavaScript logic module (parsing decision pages, contradiction check, building decision pages) that the agent actions, the dashboard and the Jira panel all use. It has unit tests, and we also ran it against a live Atlassian site with demo data.

## Challenges we ran into

- **Making "contradiction" reliable.** Free-text matching is noisy. We settled on decisions that record their rejected alternatives and supersession links, so a warning can say exactly why it fired.
- **Cross-product calls.** The Jira panel reads Confluence decisions. This works because the app is installed in both products, and we had to handle the case where the user has no access.
- **A Jira panel that spun forever.** It was a good lesson in defensive UI. We added timeouts, a clear error message with a Retry button, and a second Jira surface in the issue context column.
- **Rovo timing.** Rovo was not yet active on our test site while we built. We tested the actions, the logic and the UI directly. The agent chat itself is the part we could only verify once Rovo became available.

## Accomplishments that we're proud of

- A real "aha": type a proposal, and the app tells you the team already decided against it, shows you the decision, and tells you what to do next.
- One logic core shared by the agent, the dashboard and Jira, so every surface gives the same answer.
- Decision history stays honest: superseded decisions are never deleted, they are linked.
- It is built on Forge only, with minimal scopes and no external egress.

## What we learned

- Teams do not need another place to write things down. They need the existing places to be remembered and checked.
- A small amount of structure (status, rationale, alternatives) makes search and contradiction checks far more useful than raw full-text search.
- Rovo agents are strongest when the actions return links and the prompt demands citations.
- Forge UI Kit makes it quick to ship a consistent Atlassian look across Confluence and Jira.

## What's next

- **Teamwork Graph.** We plan to use the Teamwork Graph to connect decisions to the people, issues, pages and code around them. This is planned and depends on getting access to the Teamwork Graph early access program. It is not part of this submission.
- **Bitbucket pull requests.** Check pull requests against recorded decisions and comment when a change conflicts with one.
- **Rovo skill.** Package the decision check as a `rovo:skill` so other agents can use it.
- **Marketplace.** Publish Decision Memory on the Atlassian Marketplace. (A listing has not been submitted yet.)
- Automatic suggestions to record a decision when a Confluence page or Jira discussion looks like one.
