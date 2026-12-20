# IWApp MVP roadmap and traceability

- **Status:** Accepted 2026-12-06 (sequence in §5 approved). The gate in §1 applies to every scope or spec change.
- **Date:** 2026-12-06. **Last reconciled:** 2026-12-13 (A1 done; M0 CI row, §2, §7)
- **Source of truth:** `specs/IWApp_MVP_Technical_Spec.md` (the "master spec"; §n and line numbers refer to it)
- **Evidence base:** `main` at `92de8a7` (PRs #1 and #4 merged), open PRs #2–#3, branch `rescue/users-work`, ADRs 0001–0013 on `main` (0014 is in PR #3), and the staging deploy runs of 2026-12-11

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

- `main` holds the initial commit (most of M0, part of M1), **PR #4** (this roadmap, merged 2026-12-11), **PR #1** (Circle above Sector, merged 2026-12-11), **PR #5** (roadmap reconcile, merged 2026-12-13) and **PR #7** (A1 CI checks, merged 2026-12-13). `main` is now protected: every change needs a PR with green "Test" and "Dependency review".
- **Staging** deployed both merges successfully: image build, migrations, Cloud Run, Pages, smoke tests. Migration 0003 is applied to the Neon `staging` branch and staging has been reseeded in the new shape. The CHECK is still `NOT VALID` until the contract migration. The first staging admin was inserted by hand ([`docs/deploy/staging.md`](../docs/deploy/staging.md) §10).
- **Two stacked PRs** remain open: #2 leadership posts, #3 leader required. PR #2 still targets PR #1's merged branch (`fix/hierarchy-circle-above-sector`) and must be retargeted to `main` before review.
- **The users work** (`GET /users/:id`, changes to `errors.ts`, `policy.ts` and `deploy.yml`, and a learning-log row) is saved on branch `rescue/users-work`, as the 12-07 stash commit `80186cc`. It's built on top of PR #3's commit, so only `80186cc^1..80186cc` is the users work. It moves to `feat/m0-admin-users` next.
- **The draft** `specs/features/admin-users.md` is untracked in the working tree. It must pass the §1 gate again before A2.
- Milestone order has drifted: work is labelled `m2` while M1 and parts of M0 are unfinished. §5 proposes how to get back on track.

## 3. Traceability by milestone (master spec §12)

### M0 Foundation

| Deliverable (master spec) | Status | Evidence / notes |
| --- | --- | --- |
| Repo scaffold (§11 layout) | ✅ | Done for M0: `apps/`, `packages/`, `db/`, `e2e/`, `docs/`, `specs/` exist. **Deferred, by design:** `infra/` to M4 (⏸ ADR 0006 #4); `observability/` to M4 (E4); the generated OpenAPI client in `packages/shared` until a mobile client needs it. The last two are in §7 |
| Docker Compose: Postgres 17 + Grafana LGTM | ✅ | `docker-compose.yml` |
| CI (§11 `ci.yml`) | ◐ | **A1 done (PR #7, merged 2026-12-13):** on pull requests and pushes to `main`, job "Test" runs format check, lint, typecheck, then unit, integration and E2E; job "Dependency review" runs on PRs. Proven to fail on an unformatted file. `main` is protected: PR required, "Test" and "Dependency review" must pass, no admin bypass. No separate build step (§7). **Later (E4, M4):** coverage gates, OpenAPI diff (needs a committed `openapi.json`), preview deploys |
| CD to staging (§11 `deploy.yml`) | ◐ | Builds the image, migrates and deploys Cloud Run + Pages, then smoke tests. Verified on the PR #4 and PR #1 merges (2026-12-11, all steps green). Infra created by hand (⏸ ADR 0006 #4). **Now:** remove the temporary `pipelines` trigger (the fix is in the users work on `rescue/users-work`, and lands with A0). **Later (E3, M4):** the production half of §11: manual approval, migrate prod, no-traffic revision, smoke test, traffic shift, Grafana deployment marker |
| Observability wiring: API | ✅ | OTel auto-instrumentation, Pino with redaction, request hooks |
| Observability wiring: browser (Faro) | ⏸ | Deferred to M1 (ADR 0006 #5) |
| Google sign-in, sessions, refresh, logout, CSRF | ✅ | `modules/auth`, ADR 0010 |
| Test identity provider (§10) | ✅ | `modules/auth/test-idp.ts` |
| **Users and invites: API** | ◐ | `GET /users`, `POST /users`, `GET /users/:id` (admin-only, `user.view`; moved from `rescue/users-work`, with matrix rows and tests). **Missing:** the list doesn't meet the §7 cursor convention; search (A2) |
| **Users and invites: Admin screen** (§7 "Admin: users") | 📝 | `specs/features/admin-users.md` (draft, untracked; needs re-verification). Placeholder `UsersPage` today |
| **Disable user, revoking all sessions** (§6 line 229) | ⬜ | Not specified or built. See OPEN-7 in admin-users |
| Policy engine skeleton, `authorize()`, `/me` capabilities | ✅ | `modules/policy`, ADR 0011 |
| Permission matrix + endpoint coverage test | ✅ | `apps/api/test/permission-matrix.int.test.ts` |
| Seed generator v1 | ✅ | `packages/seed`. Builds Circle → Sector → BV (3 × 3 × 4 = 48 units) since PR #1 |

### M1 Members

| Deliverable | Status | Evidence / notes |
| --- | --- | --- |
| Member list (scoped) and profile | ◐ | **Built:** `GET /members` (admin all, leader by unit scope), `GET /members/:id`, ADR 0012; E2E checks a BV leader's scope. The list is a table with a Unit (BV) column; leaders edit members in scope (ADR 0015). **Missing:** profile tabs for family, memberships, progress and history (§7 line 298); leaders seeing members of groups they lead, and members seeing immediate family (§6 line 235). These need groups and family (M2) and progress (M3) |
| Member self-service: correct own contact details (journey 5) | ◐ | **Built:** `PATCH /members/:id` for own display name, locality, email and phone, with `If-Match` and audit; E2E covers "corrects own phone number". **Missing:** the rest of journey 5 (line 101), seeing own family and memberships; editing own personal fields (needs full `person` columns, B1) |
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
| `org_unit` tree: Circle → Sector → BV, kind rules | ✅ | PR #1 (merged 2026-12-11), ADR 0013, migration 0003. Staging reseeded in the new shape. **Follow-ups:** a contract migration `VALIDATE CONSTRAINT org_unit_parent_kind_rule`; fix the stale "sectors (parent NULL)" comment in `db/src/schema/hierarchy.ts` |
| Leadership posts (Program Director, Supervising Preacher) | 🔍 | PR #2 |
| Leader required, enforced at commit | 🔍 | PR #3, ADR 0016 |
| Leader scopes (recursive CTE, per request) | ✅ | `hierarchy/repo.ts`, `plugins/actor-scope.ts` |
| Hierarchy API: `/units` tree with counts, create a unit with its leader, rename, move, archive, **handover** (journeys 1, 7) | ◐ | **Built (ADR 0015):** read-only `GET /units`, open to every signed-in user, flat with parent, leader and roll-up member count. **Missing:** create with leader, rename, move, archive, handover |
| `/units/{id}/members?depth=all` | ◐ | **Built (ADR 0015):** direct members, basic details (display name, role), open to every signed-in user, cursor-paginated. **Missing:** `depth=all` |
| Groups: `grp` table, `membership.group_id`, owner and co-owners, roles | ⬜ | Expand migration (ADR 0006 #1) |
| Memberships with history: join/leave, end dates, `/members/{id}/memberships` | ◐ | Table has history columns; no API |
| Family links: `relationship`, inverse derivation, `/members/{id}/family` | ⬜ | Member "request a link, admin approves" (§6) |
| Hierarchy explorer screen | ◐ | **Built (ADR 0015):** Units screen for everyone, one tab each for circles, sectors and BVs, with leader and counts; each unit opens its members (names and roles). **Missing:** the two leadership posts at the top, drill-down to members |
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
| Contract test: OpenAPI diff in CI (§10) | ⬜ | E4. Needs the generated `openapi.json` committed first |
| Coverage gates: 85% domain/services, 75% web (§10) | ⬜ | |
| E2E: all seven journeys, desktop + 360 px, axe (§10) | ◐ | Journey 5 only |
| WCAG 2.1 AA, 360 px first (§7) | ◐ | Ongoing, per screen |
| Look and feel: devotional palette; the temple supplies logo and colours (§7) | ◐ | **Staging branding** (`feat/brand-iskcon-look`, ADR 0014): temple maroon/coral, Noto Serif headings, mantra strip, logo, darśana photo on sign-in, Founder-Ācārya footer; swap contract in `apps/web/public/brand/README.md`. **Pending:** the temple's original files (SVG logo, photo) for production |

## 5. Proposed sequence

**Principles:** finish a milestone before starting the next one; land cross-cutting rules before the endpoints that need them; each increment is one or more PRs under ~400 lines; each ends deployed to staging.

| # | Increment | Closes | Depends on |
| --- | --- | --- | --- |
| **A0** | Review and merge PRs #1 → #2 → #3; move the users work to its own branch. **Progress:** #1 ✅ merged; #2 needs retargeting to `main`; #3 waits on #2; the users work is safe on `rescue/users-work`, not yet on `feat/m0-admin-users` | Housekeeping | — |
| **A1** | CI: add lint, typecheck, format and dependency review to `ci.yml`; rename the job; turn on branch protection for `main` requiring green CI (a GitHub setting the developer changes). **Progress:** ✅ done (PR #7 merged 2026-12-13; branch protection on, admins included) | M0 CI | — |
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
| **E4** | Dashboards/alerts as code (`observability/`), runbooks; commit `openapi.json` + OpenAPI diff, coverage gates and preview deploys in CI | M4 / §9–11 | — |
| **E5** | A11y/perf pass, remaining E2E journeys, UAT, go-live | M4 | all, Q6 |

**An alternative I'd reject:** carrying on with M2 hierarchy (C1) now because PRs #1–#3 build momentum there. It leaves the admin unable to manage or revoke access (A2–A3), and it postpones consent (B4), which every later screen has to respect. Retrofitting masking across finished screens costs more than building it first.

**Worth considering:** A1 (CI checks) and E3's production pipeline are scheduled late in the master spec, but they protect everything else. A1 is cheap and is placed first. Moving E3 earlier is a decision for you.

## 6. Open questions that block increments

| Question (master spec §2) | Blocks |
| --- | --- |
| Q1 Bhakti Steps meaning | D2 (seeding the indicator) |
| ~~Q2 Leaders edit contact details?~~ | **Answered (ADR 0015):** leaders edit all fields of members in scope |
| ~~Q3 More than one BV at a time?~~ | **Answered (ADR 0015):** one active BV; `membership_one_active_bv` already enforces it |
| Q4 Domain + DNS owner | E3 |
| Q5 Data-protection contact | E2 |
| Q6 First two administrators | E5 (and the production bootstrap of the first admin user) |

## 7. Known deviations from the master spec

| Deviation | Recorded in |
| --- | --- |
| `org_unit` and `membership` built in M0 instead of M2 | ADR 0006 #1 |
| Minimal `person` in M0 | ADR 0006 #2 |
| Infra by hand until M4 | ADR 0006 #4 |
| `observability/` (dashboards and alerts as code) deferred to M4 (E4); only the wiring is in M0 | **No ADR yet** |
| Generated OpenAPI client in `packages/shared` deferred until a mobile client needs it; the web app shares the Zod schemas directly | **No ADR yet** |
| CI has no separate build step (§11 lists build). Turbo builds the shared packages before every task (`^build`), E2E builds the web bundle, typecheck covers the API, and the deploy's Docker build compiles the API after merge | **No ADR yet** (decided in PR #7) |
| Faro moved to M1 | ADR 0006 #5 |
| Circle above Sector (spec amended) | ADR 0013 |
| Module named `users`; the master spec §4 says `admin` | **No ADR yet** |
| `UsersPage` placeholder says "M1"; the master spec says M0 | **No ADR yet** (admin-users OPEN-1) |
