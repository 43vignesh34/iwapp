# IWApp MVP roadmap and traceability

- **Status:** Accepted 2026-12-06 (sequence in §5 approved). The gate in §1 applies to every scope or spec change.
- **Date:** 2026-12-06
- **Source of truth:** `specs/IWApp_MVP_Technical_Spec.md` (the "master spec"; §n and line numbers refer to it)
- **Evidence base:** the repository as of branch `feat/m2-leader-required` (uncommitted changes included), open PRs #1–#3, and ADRs 0001–0014

This document answers three questions: **what the master spec requires, what is built, and in what order the rest gets built.** Every row traces back to the master spec.

---

## 1. How to use this roadmap (the verification gate)

Every new feature spec, scope change or spec amendment goes through these checks **before** anyone drafts or builds it:

1. **Read the master spec in full.** A keyword search doesn't count.
2. **Trace.** List every master-spec requirement the change touches, with section and line.
3. **Place it on this roadmap.** Which increment (§5) does it belong to? If it doesn't fit one, that's a scope change: say so explicitly.
4. **Check its dependencies** on earlier increments and open questions (§6).
5. **List gaps explicitly.** Anything the change defers, contradicts or adds beyond the master spec becomes an OPEN item in the feature spec. Nothing gets deferred silently.
6. **Update this roadmap** in the same PR: the row's status, and the evidence once it's built.
7. **Record any decision as an ADR.** If the master spec changes, update it in a separate, clearly labelled PR.

Status legend:

| Mark | Meaning |
| --- | --- |
| ✅ | Done and on `main` |
| 🔍 | Built, in an open PR awaiting review |
| 🚧 | In progress on a branch, not yet in a PR |
| 📝 | Specified (a feature spec exists), not built |
| ⬜ | Not started |
| ◐ | Partly done (see notes) |
| ⏸ | Deliberately deferred by an ADR |

## 2. Where we are today (snapshot)

- `main` has **one commit** ("Initial Version of IWapp"), which contains most of M0 and part of M1.
- **Three stacked PRs** are open and unmerged: #1 Circle above Sector, #2 leadership posts, #3 leader required. They're M2 hierarchy foundations, built early because ADR 0006 moved `org_unit`/`membership` into M0 for the seed.
- **Uncommitted** (in the working tree on `chore/roadmap`, not part of the roadmap PR): `GET /users/:id`, changes to `errors.ts`, `policy.ts` and `deploy.yml`, and the draft `specs/features/admin-users.md` (list, search, detail and add user). They move to `feat/m0-admin-users` next; the draft must pass the §1 gate again first.
- **This roadmap** is on `chore/roadmap` (commit `ebbead1`), pushed; its PR is not opened yet.
- Milestone order has drifted: work is labelled `m2` while M1 and parts of M0 are unfinished. §5 proposes how to get back on track.

## 3. Traceability by milestone (master spec §12)

### M0 Foundation

| Deliverable (master spec) | Status | Evidence / notes |
| --- | --- | --- |
| Repo scaffold (§11 layout) | ◐ | `apps/`, `packages/`, `db/`, `e2e/` exist. `infra/` and `observability/` don't (see M4 and Cross-cutting) |
| Docker Compose: Postgres 17 + Grafana LGTM | ✅ | `docker-compose.yml` |
| CI (§11 `ci.yml`) | ◐ | Runs unit, integration and E2E. **Missing:** lint, typecheck, format, build, coverage gates, OpenAPI diff, dependency review, preview deploy |
| CD to staging (§11 `deploy.yml`) | ◐ | Builds the image, migrates and deploys Cloud Run + Pages, then smoke tests. Infra created by hand (⏸ ADR 0006 #4). `deploy.yml` has uncommitted changes |
| Observability wiring: API | ✅ | OTel auto-instrumentation, Pino with redaction, request hooks |
| Observability wiring: browser (Faro) | ⏸ | Deferred to M1 (ADR 0006 #5) |
| Google sign-in, sessions, refresh, logout, CSRF | ✅ | `modules/auth`, ADR 0010 |
| Test identity provider (§10) | ✅ | `modules/auth/test-idp.ts` |
| **Users and invites: API** | ◐ | `GET /users`, `POST /users` on main. `GET /users/:id` 🚧 uncommitted. The list doesn't meet the §7 cursor convention |
| **Users and invites: Admin screen** (§7 "Admin: users") | 📝 | `specs/features/admin-users.md`. Placeholder `UsersPage` today |
| **Disable user, revoking all sessions** (§6 line 229) | ⬜ | Not specified or built. See OPEN-7 in admin-users |
| Policy engine skeleton, `authorize()`, `/me` capabilities | ✅ | `modules/policy`, ADR 0011 |
| Permission matrix + endpoint coverage test | ✅ | `apps/api/test/permission-matrix.int.test.ts` |
| Seed generator v1 | ✅ | `packages/seed` |

### M1 Members

| Deliverable | Status | Evidence / notes |
| --- | --- | --- |
| Member list (scoped) and profile | ✅ | `GET /members`, `GET /members/:id`, ADR 0012 |
| Member self-service: correct own contact details (journey 5) | ✅ | `PATCH /members/:id`, `If-Match`, audit; E2E covers journey 5 |
| Full `person` columns (§5: initiated name, gender, DOB/birth year, hometown, workplace, kc_since_year, WhatsApp, notes, guardian) | ⬜ | M0 minimal `person` (ADR 0006 #2); expand-only migration |
| Create a member (admin; leader → auto-added to their unit) | ⬜ | §6 Permissions |
| Archive a member | ⬜ | §3 Members |
| Duplicate check: phone, email, fuzzy name (journey 4) | ⬜ | Needs `pg_trgm`. Journey 4's "link as spouse" also needs Family (M2) |
| Search with typo tolerance (`pg_trgm`) | ◐ | `ILIKE` contains search only |
| Consent capture: `person_consent`, notice version, method (journey 6) | ⬜ | §6 Privacy |
| Field visibility: `person_visibility` + masking | ⬜ | §5, §6. The permission matrix must also test masking |
| Minors: guardian link and guardian consent; contact fields admin-only | ⬜ | §6. **Not assigned to a milestone in the master spec**; proposed here for M1 with consent |
| Audit log write path | ✅ | `modules/audit`, append-only (migration 0001) |
| Audit log view: `GET /audit`, Admin → Audit screen | ⬜ | §7 resources and screens |
| Faro (browser telemetry) | ⏸→⬜ | Moved here by ADR 0006 |

### M2 Structure

| Deliverable | Status | Evidence / notes |
| --- | --- | --- |
| `org_unit` tree: Circle → Sector → BV, kind rules | 🔍 | PR #1, ADR 0013 |
| Leadership posts (Program Director, Supervising Preacher) | 🔍 | PR #2 |
| Leader required, enforced at commit | 🔍 | PR #3, ADR 0014 |
| Leader scopes (recursive CTE, per request) | ✅ | `hierarchy/repo.ts`, `plugins/actor-scope.ts` |
| Hierarchy API: `/units` tree with counts, create a unit with its leader, rename, move, archive, **handover** (journeys 1, 7) | ⬜ | Only DB + scope exist; no routes |
| `/units/{id}/members?depth=all` | ⬜ | |
| Groups: `grp` table, `membership.group_id`, owner and co-owners, roles | ⬜ | Expand migration (ADR 0006 #1) |
| Memberships with history: join/leave, end dates, `/members/{id}/memberships` | ◐ | Table has history columns; no API |
| Family links: `relationship`, inverse derivation, `/members/{id}/family` | ⬜ | Member "request a link, admin approves" (§6) |
| Hierarchy explorer screen | ⬜ | |
| Family graph view (Cytoscape.js) | ⬜ | Cytoscape is a new dependency: ask first |
| Groups list and detail screens | ⬜ | |

### M3 Engagement

| Deliverable | Status | Evidence / notes |
| --- | --- | --- |
| Courses: sessions (`course_session`) | ⬜ | Needs groups (M2) |
| Attendance grid, bulk PUT (journey 3) | ⬜ | Mobile-first, tap targets |
| Engagement view: attended / total, first and last, % | ⬜ | Domain unit tests (§10) |
| Progress indicators (admin-configured) + records (journey 2) | ⬜ | Blocked in part by **Q1** |
| Admin → Indicators screen | ⬜ | |
| Directory: filters (unit, group, leader, locality, engagement, progress), saved filters, `/directory/search` | ⬜ | Builds on the M1 search |
| Follow-up lists | ⬜ | e.g. course ≥ 8 sessions and not in a BV (§4) |
| CSV export (admins, audited) | ⬜ | |
| Dashboard: counts, recent changes, follow-ups | ⬜ | **Not assigned to a milestone in the master spec**; proposed for M3 |
| Business gauges (§9) | ⬜ | e.g. units without a leader = 0 |

### M4 Launch readiness

| Deliverable | Status | Evidence / notes |
| --- | --- | --- |
| CSV import + `import_job`, dry run, batch rollback | ⬜ | Admin → Import screen |
| Privacy notice (versioned) at sign-in; printable form | ⬜ | Blocked by **Q5** (named contact) |
| Erasure (anonymise, remove family links, audit) | ⬜ | |
| Accessibility + performance pass (bundle < 250 KB, routes code-split, lists virtualised) | ⬜ | axe already runs in E2E |
| Infrastructure as code (OpenTofu, `infra/`) | ⏸ | ADR 0006 #4 |
| Production pipeline: manual approval, no-traffic revision, smoke, traffic shift, deploy marker | ⬜ | `deploy.yml` is staging-only |
| `nightly.yml`: encrypted backups to R2, vulnerability scan; restore drill | ⬜ | |
| Dashboards + alerts as code (`observability/`), runbooks for each alert | ◐ | `docs/runbooks/local-grafana.md` only |
| UAT with 3–4 leaders, go-live | ⬜ | Blocked by **Q4**, **Q6** |

## 4. Cross-cutting requirements (apply to every increment)

| Requirement (master spec) | Status | Notes |
| --- | --- | --- |
| `/api/v1`, problem+json with stable `code` (§7) | ✅ | |
| Cursor pagination on every list (§7) | ◐ | Members ✅, users ⬜ |
| `If-Match` on writes (§7) | ✅ | Members PATCH; each new write endpoint must follow |
| **`Idempotency-Key` on retried POSTs** (§7) | ⬜ | Not assigned to a milestone. Proposed before more POST endpoints land (increment A4) |
| Audit row in the same transaction for personal-data writes (§6) | ✅ | Each new write must follow |
| Permission matrix: every endpoint × 6 personas incl. field masking (§10) | ◐ | Coverage test exists; masking arrives with visibility |
| Rate limits: 300/min API, 10/min sign-in (§6) | ✅ | |
| Helmet, HSTS, CSP (§6) | ✅ | `plugins/security.ts` |
| Contract test: OpenAPI diff in CI (§10) | ⬜ | |
| Coverage gates: 85% domain/services, 75% web (§10) | ⬜ | |
| E2E: all seven journeys, desktop + 360 px, axe (§10) | ◐ | Journey 5 only |
| WCAG 2.1 AA, 360 px first (§7) | ◐ | Ongoing, per screen |

## 5. Proposed sequence

**Principles:** finish a milestone before starting the next one; land cross-cutting rules before the endpoints that need them; each increment is one or more PRs under ~400 lines; each ends deployed to staging.

| # | Increment | Closes | Depends on |
| --- | --- | --- | --- |
| **A0** | Review and merge PRs #1 → #2 → #3; move the uncommitted `GET /users/:id` work to its own branch | Housekeeping | — |
| **A1** | CI: add lint, typecheck, format and build to `ci.yml` | M0 CI | — |
| **A2** | Admin → Users: list/search/detail/add (`specs/features/admin-users.md`, after its re-verification) | M0 users | A0 |
| **A3** | Disable a user + revoke sessions; Admin → Users "Disable" | M0 users, §6 line 229 | A2 |
| **A4** | `Idempotency-Key` middleware for POSTs | Cross-cutting | — |
| — | **M0 complete** | | |
| **B1** | Full `person` columns (expand migration) | M1 | A0 |
| **B2** | Create and archive member (+ leader auto-add) | M1 | B1, A4 |
| **B3** | `pg_trgm` search + duplicate check | M1 | B1 |
| **B4** | Consent + visibility + masking + minors | M1, journey 6 | B1 |
| **B5** | Audit view (`GET /audit`, screen) | M1 | — |
| **B6** | Faro in the web app | M1 (ADR 0006) | — |
| — | **M1 complete** | | |
| **C1** | Hierarchy API: units tree, create with leader, handover, rename, move, archive (journeys 1, 7) | M2 | A0 |
| **C2** | Hierarchy explorer screen | M2 | C1 |
| **C3** | Groups + group memberships with history | M2 | C1 |
| **C4** | Family links + family panel; complete journey 4 | M2 | B3 |
| **C5** | Family graph view (Cytoscape: dependency approval) | M2 | C4 |
| — | **M2 complete** | | |
| **D1** | Courses, sessions, attendance grid, engagement (journey 3) | M3 | C3 |
| **D2** | Progress indicators + records (journey 2) | M3 | Q1 |
| **D3** | Directory filters, saved filters, follow-up lists | M3 | D1, D2 |
| **D4** | CSV export; dashboard; business gauges | M3 | D3 |
| — | **M3 complete** | | |
| **E1** | CSV import with dry run | M4 | B3 |
| **E2** | Privacy notice + erasure | M4 | B4, Q5 |
| **E3** | Production pipeline, nightly backups, restore drill, OpenTofu | M4 | Q4 |
| **E4** | Dashboards/alerts as code, runbooks; contract and coverage gates in CI | M4 / §9–10 | — |
| **E5** | A11y/perf pass, remaining E2E journeys, UAT, go-live | M4 | all, Q6 |

**An alternative I'd reject:** carrying on with M2 hierarchy (C1) now because PRs #1–#3 build momentum there. It leaves the admin unable to manage or revoke access (A2–A3), and it postpones consent (B4), which every later screen has to respect. Retrofitting masking across finished screens costs more than building it first.

**Worth considering:** A1 (CI checks) and E3's production pipeline are scheduled late in the master spec, but they protect everything else. A1 is cheap and is placed first. Moving E3 earlier is a decision for you.

## 6. Open questions that block increments

| Question (master spec §2) | Blocks |
| --- | --- |
| Q1 Bhakti Steps meaning | D2 (seeding the indicator) |
| Q2 Leaders edit contact details? | B2 / any leader edit of members (ADR 0011 keeps it closed) |
| Q3 More than one BV at a time? | C3 (the current unique index assumes one) |
| Q4 Domain + DNS owner | E3 |
| Q5 Data-protection contact | E2 |
| Q6 First two administrators | E5 (and the production bootstrap of the first admin user) |

## 7. Known deviations from the master spec

| Deviation | Recorded in |
| --- | --- |
| `org_unit` and `membership` built in M0 instead of M2 | ADR 0006 #1 |
| Minimal `person` in M0 | ADR 0006 #2 |
| Infra by hand until M4 | ADR 0006 #4 |
| Faro moved to M1 | ADR 0006 #5 |
| Circle above Sector (spec amended) | ADR 0013 |
| Module named `users`; the master spec §4 says `admin` | **No ADR yet** |
| `UsersPage` placeholder says "M1"; the master spec says M0 | **No ADR yet** (admin-users OPEN-1) |
