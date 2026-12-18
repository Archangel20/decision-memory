# Submission checklist: Atlassian Codegeist 2026 (Decision Memory)

Facts below were taken from codegeist2026.devpost.com and its rules page. Re-check them before you submit, because organisers can change them.

## Key dates (times in Africa/Lagos, WAT, UTC+1; PT = Pacific Time)

| What | Date |
|---|---|
| Rovo expected to be enabled on our test site | about Dec 5, 2026 |
| **Submission deadline** | **Dec 22, 2026, 12:00 pm PST = Dec 22, 9:00 pm WAT (Lagos)** |
| Judging period | Jan 5, 2027 (1:00 pm PT) to Feb 3, 2027 (5:00 pm PT) |
| Winners announced | about Feb 15, 2027 (9:00 am PT) |

**Our internal plan:** finish by Dec 18 to leave four days of buffer. The app must keep working through the judging period (to Feb 3, 2027), so do not delete the production deployment or the install link.

## Category

**Apps for Software Teams.** (The three categories are Software Teams, Business Teams and Specialized Industries. Judging criteria have equal weight: Technological Implementation, Design, Potential Impact, Innovation/Idea, Presentation.)

## Bonus prizes to target ($1,500 each, 6 winners each)

| Bonus prize | Target? | Evidence to include |
|---|---|---|
| **Best Agents** | Yes | `rovo:agent` (decision-memory-agent) with three `action` modules in `manifest.yml`. Link the repo file. Show the Rovo chat scene (video scene 5). Needs Rovo live to record. |
| **Best app with Atlassian MCP** | Yes | `rovo:mcp` (decision-memory-mcp) with the tools `search-decision-memory` and `find-recorded-decisions`. Show video scene 6 with a real MCP client call. Optional: add an open-source `skill.md` to the repo describing how an AI client should use the tools. |
| **Best Teamwork Graph integration** | **No** | Not built. Do not claim it. Only target it if EAP access arrives and a real integration ships before the deadline. |
| **Best Marketplace published app** | Only if done in time | Needs a link to the live Marketplace listing, or to the Marketplace review ticket. See "Marketplace listing" below. Do not claim it until the ticket exists. |

## Before you submit: technical to-do

1. Confirm Rovo works on the site (about Dec 5) and test the agent chat end to end: why-question, contradiction check, record a decision (with and without `supersedes`). Fix prompt or actions if needed.
2. Test the MCP module with a real MCP-compatible client. Note exactly the steps that work, for the instructions.
3. Run `npm test` and `forge lint`.
4. Deploy to **production** (see next section). Install the production build on a clean demo site on both Jira and Confluence. Run `python3 scripts/seed.py` there for demo data.
5. Record the video (see `video-script.md`), upload to YouTube as **Public**.
6. Make the GitHub repo readable by judges (public is simplest) with a clear README.

## How to create the Forge install (sharing) link for judges

Judges need a link that installs the production app on their own site. A **development** build cannot be shared this way.

1. Deploy to production: `forge deploy -e production`. Production needs to be the version you want judges to see. If a scope or major change needs approval, expect a prompt.
2. Open the Developer console: https://developer.atlassian.com/console/myapps/ and select **Decision Memory**.
3. Go to **Distribution**, then **Distribution controls**, then **Edit**.
4. Choose **Sharing** (not "Within organization").
5. Fill in the app details the form asks for (app name, description, logo, and so on).
6. Select **Jira** and **Confluence**. The app needs both, and the judge must install it on both.
7. Save, then **copy the sharing link**.
8. Test the link in a different Atlassian account and site, as a site admin. Install on Jira first and then Confluence.
9. **Do not click "Generate new link" later.** It invalidates the old link, and the Devpost submission would break.

Notes:
- Installers must be **site admins** of the Atlassian site. Say this in the judges' instructions.
- Rovo agents and the Rovo chat need a site where Rovo is enabled. Say this in the instructions too.
- A Marketplace-submitted or licensed app cannot be shared through a link. If you also list on Marketplace, keep a **separate, unlicensed copy** of the app for judges.

## Text for the Devpost form

- **Project name:** Decision Memory.
- **Tagline:** Your team's decisions, remembered: ask why, check new ideas against old decisions, and get warned before you repeat a debate.
- **About the project:** paste `devpost-story.md`.
- **Built with:** paste `built-with.txt` (20 tags, limit is 25).
- **Video link:** YouTube URL (public, under 5 minutes).
- **Install link:** the Forge sharing link from the section above.
- **Repository link:** GitHub URL.
- **Testing instructions (draft):**
  1. Click the install link, choose your site, and install on Jira and Confluence (site admin required).
  2. Rovo must be enabled on the site for the agent chat.
  3. Open Confluence, Apps menu, Decision Memory. Create a few decisions or use the seed script `scripts/seed.py` described in the README.
  4. Open a Jira issue that proposes something a decision rejected. The "Related decisions" panel shows the warning.
  5. In Rovo chat, pick the Decision Memory agent and ask "Why did we choose PostgreSQL?".
- **How it meets the main technology requirement:** built on Forge. Uses `rovo:agent`, `rovo:action`, `rovo:mcp`, `confluence:globalPage`, `jira:issuePanel` and `jira:issueContext`, with Forge UI Kit and minimal scopes.

## Marketplace listing (only for the Marketplace bonus; optional)

1. In the Developer console, make sure the app's distribution status is **Sharing** (this is needed before listing).
2. Create or sign in to a Marketplace partner account: https://marketplace.atlassian.com/manage (needs a vendor/partner profile).
3. Create a new app listing and connect it to the Forge app. Add description, logo, screenshots, privacy policy and support contacts.
4. Pricing: a Forge app that requires more than one product (Jira and Confluence) can only be listed as **paid**. A simpler route is to make the app single-product, or accept that it will be paid. Decide this before you start.
5. Submit for review. Keep the **listing URL or the review ticket link** as the bonus evidence.
6. Marketplace review can take time. Start well before Dec 18, and remember that a listed app cannot also be shared by link, so keep the separate unlicensed copy for judges.

## Honesty reminders

- Teamwork Graph, Bitbucket PR checks and the `rovo:skill` are **planned**, not built. They are only in "What's next".
- Do not describe the Marketplace listing as published unless it is.
- The contradiction check in the dashboard and Jira panel is deterministic (keywords, rejected alternatives and supersession links), not an LLM.
- If the Rovo chat scene cannot be recorded for real, cut it. Do not fake it.

## Final check on Dec 18

- [ ] Rovo agent tested live and recorded in the video
- [ ] MCP tested with a real client
- [ ] Production deployed, sharing link tested in a second site
- [ ] Video public on YouTube, under 5 minutes
- [ ] Repo readable, README up to date
- [ ] Devpost form complete, submitted before Dec 22, 9:00 pm WAT (Lagos)
