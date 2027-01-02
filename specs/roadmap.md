# IWApp MVP roadmap and traceability

- **Status:** Accepted 2026-12-06 (sequence in §5 approved). The gate in §1 applies to every scope or spec change.
- **Date:** 2026-12-06. **Last reconciled:** 2026-12-20 (PRs #2, #3, #9–#11 merged; §2, A0, M2 rows, §7)
- **Source of truth:** `specs/IWApp_MVP_Technical_Spec.md` (the "master spec"; §n and line numbers refer to it)
- **Evidence base:** `main` at `a176381` (PRs #1–#5 and #7–#11 merged; none open), branch `rescue/users-work`, ADRs 0001–0016 on `main`, and the staging deploy runs of 2026-12-20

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
| ❌ | Dropped, with the ADR that decided it |
| 📝 | Specified (a feature spec exists), not built |
| ⬜ | Not started |
| ◐ | Partly done (see notes) |
| ⏸ | Deliberately deferred by an ADR |

## 2. Where we are today (snapshot)

- `main` holds the initial commit (most of M0, part of M1) and every PR so far:
  - **2026-12-11:** #4 (this roadmap), #1 (Circle above Sector)
  - **2026-12-13:** #5 (roadmap reconcile), #7 (A1 CI checks), #8 (A1 roadmap row)
  - **2026-12-19:** #9 (ISKCON Whitefield look, ADR 0014), #10 (Units screen for everyone, BV members with basic details, Unit column, leaders edit in scope: ADR 0015), #11 (tab-count fix)
  - **2026-12-20:** #2 (leadership posts, migration 0004), #3 (leader required, migration 0005, ADR 0016). `main` was merged into each before review; #3's ADR was renumbered 0014 → 0016
- `main` is protected: every change needs a PR with green "Test" and "Dependency review". **No PRs are open.**
- **Staging** deployed every merge successfully, including migrations 0004 and 0005 on 2026-12-20. The deploy doesn't seed, and staging was last seeded before #2, so **no one holds a leadership post on staging yet** (follow-up below). The `org_unit` CHECK is still `NOT VALID` until the contract migration. The first staging admin was inserted by hand ([`docs/deploy/staging.md`](../docs/deploy/staging.md) §10).
- **Local dev databases** created before #2 may hold the posts table from an earlier branch checkout; `pnpm seed --reset` now works again, since #2 is on `main`.
- **The users work** (`GET /users/:id`, changes to `errors.ts`, `policy.ts` and `deploy.yml`, and a learning-log row) is saved on branch `rescue/users-work`, as the 12-07 stash commit `80186cc`. It was built on PR #3's old commit, which `main` now has as a squash, so only `80186cc^1..80186cc` is the users work: cherry-pick that onto a fresh `feat/m0-admin-users` from `main`.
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
| **Users and invites: API** | ✅ | `GET /users` (cursor list; search by name, login email or partial phone, within scope), `GET /users/:id` (with name and locality), `POST /users` (leaders in scope; only admins grant Admin). ADR 0017; A2 PR 1 (`feat/m0-users-api`). Matrix rows and integration tests, including the simultaneous-add race |
| **Users and invites: Admin screen** (§7 "Admin: users") | ✅ | `specs/features/admin-users.md`, ADR 0017. "Users with app access": list with search in the URL, Load more, detail page (PR #16); Add user form with scoped member picker, prefilled email, admin-only Admin checkbox, errors by field; E2E: a BV leader adds a login, desktop + 360 px, axe (A2 PR 3) |
| **Login on the member profile,** instead of Users screens (§7; spec amended) | ✅ | ADR 0030. **API (PR 1):** `GET /members/:id/login`, `?login=` filter on `GET /members` (none, invited, active, disabled, admin), search by login email; matrix rows. **Web (PR 2):** Login card, filter; removes the Users pages, `GET /users` and `GET /users/:id`; E2E journeys moved to the profile |
| **Disable user, revoking all sessions** (§6 line 229) | ✅ | `specs/features/disable-user.md`, ADR 0018: leaders in scope and admins disable; only admins disable admins; never yourself; enable again. **API (A3 PR 1):** `POST /users/:id/disable` and `/enable` with If-Match; status, session revocation and audit row in one transaction; `version` + ETag on the detail; matrix rows; integration tests incl. the double-click race. **Web (A3 PR 2):** Disable (with confirm) and Enable on the login page, hidden on your own login and on admins' logins for non-admins; 412/409 reload with a message; component tests; E2E: a BV leader adds, disables and re-enables a login, desktop + 360 px, axe |
| Policy engine skeleton, `authorize()`, `/me` capabilities | ✅ | `modules/policy`, ADR 0011 |
| Permission matrix + endpoint coverage test | ✅ | `apps/api/test/permission-matrix.int.test.ts` |
| Seed generator v1 | ✅ | `packages/seed`. Builds Circle → Sector → BV (3 × 3 × 4 = 48 units) since PR #1 |

### M1 Members

| Deliverable | Status | Evidence / notes |
| --- | --- | --- |
| Member list (scoped) and profile | ◐ | **Built:** `GET /members` (admin all, leader by unit scope), `GET /members/:id`, ADR 0012; E2E checks a BV leader's scope. The list is a table with a Unit (BV) column; leaders edit members in scope (ADR 0015). **Missing:** profile tabs for family, memberships, progress and history (§7 line 298); members seeing immediate family (§6 line 235). These need family (M2) and progress (M3) |
| Member self-service: correct own contact details (journey 5) | ◐ | **Built:** `PATCH /members/:id` for own display name, locality, email and phone, with `If-Match` and audit; E2E covers "corrects own phone number". **Missing:** the rest of journey 5 (line 101), seeing own family and memberships; editing own personal fields (needs full `person` columns, B1) |
| Full `person` columns (§5: initiated name, gender, DOB/birth year, hometown, workplace, kc_since_year, WhatsApp, notes, guardian) | ✅ | **API built (B1 PR 1):** migration 0007, `GET`/`PATCH /members/:id` carry every field plus `editable`; members change own contact and personal fields, leaders in scope all (`member.updateAll`); `specs/features/member-profile.md`, ADR 0020. **Web (B1 PR 2):** profile grouped into Contact, Personal, Spiritual and work, Notes; the edit form shows only what `editable` allows; component tests M0 minimal `person` (ADR 0006 #2); expand-only migration |
| Create a member (admin; leader → auto-added to their unit) | ✅ | **API built (B2 PR 1):** `POST /members` (Idempotency-Key), leaders into a BV in scope (their only BV by default); ADR 0021. **Web (B2 PR 2):** Add member form (BV picker, Idempotency-Key), E2E: a BV leader adds a member |
| Archive a member | ✅ | **API built (B2 PR 1):** archive/unarchive with If-Match; archived people leave lists and counts; refused while leading or with a usable login; ADR 0021. **Web (B2 PR 2):** Archive (confirm) / Unarchive on the profile, Archived badge, Show archived switch; E2E archive and back |
| Duplicate check: phone, email, fuzzy name (journey 4) | ◐ | **API built (B3 PR 1):** `GET /members/duplicates`, across everyone, basic details only; warns, doesn't block; ADR 0022. **Web (B3 PR 2):** the Add member form warns with the candidates and saves on "Add anyway"; E2E covers it. Journey 4's "link as spouse" needs Family (M2) |
| Search with typo tolerance (`pg_trgm`) | ✅ | **API built (B3 PR 1):** migration 0008; every typed word starts or nearly matches (≥ 0.4) a name word; also email and partial phone; users list too. **Web (B3 PR 2):** "Search by name, phone or email" |
| Consent capture: `person_consent`, notice version, method (journey 6) | ✅ | **API built (B4a):** give, withdraw (journey 6), no-consent profiles flagged but visible (developer's choice); ADR 0023. **Web (B4 web):** consent panel (online consent with the notice, paper consent by leaders, withdraw), `/privacy` notice (draft; needs Q5); E2E journey 6 |
| Field visibility: `person_visibility` + masking | ✅ | **API built (B4a):** levels per group, masking in one place, no blind edits, phone/email search respects it; matrix rows; ADR 0023. **Web:** "who can see my details", "Hidden by the member", hidden fields not offered for editing |
| Minors: guardian link and guardian consent; contact fields admin-only | ✅ | **API built (B4b):** possibly-under-18 rule, contact admin-only, adult guardian link, guardian's consent only; seed minors; ADR 0024. **Web:** Minor badge, guardian shown or flagged, guardian picker |
| **Parents add their own children** (scope change, ADR 0031; spec amended) | 🔍 | **API (PR 1):** `GET` and `POST /children`, guardian access until 18, `guardian` consent, notice to the BV's leaders (migration 0013); matrix rows. **Web (PR 2):** My children on your own profile, consent and visibility on the child's; E2E |
| Audit log write path | ✅ | `modules/audit`, append-only (migration 0001) |
| Audit log view: `GET /audit`, Admin → Audit screen | ✅ | B5: `GET /audit` (admins only, newest first, keyset cursor, `?entityId`), Admin → Audit screen with readable changes, "Change history" link on profiles for admins; matrix row; E2E |
| Faro (browser telemetry) | ✅ | B6: `@grafana/faro-web-sdk` + tracing 2.16.0, lazy-loaded and only when `VITE_FARO_URL` is set at build (otherwise dropped entirely); errors, Web Vitals, `traceparent` on /api calls; no user identity, no console capture, query strings scrubbed; CSP allows `*.grafana.net`. **Developer step:** create the Frontend Observability app and set `FARO_URL` (docs/deploy/staging.md §9) |

### M2 Structure

| Deliverable | Status | Evidence / notes |
| --- | --- | --- |
| `org_unit` tree: Circle → Sector → BV, kind rules | ✅ | PR #1 (merged 2026-12-11), ADR 0013, migration 0003. Staging reseeded in the new shape. **Follow-ups:** a contract migration `VALIDATE CONSTRAINT org_unit_parent_kind_rule`; fix the stale "sectors (parent NULL)" comment in `db/src/schema/hierarchy.ts` |
| Leadership posts (Program Director, Supervising Preacher) | ◐ | **Built:** PR #2 (merged 2026-12-20), `leadership_post`, migration 0004; post holders' scope is every unit, so they see and edit every member (ADR 0015). Test account `preacher@iwapp.test`. **Missing:** posts on screen (Units page, Unit column), assigning or handing over a post, and a holder on staging (reseed or insert) |
| Leader required, enforced at commit | ✅ | PR #3 (merged 2026-12-20), ADR 0016, migration 0005: three deferred constraint triggers. **Not covered** (ADR 0016): a post never filled isn't flagged; the go-live checklist must fill both |
| Leader scopes (recursive CTE, per request) | ✅ | `hierarchy/repo.ts`, `plugins/actor-scope.ts` |
| Hierarchy API: `/units` tree with counts, create a unit with its leader, rename, move, archive, **handover** (journeys 1, 7) | ✅ | ADR 0015: read-only `GET /units`, open to every signed-in user, flat with parent, leaders and roll-up member count. **ADR 0026, PRs #39 to #43:** create with leader, rename, move a BV, archive, handover, several leaders per unit. **Left out:** unarchive, appointing the two posts. **Dropped:** moving a sector (ADR 0029) |
| `/units/{id}/members?depth=all` | ◐ | **Built (ADR 0015):** direct members, basic details (display name, role), open to every signed-in user, cursor-paginated. **Missing:** `depth=all` |
| ~~Groups: `grp` table, owners, roles~~ | ❌ | Dropped (ADR 0027): the app covers the hierarchy and the Gita course only |
| Memberships with history: join/leave, end dates, `/members/{id}/memberships` | ◐ | Table has history columns; no API |
| Family links: `relationship`, inverse derivation, `/members/{id}/family` | ⬜ | Member "request a link, admin approves" (§6) |
| Hierarchy explorer screen | ◐ | **Built (ADR 0015):** Units screen for everyone, one tab each for circles, sectors and BVs, with leader and counts; each unit opens its members (names and roles). **Missing:** the two leadership posts at the top, drill-down to members |
| Family graph view (Cytoscape.js) | ⬜ | Cytoscape is a new dependency: ask first |
| ~~Groups list and detail screens~~ | ❌ | Dropped (ADR 0027) |
| **Scope change (ADR 0025):** account requests: request access, approve by linking or creating, limits on repeat requests | ◐ | **Built:** PRs #46 to #49 (`specs/features/member-requests.md`). **Missing:** repeat-request limits. Master spec amended 2026-12-31 (§1 D2, §6 sign-in and permissions, §5 `member_request`). Repeat-request limits wait on **Q5**; until then a declined request is deleted (ADR 0028) |
| **Scope change (ADR 0025):** BV move requests, approvals, leader swap, past members (journey 8) | 📝 | `specs/features/member-requests.md`. Needs handover (C1, done) and the Requests page (C6). Group joins dropped (ADR 0027) |

### M3 Engagement

| Deliverable | Status | Evidence / notes |
| --- | --- | --- |
| Courses: `course`, enrolment, sessions (`course_session`) | ⬜ | Own tables, not groups (ADR 0027). Needs a spec |
| Attendance grid, bulk PUT (journey 3) | ⬜ | Mobile-first, tap targets |
| Engagement view: attended / total, first and last, % | ⬜ | Domain unit tests (§10) |
| Progress indicators (admin-configured) + records (journey 2) | ⬜ | Blocked in part by **Q1** |
| Admin → Indicators screen | ⬜ | |
| Directory: filters (unit, leader, locality, engagement, progress), saved filters, `/directory/search` | ⬜ | Builds on the M1 search |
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
| Cursor pagination on every list (§7) | ✅ | Members and users (A2); each new list must follow |
| `If-Match` on writes (§7) | ✅ | Members PATCH; each new write endpoint must follow |
| **`Idempotency-Key` on retried POSTs** (§7) | ✅ | A4: `specs/features/idempotency-key.md`, ADR 0019. **API built (A4 PR 1):** `idempotency_key` table (migration 0006), `plugins/idempotency.ts` (claim in one statement; replay, 409 running, 422 reused, 400 invalid; 2xx stored 24 h), `POST /users` opts in; integration tests incl. the race and per-user keys. Each new create POST must opt in. **Web (A4 PR 2):** `api()` takes `idempotencyKey`; Add user reuses one key while the values are unchanged (retry, double click) and makes a new one when they change; component test proves it |
| Audit row in the same transaction for personal-data writes (§6) | ✅ | Each new write must follow |
| Permission matrix: every endpoint × 6 personas incl. field masking (§10) | ◐ | Coverage test exists; masking arrives with visibility |
| Rate limits: 300/min API, 10/min sign-in (§6) | ✅ | |
| Helmet, HSTS, CSP (§6) | ✅ | `plugins/security.ts` |
| Contract test: OpenAPI diff in CI (§10) | ⬜ | E4. Needs the generated `openapi.json` committed first |
| Coverage gates: 85% domain/services, 75% web (§10) | ⬜ | |
| E2E: all eight journeys (journey 8 added by ADR 0025), desktop + 360 px, axe (§10) | ◐ | Journey 5 only |
| WCAG 2.1 AA, 360 px first (§7) | ◐ | Ongoing, per screen |
| Look and feel: devotional palette; the temple supplies logo and colours (§7) | ◐ | **Staging branding** (`feat/brand-iskcon-look`, ADR 0014): temple maroon/coral, Noto Serif headings, mantra strip, logo, darśana photo on sign-in, Founder-Ācārya footer; swap contract in `apps/web/public/brand/README.md`. **Pending:** the temple's original files (SVG logo, photo) for production |

## 5. Proposed sequence

**Principles:** finish a milestone before starting the next one; land cross-cutting rules before the endpoints that need them; each increment is one or more PRs under ~400 lines; each ends deployed to staging.

| # | Increment | Closes | Depends on |
| --- | --- | --- | --- |
| **A0** | Review and merge PRs #1 → #2 → #3; move the users work to its own branch. **Progress:** ✅ done (#2, #3, #13 merged 2026-12-20) | Housekeeping | — |
| **A1** | CI: add lint, typecheck, format and dependency review to `ci.yml`; rename the job; turn on branch protection for `main` requiring green CI (a GitHub setting the developer changes). **Progress:** ✅ done (PR #7 merged 2026-12-13; branch protection on, admins included) | M0 CI | — |
| **A2** | Users: list/search/detail/add, for admins and leaders in scope (`specs/features/admin-users.md`, ADR 0017). **Progress:** ✅ done (PRs #14, #15, #16 and A2 PR 3) | M0 users | A0 |
| **A3** | Disable and enable a user + revoke sessions; Admin → Users "Disable" (`specs/features/disable-user.md`, ADR 0018). **Progress:** ✅ done (spec PR, A3 PR 1 API, A3 PR 2 web) | M0 users, §6 line 229 | A2 |
| **A4** | `Idempotency-Key` for create POSTs (`specs/features/idempotency-key.md`, ADR 0019). **Progress:** ✅ done (spec PR, A4 PR 1 API, A4 PR 2 web) | Cross-cutting | — |
| — | **M0 complete** | | |
| **B1** | Full `person` columns (expand migration) (`specs/features/member-profile.md`, ADR 0020). **Progress:** ✅ done (B1 PR 1 API, PR 2 web) | M1 | A0 |
| **B2** | Create and archive member (+ leader auto-add) (`specs/features/add-archive-member.md`, ADR 0021). **Progress:** ✅ done (B2 PR 1 API, PR 2 web) | M1 | B1, A4 |
| **B3** | `pg_trgm` search + duplicate check (`specs/features/search-duplicates.md`, ADR 0022). **Progress:** ✅ done (B3 PR 1 API, PR 2 web); journey 4's link-as-spouse waits for Family (M2) | M1 | B1 |
| **B4** | Consent + visibility + masking + minors (ADR 0023). **Progress:** ✅ done (B4a, B4b API; B4 web); privacy notice wording waits for Q5 | M1, journey 6 | B1 |
| **B5** | Audit view (`GET /audit`, screen). **Progress:** ✅ done (B5 PR) | M1 | — |
| **B6** | Faro in the web app. **Progress:** ✅ done (B6 PR); needs `FARO_URL` set to send data | M1 (ADR 0006) | — |
| — | **M1 complete** | | |
| **C1** | Hierarchy API: units tree, create with leader, handover, rename, move, archive (journeys 1, 7). **Built:** PRs #39 to #43 (`specs/features/manage-hierarchy.md`, ADR 0026). The notice to a BV whose member is promoted was built with the Requests page (C6). Left out: unarchive, the two posts. Dropped: moving a sector (ADR 0029) | M2 | A0 |
| **C2** | Hierarchy explorer screen. **Progress:** Units screen built early (PR #10); posts at the top and drill-down still to do | M2 | C1 |
| ~~**C3**~~ | ~~Groups + group memberships with history~~ Dropped (ADR 0027) | — | — |
| **C4** | Family links + family panel; complete journey 4 | M2 | B3 |
| **C5** | Family graph view (Cytoscape: dependency approval) | M2 | C4 |
| **C6** | Account requests (ADR 0025, `specs/features/member-requests.md`). Scope change from the 2026-12-30 review. **Built:** PRs #46 to #49, with the promotion notice left over from C1 (H42). Repeat-request limits wait on Q5; until then a declined request is deleted (ADR 0028) | M2 (scope change) | A2, B3, B4 |
| **C7** | BV move requests, leader swap, past members (journey 8) | M2 (scope change) | C1, C6 |
| — | **M2 complete** | | |
| **D1** | Courses, sessions, attendance grid, engagement (journey 3) | M3 | C1 |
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
| Q5 Data-protection contact | E2; C6's limits on repeat requests (legal basis for remembering declined requesters, ADR 0025) |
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
| Read-only slices of C1 and C2 (Units screen, `/units`, `/units/{id}/members`) built during M1, before M0 and M1 are complete | ADR 0015 |
| Every signed-in user sees the unit tree and each unit's members' names and roles (spec A5, D5 and §6 amended) | ADR 0015 |
| Leaders edit all profile fields of members in scope (Q2 answered; spec §6 amended) | ADR 0015 |
| Module named `users`; the master spec §4 says `admin` | **No ADR yet** |
| `UsersPage` placeholder says "M1"; the master spec says M0 (it's M0; the placeholder goes in A2) | ADR 0017 #10 |
| Leaders view and add logins for members in scope; only admins grant Admin (spec D2, §6 amended) | ADR 0017 |
| The users module reads `person` in a join (reads only, never writes) | ADR 0017 #7 |
| Leaders disable logins in scope, and disabled logins can be enabled again (spec §6 amended) | ADR 0018 |
| Archiving keeps memberships; refused while leading or with a usable login (spec silent) | ADR 0021 |
| The duplicate check warns but doesn't block, and looks beyond the adder's scope with basic details only | ADR 0022 |
| No groups, services, initiatives, yatras or harinama (PRD 2.2 and 5.2 narrowed; spec amended) | ADR 0027 |
| Account requests are deleted once answered; no repeat limits until Q5 | ADR 0028 |
| Only BVs move; sectors never do (spec amended) | ADR 0029 |
| No Users screens: the login is on the member profile (spec amended) | ADR 0030 |
| Parents add their own children, with no approval (spec amended) | ADR 0031 |
| Children have no email account, so they don't sign in (assumption A12 added) | ADR 0030 |
| `Idempotency-Key` is optional and applies only to create POSTs (spec §7 says "a retried POST"; it doesn't say which or whether it's required) | ADR 0019 |
