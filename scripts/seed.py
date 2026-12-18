#!/usr/bin/env python3
"""Seed demo data for Decision Memory on a Confluence + Jira site.

Creates (idempotently): Confluence space ENG with labelled decision pages + normal pages,
and Jira issues in project DM that reference those decisions.

Env: SITE (default https://ademicdata.atlassian.net), FORGE_EMAIL, FORGE_API_TOKEN (never printed).
"""
import json, os, sys, urllib.request, urllib.parse, base64

SITE = os.environ.get("SITE", "https://ademicdata.atlassian.net").rstrip("/")
AUTH = base64.b64encode(f"{os.environ['FORGE_EMAIL']}:{os.environ['FORGE_API_TOKEN']}".encode()).decode()
SPACE = "ENG"
PROJECT = "DM"


def call(method, path, body=None):
    req = urllib.request.Request(
        SITE + path, method=method,
        data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": f"Basic {AUTH}", "Accept": "application/json", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req) as r:
            raw = r.read()
            return json.loads(raw) if raw else {}
    except urllib.error.HTTPError as e:
        sys.exit(f"{method} {path} -> {e.code}: {e.read().decode()[:600]}")


# ---------------------------------------------------------------- Confluence
def ensure_space():
    try:
        call("GET", f"/wiki/rest/api/space/{SPACE}")
        return
    except SystemExit:
        pass  # not found: create it below
    call("POST", "/wiki/rest/api/space", {
        "key": SPACE, "name": "Engineering",
        "description": {"plain": {"value": "Engineering handbook and architecture decision records (ADRs).", "representation": "plain"}}})
    print("created space", SPACE)


def find_page(title):
    q = urllib.parse.urlencode({"spaceKey": SPACE, "title": title, "type": "page"})
    r = call("GET", f"/wiki/rest/api/content?{q}")
    return r["results"][0] if r.get("results") else None


def create_page(title, body, labels=()):
    existing = find_page(title)
    if existing:
        return existing["id"]
    r = call("POST", "/wiki/rest/api/content", {
        "type": "page", "title": title, "space": {"key": SPACE},
        "body": {"storage": {"value": body, "representation": "storage"}},
        "metadata": {"labels": [{"prefix": "global", "name": l} for l in labels]}})
    print("created page", title, r["id"])
    return r["id"]


def pagelink(title):
    return (f'<ac:link><ri:page ri:content-title="{title}"/>'
            f'<ac:plain-text-link-body><![CDATA[{title}]]></ac:plain-text-link-body></ac:link>')


def decision_body(decision, context, rationale, alternatives, status, date, decided_by, supersedes=None, superseded_by=None):
    alts = "".join(f"<li><strong>{h}</strong>: {t}</li>" for h, t in alternatives)
    out = (f"<h2>Decision</h2><p>{decision}</p><h2>Context</h2><p>{context}</p>"
           f"<h2>Rationale</h2><p>{rationale}</p><h2>Alternatives considered</h2><ul>{alts}</ul>"
           f"<p><strong>Status:</strong> {status}</p><p><strong>Date:</strong> {date}</p>"
           f"<p><strong>Decided by:</strong> {decided_by}</p>")
    if supersedes:
        out += f"<p><strong>Supersedes:</strong> {pagelink(supersedes)}</p>"
    if superseded_by:
        out += f"<p><strong>Superseded by:</strong> {pagelink(superseded_by)}</p>"
    return out


T_PG = "Decision: Use PostgreSQL over MongoDB as primary datastore"
T_MONO = "Decision: Adopt a monorepo (pnpm + Turborepo)"
T_REST = "Decision: Build the public API with REST, not GraphQL"
T_LD = "Decision: Use LaunchDarkly for feature flags"
T_UNL = "Decision: Move feature flags to self-hosted Unleash"
T_MOD = "Decision: Stay a modular monolith, no microservices before 2027"
T_TBD = "Decision: Trunk-based development with short-lived branches"
T_TS = "Decision: Standardise backend services on TypeScript"

DECISIONS = [
    (T_PG, dict(
        decision="Use PostgreSQL 16 as the single primary datastore for all transactional services. MongoDB is not to be used for new production workloads.",
        context="Order and billing data is highly relational (orders, line items, invoices, refunds). The prototype on MongoDB produced inconsistent totals after partial writes, and reporting needed expensive application-side joins.",
        rationale="ACID transactions and foreign keys remove a whole class of consistency bugs. The team already has strong SQL skills, managed Postgres (RDS) is cheap and well understood, and JSONB covers the few semi-structured needs.",
        alternatives=[("MongoDB", "Flexible schema, but multi-document transactions were slow and reporting required joins done in code."),
                      ("DynamoDB", "Great scale, but access patterns were not known upfront and ad-hoc queries are painful."),
                      ("MySQL", "Viable, but weaker JSON and extension support than Postgres.")],
        status="Accepted", date="2025-02-12", decided_by="Platform Architecture Group (Maya Okafor, Daniel Reyes, Priya Nair)")),
    (T_MONO, dict(
        decision="Keep all services, libraries and the web app in a single monorepo managed with pnpm workspaces and Turborepo.",
        context="Twelve repositories had diverged dependency versions, and cross-cutting changes needed up to five coordinated pull requests.",
        rationale="Atomic cross-package changes, one CI pipeline with remote caching, shared lint and TypeScript config, and a single place to search code.",
        alternatives=[("Polyrepo", "Status quo; independent release cycles but painful version drift."),
                      ("Nx", "Powerful, but heavier tooling and a steeper learning curve than Turborepo."),
                      ("Bazel", "Hermetic builds, but the migration and maintenance cost is too high for a team of 25.")],
        status="Accepted", date="2025-03-04", decided_by="Engineering leads")),
    (T_REST, dict(
        decision="The public and partner-facing API is a versioned REST/JSON API described with OpenAPI. We will not expose GraphQL externally.",
        context="Partners asked for flexible querying, which triggered a GraphQL discussion. Our API surface is small and mostly resource-oriented; most partners integrate from simple scripts and no-code tools.",
        rationale="REST is easier to cache at the CDN, rate-limit and secure per endpoint, and every partner tool supports it. GraphQL would add schema governance, query-cost limiting and N+1 risks that we cannot staff right now.",
        alternatives=[("GraphQL", "Flexible queries for mobile and partners, but needs query-cost limiting, persisted queries and extra security review."),
                      ("gRPC", "Efficient internally but poor browser and partner tooling support."),
                      ("tRPC", "Good for TypeScript-only clients, not suitable for third-party partners.")],
        status="Accepted", date="2025-04-18", decided_by="API Guild (Maya Okafor, Tomasz Wolski)")),
    (T_LD, dict(
        decision="Use LaunchDarkly as the feature flag and experimentation vendor for all services.",
        context="We needed gradual rollouts and kill switches before the 2025 checkout redesign. Building our own flag service was out of scope.",
        rationale="Fast to integrate, good SDK coverage and audit trail. Time to value mattered more than cost at the time.",
        alternatives=[("Homegrown flags", "Config table plus cache; no targeting or audit and would need ongoing maintenance."),
                      ("Split.io", "Comparable features but pricing was not better and the team had no prior experience.")],
        status="Superseded", date="2025-06-02", decided_by="Engineering leads", superseded_by=T_UNL)),
    (T_UNL, dict(
        decision="Replace LaunchDarkly with self-hosted Unleash for all feature flags by the end of Q1 2026. New flags must not be created in LaunchDarkly.",
        context="LaunchDarkly costs grew 3x with seat and MAU-based pricing, and the security team asked for flag evaluation data to stay inside our own VPC.",
        rationale="Unleash is open source, runs on our existing Kubernetes cluster and Postgres, and the SDKs cover our TypeScript and Go services. Estimated saving is about 70% of the vendor spend.",
        alternatives=[("LaunchDarkly", "Rejected on cost and data residency, see the superseded decision."),
                      ("Flagsmith", "Similar to Unleash but smaller community and fewer SDKs for our stack."),
                      ("Homegrown flags", "Still rejected: we do not want to own targeting and audit features.")],
        status="Accepted", date="2025-11-20", decided_by="Platform Architecture Group", supersedes=T_LD)),
    (T_MOD, dict(
        decision="Remain a modular monolith. Do not split out microservices before 2027; enforce module boundaries inside the monolith instead.",
        context="A proposal to extract billing into its own service surfaced the operational cost of distributed tracing, per-service pipelines and data ownership we are not ready for.",
        rationale="With 25 engineers, the overhead of microservices outweighs the benefits. Clear module boundaries and lint rules give most of the isolation at a fraction of the cost and keep deploys simple.",
        alternatives=[("Microservices", "Independent scaling and deploys, but needs platform investment we cannot afford yet."),
                      ("Serverless functions", "Cold starts and local-development friction for a latency-sensitive checkout path.")],
        status="Accepted", date="2025-05-14", decided_by="CTO and engineering leads")),
    (T_TBD, dict(
        decision="Use trunk-based development: short-lived branches (under two days) merged to main behind feature flags, protected by required CI and one review.",
        context="Long-lived release branches caused painful merges and delayed integration feedback.",
        rationale="Small, frequent merges reduce risk, and feature flags decouple deploy from release.",
        alternatives=[("GitFlow", "Too much ceremony for continuous delivery."),
                      ("Release branches", "Only for hotfixes, not for regular development.")],
        status="Accepted", date="2025-07-09", decided_by="Engineering leads")),
    (T_TS, dict(
        decision="TypeScript on Node.js is the default language for backend services. Exceptions need a short written justification.",
        context="Backend code was split between JavaScript, Python and Go, which made it hard to move engineers between teams and share validation code with the frontend.",
        rationale="One language across web and API enables shared types and libraries. Hiring and onboarding are simpler and strict TypeScript catches many bugs at build time.",
        alternatives=[("Python", "Great for data work, kept for the data team only."),
                      ("Go", "Excellent performance, but a small talent pool internally."),
                      ("Kotlin", "Strong typing, but would add a JVM stack to maintain.")],
        status="Accepted", date="2025-08-21", decided_by="Engineering leads")),
]


def seed_confluence():
    ensure_space()
    ids = {}
    for title, d in DECISIONS:
        ids[title] = create_page(title, decision_body(**d), labels=["decision", "adr"])

    def li(t):
        return f'<li>{pagelink(t)}</li>'
    rows = "".join(
        f"<tr><td>{pagelink(t)}</td><td>{d['status']}</td><td>{d['date']}</td></tr>" for t, d in DECISIONS)
    adr_index = ("<p>This index lists all architecture decision records (ADRs). Each decision is a page labelled "
                 "<code>decision</code>. Use the <strong>Decision Memory</strong> dashboard for search and filtering.</p>"
                 f"<table><tbody><tr><th>Decision</th><th>Status</th><th>Date</th></tr>{rows}</tbody></table>"
                 "<p>To record a new decision, ask the Decision Memory agent or copy the format: Decision, Context, Rationale, "
                 "Alternatives considered, Status, Date.</p>")
    create_page("ADR index", adr_index, labels=["adr-index"])

    meeting = ("<p><strong>Date:</strong> 2026-10-14 &nbsp; <strong>Attendees:</strong> Maya Okafor, Daniel Reyes, Priya Nair, Tomasz Wolski, Sam Lee</p>"
               "<h2>Agenda</h2><ol><li>Mobile app data needs</li><li>Feature flag migration status</li><li>Monolith health</li></ol>"
               "<h2>Notes</h2><ul>"
               f"<li>Sam proposed a GraphQL gateway for the mobile app. Maya reminded the group of {pagelink(T_REST)}; agreed that Sam writes a proposal ticket (DM) and it is checked against that decision before any work starts.</li>"
               f"<li>Unleash cutover is about 80% done (see {pagelink(T_UNL)}). Remaining LaunchDarkly flags must be migrated by end of November.</li>"
               f"<li>Slow order search traced to a missing index after the move to PostgreSQL ({pagelink(T_PG)}).</li>"
               f"<li>Billing code is reaching into the orders module directly, which breaks {pagelink(T_MOD)}.</li></ul>"
               "<h2>Action items</h2><ul><li>Sam: write GraphQL gateway proposal (DM)</li><li>Priya: add index to orders search</li><li>Daniel: finish flag migration</li></ul>")
    create_page("Architecture review notes 2026-10-14", meeting, labels=["meeting-notes"])

    overview = ("<h2>Our stack at a glance</h2><ul>"
                f"<li>Data: PostgreSQL ({pagelink(T_PG)})</li>"
                f"<li>Code layout: monorepo ({pagelink(T_MONO)})</li>"
                f"<li>Public API: REST ({pagelink(T_REST)})</li>"
                f"<li>Feature flags: Unleash ({pagelink(T_UNL)})</li>"
                f"<li>Workflow: {pagelink(T_TBD)}</li>"
                f"<li>Language: {pagelink(T_TS)}</li></ul>"
                "<p>If you want to change any of these, search the decision records first and write a proposal.</p>")
    create_page("Engineering onboarding: stack overview", overview, labels=["onboarding"])
    set_home_page()
    return ids


def set_home_page():
    """Replace the default 'Welcome to your new space' template on the space home page."""
    space = call("GET", f"/wiki/rest/api/space/{SPACE}?expand=homepage")
    home = space["homepage"]
    cur = call("GET", f"/wiki/rest/api/content/{home['id']}?expand=body.storage,version")
    if "Engineering handbook home" in cur["body"]["storage"]["value"]:
        return  # already replaced: keep the seeder idempotent
    rows = "".join(
        f"<tr><td>{pagelink(t)}</td><td>{d['status']}</td><td>{d['date']}</td></tr>" for t, d in DECISIONS)
    dash = f"{SITE}/wiki/apps/63d775a3-33cd-4da9-be3a-5c921f57922e/c929ea71-b1b9-4946-80bd-82b2cbc53854/decision-memory"
    body = ("<p><em>Engineering handbook home</em></p>"
            "<p>Welcome to the Engineering space. This is where we keep our architecture decision records (ADRs), "
            "meeting notes and onboarding material, so anyone can find out why we build things the way we do.</p>"
            "<h2>Architecture decisions</h2>"
            f"<table><tbody><tr><th>Decision</th><th>Status</th><th>Date</th></tr>{rows}</tbody></table>"
            "<h2>Start here</h2><ul>"
            f"<li>{pagelink('ADR index')}</li>"
            f"<li>{pagelink('Architecture review notes 2026-10-14')}</li>"
            f"<li>{pagelink('Engineering onboarding: stack overview')}</li></ul>"
            f'<p>Search, filter and check proposals against these decisions on the <a href="{dash}">Decision Memory dashboard</a>.</p>')
    call("PUT", f"/wiki/rest/api/content/{home['id']}", {
        "id": home["id"], "type": "page", "title": cur["title"],
        "version": {"number": cur["version"]["number"] + 1},
        "body": {"storage": {"value": body, "representation": "storage"}}})
    print("updated home page", home["id"])


# ---------------------------------------------------------------------- Jira
def adf(*parts):
    """parts: str or (text, url). Returns an ADF doc with one paragraph per call arg group (list)."""
    content = []
    for para in parts:
        nodes = []
        for p in (para if isinstance(para, list) else [para]):
            if isinstance(p, tuple):
                nodes.append({"type": "text", "text": p[0], "marks": [{"type": "link", "attrs": {"href": p[1]}}]})
            else:
                nodes.append({"type": "text", "text": p})
        content.append({"type": "paragraph", "content": nodes})
    return {"type": "doc", "version": 1, "content": content}


def create_issue(summary, itype, desc, labels=(), parent=None):
    jql = f'project = {PROJECT} AND summary ~ "\\"{summary[:60].replace(chr(34), "")}\\""'
    r = call("POST", "/rest/api/3/search/jql", {"jql": jql, "fields": ["summary"], "maxResults": 5})
    for i in r.get("issues", []):
        if i["fields"]["summary"] == summary:
            return i["key"]
    fields = {"project": {"key": PROJECT}, "issuetype": {"name": itype}, "summary": summary,
              "description": desc, "labels": list(labels)}
    if parent:
        fields["parent"] = {"key": parent}
    r = call("POST", "/rest/api/3/issue", {"fields": fields})
    print("created", r["key"], summary)
    return r["key"]


def link(a, b, ltype="Relates"):
    call("POST", "/rest/api/3/issueLink", {"type": {"name": ltype}, "inwardIssue": {"key": b}, "outwardIssue": {"key": a}})


def seed_jira(ids):
    def url(title):
        return f"{SITE}/wiki/spaces/{SPACE}/pages/{ids[title]}"

    epic = create_issue("API platform hardening (Q4 2026)", "Epic",
        adf("Umbrella for public API quality work in Q4. Public API direction is governed by ",
            [("Decision: Build the public API with REST, not GraphQL", url(T_REST))]), ["api"])

    k1 = create_issue("Order search is slow after Postgres migration (missing index)", "Bug",
        adf(["Searching orders by customer email takes 4-8s in production since the move to PostgreSQL. EXPLAIN shows a sequential scan on orders.customer_email. Add a btree index and verify with the slow-query log. Context: ",
             (T_PG, url(T_PG))]), ["database", "performance"])
    k2 = create_issue("Migrate legacy MongoDB sessions collection to PostgreSQL", "Task",
        adf(["The auth service still reads sessions from a MongoDB collection. Per ", (T_PG, url(T_PG)),
             " MongoDB must not be used for production workloads, so move sessions to a Postgres table and decommission the cluster."]), ["database", "tech-debt"])
    k3 = create_issue("Enable Turborepo remote cache in CI", "Task",
        adf(["CI builds take 22 minutes. Turn on the Turborepo remote cache to speed up the monorepo pipeline. See ", (T_MONO, url(T_MONO)), "."]), ["ci", "monorepo"])
    k4 = create_issue("Public API v2: add cursor pagination to GET /orders", "Story",
        adf(["Partners hit timeouts listing large order sets. Add cursor-based pagination to the REST endpoint and document it in OpenAPI. Consistent with ", (T_REST, url(T_REST)), "."]), ["api"], parent=epic)
    k5 = create_issue("Proposal: introduce a GraphQL gateway for the mobile app", "Story",
        adf("Mobile needs flexible queries to reduce over-fetching."), ["proposal", "api", "graphql"], parent=epic)
    k6 = create_issue("Migrate remaining LaunchDarkly flags to Unleash", "Task",
        adf(["14 flags are still evaluated by LaunchDarkly. Move them to Unleash by end of November per ", (T_UNL, url(T_UNL)),
             ". Flags created in LaunchDarkly after 2025-11-20 are not allowed."]), ["feature-flags"])
    k7 = create_issue("Stale feature flag values after Unleash cutover", "Bug",
        adf(["After the cutover, the checkout service sometimes serves flag values that are up to 5 minutes old because the Unleash client refresh interval is 300s. Reduce to 15s and add a metric. See ", (T_UNL, url(T_UNL)), "."]), ["feature-flags", "bug"])
    k8 = create_issue("Document branch protection rules for trunk-based development", "Task",
        adf(["Write down required checks (CI, 1 review, linear history) and the 2-day branch lifetime guideline from ", (T_TBD, url(T_TBD)), " in the contributing guide."]), ["process", "docs"])
    k9 = create_issue("Billing module imports orders internals directly", "Bug",
        adf(["The billing module imports orders/internal/* which breaks the module boundaries required by ", (T_MOD, url(T_MOD)), ". Introduce a public interface and add an ESLint boundary rule."]), ["architecture", "tech-debt"])

    # Descriptions that cannot be built before page ids exist: add the GraphQL decision link to the proposal.
    call("PUT", f"/rest/api/3/issue/{k5}", {"fields": {"description": adf(
        ["Mobile needs flexible queries to reduce over-fetching. Proposal: stand up a GraphQL gateway in front of our services, with Apollo Server, and expose it to the mobile app and later to partners."],
        ["Open question for review: does this fit our recorded decisions? Run it through Decision Memory before starting any work."])}})

    for a, b in [(k5, k4), (k7, k6), (k2, k1)]:
        try:
            link(a, b)
        except SystemExit as e:
            print("link failed", a, b, e)
    return dict(epic=epic, issues=[k1, k2, k3, k4, k5, k6, k7, k8, k9])


if __name__ == "__main__":
    ids = seed_confluence()
    res = seed_jira(ids)
    print(json.dumps({"pages": ids, **res}, indent=1))
