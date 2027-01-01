# Work log

## Session 2026-12-19: Units screen and Unit column (PRs #10, #11)

### What shipped (live on staging)

- **Units** in everyone's side menu: Circles / Sectors / Bhakti Vrikshas, each its own table behind a tab, with leader and roll-up member count
- Clicking a unit lists its members: **name and role only**. No phone, email, locality, DOB or notes. Names aren't links (full profiles stay scoped)
- Members list became a table with a **Unit** column: their BV, or for someone in no BV the unit they lead, plus their title
- Leaders can edit members in their own scope; a BV leader edits only their BV
- Fix (#11): tab counts were clipped ("36" cut short) by Mantine's `circle` badge

### Decided (ADR 0015, spec amended)

| Question                                                   | Decision                                                                 |
| ---------------------------------------------------------- | ------------------------------------------------------------------------ |
| Q3: more than one BV at a time?                            | No. One active BV; `membership_one_active_bv` already enforced it        |
| Q2: can leaders edit members?                              | Yes, all fields, for members in their scope                              |
| Who sees Units and BV members?                             | **Everyone signed in**, basic details only. Overrides spec A5, D5 and §6 |
| Units layout                                               | Tabs (chosen over three stacked tables or a sub-menu)                    |
| Supervising Preacher / Program Director in the Unit column | Waits for PR #2 (`leadership_post`)                                      |

### Debugged

| Symptom                                                            | Cause                                                                                                                    | Lesson                                                        |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------- |
| "I don't see Units"                                                | Looking at **staging**, which runs only what's merged into `main`; the change was still uncommitted on the laptop        | Check _which_ app you're looking at before debugging the code |
| `pnpm e2e` failed in the DB setup                                  | Dev DB `iwapp` has `leadership_post` from the PR #2 branch; this branch's seed can't clear `person` past its foreign key | Switching branches doesn't switch the database's schema       |
| Web typecheck: `'id' does not exist in ParamsReducerFn<AnyRouter>` | `<Anchor component={Link}>` loses the router's types                                                                     | Use Mantine `renderRoot` (learning log)                       |
| Test found an extra "Units" heading                                | The profile page has its own "Units" `<h3>`                                                                              | Assert on the exact element (`level: 2`)                      |
| Tab badge showed "3…" for 36                                       | `circle` fixes the badge width to one character                                                                          | Check a new test would fail on the old code (`data-circle`)   |

### Concepts met

- Enforce privacy **in the query**, not the UI: hidden columns are never selected, and a test fails if a fourth field appears
- Two visibility levels for the same person: basic details for everyone (`unit.members`), full profile scoped (`member.read`)
- Recursive CTE for roll-up counts; `COUNT(DISTINCT)`; `DISTINCT ON` for one row per person
- Keyset pagination with a three-part cursor (role rank, display name, id)
- Staging = `main`; local = your working tree
- The menu is a chain: policy → capability → `/me` → `nav.ts` filter

### Git state at end

- `main` has #10 (`f45b293`) and #11 (`d91fc7e`); both deployed to staging. Run `git pull` locally to get #11
- Untracked, not committed: this file and `specs/features/`

### Open, pick up next time

1. **Next task: B1, full `person` columns.** Read spec §5 and §6, plan the columns and who may edit each
2. Dev DB `iwapp` still has `leadership_post` from PR #2; `pnpm seed --reset` will fail until #2 merges (or recreate the dev DB)
3. Privacy notice (M4) must say names and BVs are visible to all members (ADR 0015)
4. Should a member who withdraws consent drop out of the BV member lists? (ADR 0015 "Bad")

## Session 2026-12-05 to 2026-12-07

### By day

| Date              | What happened                                                                                                                                                                                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Before 12-05      | Built `GET /api/v1/users/:id` (routes, service, repo; `user.view` action; `bad_request` error kind). Already uncommitted when the session began                                                                                                    |
| **12-05**         | Debugged the `%20` 401 and the `/users/2` 400. Planned a "look up user by UUID" page. Learned about `packages/shared`, query keys and where the web pages live                                                                                     |
| **12-06**         | Members vs users; what "invited" means; how to add a user with curl. Changed the design to list → detail with search. Claude drafted `admin-users.md`; you challenged its fit with the master spec, which led to the roadmap. **Roadmap accepted** |
| **12-07** (today) | Moved the uncommitted work off the PR #3 branch: stash → new `chore/roadmap` from `main` → pop → staged only the roadmap files → commit `ebbead1` → push. Reviewed the PR contents; found §2 stale. Explained the roadmap and its numbering        |

### Debugged (12-05)

| Symptom                          | Cause                       | Lesson                                                                                                                   |
| -------------------------------- | --------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `POST /auth/test-login%20` → 401 | A trailing space in the URL | Read the logged `path` exactly. 401 rather than 404 because the auth hook runs before "no route matched"                 |
| `GET /users/2` → 400             | `params.id` is `z.uuid()`   | 400 = rejected at the boundary by design. Without it, Postgres would throw on `'2'::uuid` and the client would get a 500 |

### Concepts met

- Monorepo packages; `packages/shared` holds schemas both API and web use. Consumers read `dist/`, so rebuild shared after changes
- TanStack Query: query keys (cache labels) and `queryOptions`
- A member (`person`) vs a user (`app_user`, a login); the three layers: DB table, API module, wire schema
- "Invited" = an allowlisted email, never signed in. **No email is sent**
- CSRF double-submit (cookie + `x-csrf-token` header)
- Search belongs in the query string: the logger drops it, so PII stays out of logs
- Git (12-07): stash, branch from `main`, stage selected files, commit, push

### Decided (12-06)

- Users UI: list → detail, with search, not a "type a UUID" box
- Search users with `GET /users?q=`, not a separate "get by name" endpoint (names aren't unique)
- **Roadmap accepted** (`specs/roadmap.md`): finish M0 → M1 → M2 → M3 → M4. Gate: any spec change starts with a full read of the master spec

### Mistake and fix

- Claude drafted `specs/features/admin-users.md` after only keyword-searching the master spec. It missed "admin disabling a user revokes sessions" and two permission-matrix roles. Fixed in the draft; led to the roadmap and gate.

### Git state at end

- `chore/roadmap`: commit `ebbead1` (roadmap, CLAUDE.md rule, PR template), pushed; **PR not opened yet**
- Uncommitted on `chore/roadmap` (belongs elsewhere): users code, `errors.ts`, `policy.ts`, `deploy.yml`, learning-log line, `specs/features/`, this file
- PRs #1–#3 (hierarchy) open, unreviewed

### Open, pick up next time

1. Roadmap §2 is stale after the branch moves: fix before opening the PR, or in a follow-up?
2. Rename the roadmap steps (A0…E5 clash with the master spec's assumptions A1–A11)?
3. Open the roadmap PR, review, merge
4. Then A0: review and merge PRs #1 → #2 → #3
5. Move the users work to `feat/m0-admin-users`; re-verify `admin-users.md` through the gate
6. `errors.ts` lost `this.name = 'AppError'`: intentional?
