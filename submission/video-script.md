# Decision Memory: demo video script

**Target length: 4:20 (hard limit 4:30).** Contest limit is under 5 minutes, and judges may stop at 3:00, so the best material is in the first 3 minutes.
**Narration: about 520 words at a calm pace (about 125 words per minute).**
**Rules:** upload to YouTube as Public. No third-party logos in the footage beyond Atlassian's own product UI. No music, or only music you own or royalty-free music you have the licence for.

## Before you record

- Rovo must be enabled on the site (expected around Dec 5, 2026). Scene 5 cannot be recorded before then.
- Use the production install on a clean demo site. Run `python3 scripts/seed.py` for the demo data (space ENG, Jira project DM). DM-6 is the GraphQL proposal that contradicts the REST decision.
- Browser at 1920x1080, zoom 110%, close other tabs and notifications.
- Open these tabs first: the Confluence dashboard, Jira DM-6, the Rovo chat, and a terminal or MCP client for scene 6.
- Record in one take per scene, then trim. Narrate in a quiet room.

---

## Scene 1: The problem (0:00 to 0:25)

**On screen:** Title card "Decision Memory". Then a quick scroll through the ENG space: ADR index, meeting notes, a long Jira comment thread.

**Narration:**
"Every team makes important decisions. We choose a database. We reject a technology. Six months later, someone proposes it again, and nobody remembers why we said no. The answer is buried in pages, comments and old chats. This is decision amnesia, and it wastes a lot of time. Decision Memory fixes it."

## Scene 2: The dashboard (0:25 to 1:05)

**On screen:** Confluence, Apps menu, open Decision Memory. Show the Decisions tab: the summary line, the status lozenges, the dates. Type "postgres" in the search box. Clear it. Set the status filter to Superseded and show the LaunchDarkly decision with its "Replaced by" note. Click a decision title to open its Confluence page.

**Narration:**
"This is the Decision Memory dashboard, inside Confluence. Every decision is a normal Confluence page with a label. Here you can see its status, its date, and its history. I can search by keyword. I can filter by status. This old decision about LaunchDarkly was replaced, and the dashboard shows what replaced it. Nothing is deleted. The history stays honest."

## Scene 3: The contradiction warning in Jira (1:05 to 1:50)

**On screen:** Jira issue DM-6, "Introduce a GraphQL gateway for the mobile app". In the right-hand column, show the "Related decisions" panel. Zoom on the warning card: "Conflicts with: Decision: REST, not GraphQL", the status lozenge, the reason, the suggested next step. Click "View decision" to open the Confluence page in a new tab, then return.

**Narration:**
"Now the important part. Here is a Jira ticket. Someone wants to introduce a GraphQL gateway. Without opening Confluence, the Related decisions panel already warns us. This conflicts with a decision the team made last year: use REST, not GraphQL. We see who decided, when, and why this ticket conflicts. We can open the original decision with one click. And the panel suggests what to do next: discuss it with the owner, or record a superseding decision."

## Scene 4: Record a superseding decision (1:50 to 2:25)

**On screen:** In the Jira panel click "Record a superseding decision" (opens the dashboard), then click the Record a decision tab. Fill in a title ("Adopt GraphQL for the mobile gateway"), the decision, a rationale, and "Replaces an earlier decision" set to the REST decision. Click Record decision. Show the success message, open the new page, then show the old REST decision now marked Superseded with a link to the new one.

**Narration:**
"Maybe the team really should change its mind. That is fine, as long as it is written down. I record a new decision, with the reason, and choose the decision it replaces. Decision Memory creates the page, marks the old one as Superseded, and links them both ways. The next person will see the full story."

## Scene 5: The Rovo agent (2:25 to 3:10)

**On screen:** Rovo chat, select the Decision Memory agent. Ask 1: "Why did we choose PostgreSQL over MongoDB?" Show the answer with Short answer, Decision and rationale, Alternatives, and Sources links. Ask 2: "We want to use MongoDB for the analytics store. Any problem?" Show the CONTRADICTION WARNING reply with the linked decision. Click one citation to prove it opens the real page.

**Narration:**
"The same memory is available in Rovo chat. I ask, why did we choose PostgreSQL? The agent searches our recorded decisions first. It gives a short answer, the rationale, the alternatives we rejected, and links to the real sources. Now I ask about a new idea: using MongoDB. The agent warns me that this contradicts a recorded decision, and links it. Every claim has a citation, and if nothing is found, the agent says so. It does not make things up."

*Record this scene only after Rovo is active. If it is not ready, do not fake it: cut this scene and say in the submission text that the agent is built and tested through its actions.*

## Scene 6: The MCP endpoint (3:10 to 3:40)

**On screen:** Show the manifest `rovo:mcp` module with two tools. Then, in an MCP-compatible client connected to the app's MCP server, ask "What did we decide about feature flags?" and show the answer coming back with links. (Capture exactly the steps that work on the day, and keep this scene to what is really shown.)

**Narration:**
"Decision Memory also exposes an MCP server. The search and find-decisions tools are available to any MCP-compatible AI client. So your team's decisions are not locked in one chat window. Any AI tool you trust can ask your Atlassian site, what did we decide?"

## Scene 7: Bonus categories (3:40 to 4:05)

**On screen:** Simple text slide, three bullets appear one by one:
1. "Best Agents: rovo:agent + three rovo:action"
2. "Best app with Atlassian MCP: rovo:mcp"
3. "Built only on Forge: Jira + Confluence, minimal scopes, no external egress"
(Only add a "Marketplace" bullet if the listing has really been submitted by then.)

**Narration:**
"Under the hood, this is a Forge app. It has a Rovo agent with three actions, and a Rovo MCP module. It runs entirely on Atlassian's platform, uses minimal permissions, and sends no data outside Atlassian. On our roadmap are Teamwork Graph, Bitbucket pull request checks, and a Rovo skill."

## Scene 8: Closing (4:05 to 4:20)

**On screen:** Back to the dashboard, then the closing card: "Decision Memory. Never forget why you decided."

**Narration:**
"Decision Memory. Your team decided it once. Never debate it from zero again. Thank you for watching."

---

## Timing check

| Scene | Start | Length |
|---|---|---|
| 1 Problem | 0:00 | 0:25 |
| 2 Dashboard | 0:25 | 0:40 |
| 3 Jira warning | 1:05 | 0:45 |
| 4 Superseding | 1:50 | 0:35 |
| 5 Rovo agent | 2:25 | 0:45 |
| 6 MCP | 3:10 | 0:30 |
| 7 Bonus | 3:40 | 0:25 |
| 8 Closing | 4:05 | 0:15 |
| **Total** | | **4:20** |

If the cut runs long, shorten scene 2 and scene 6 first. Keep scenes 3 and 5 whole.
