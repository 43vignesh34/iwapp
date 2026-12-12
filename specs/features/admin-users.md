# Feature spec: Admin → Users (list, search, detail, add)

- **Status:** Draft, for review
- **Date:** 2026-12-06
- **Parent spec:** `specs/IWApp_MVP_Technical_Spec.md`: D2 (sign-in), §5 `app_user`, Authentication, Frontend screens ("Admin: users")
- **Related ADRs:** 0010 (sessions), 0011 (authorization), 0012 (members API conventions)

Items marked **OPEN** need a decision before build. Each has a recommendation, but the developer decides. Record the decisions in an ADR.

---

## 1. Goal

Admins can see who has access to IWApp, find a specific account quickly, and give a congregation member access, all from one page and without touching the API by hand.

## 2. Background: what a "user" is

- A **member** (`person`) is someone in the congregation. A **user** (`app_user`) is a **login account** that belongs to exactly one member. Most members never have one.
- "Inviting" a user **sends nothing**. It inserts an `app_user` row with `status = 'invited'` and the login email, linked to a person. The admin tells the person through their own channel to sign in with Google.
- On the person's first Google sign-in with that email, the API stores `google_sub` and sets `status = 'active'`. Nobody gets an account automatically.

```
add user ──► invited ──(first Google sign-in)──► active ──(admin disables: out of scope)──► disabled
```

## 3. Scope

### In scope

| # | Story |
| --- | --- |
| U1 | As an admin, I see a list of all users: name, login email, status, admin badge and last login. |
| U2 | As an admin, I search the list by **name**, **login email** or **phone**. |
| U3 | As an admin, I click a user to open their detail page, and I can bookmark or share that URL. |
| U4 | As an admin, I add a user by picking a member, entering their login email and choosing whether they're an admin. Clear errors explain why it failed. |
| U5 | Non-admins never see the menu item or the pages, and the API refuses them anyway. |

### Out of scope (later specs)

- Disabling or re-enabling a user, and the session revocation that goes with it (Authentication in the parent spec)
- Changing `isAdmin` after creation
- Cancelling or resending an invite
- Sending invitation emails (needs an email provider; the spec doesn't ask for it)
- `Idempotency-Key` support for POSTs (a cross-cutting gap, tracked separately)

## 4. API

All endpoints are under `/api/v1` and **admin-only**. The existing policy actions `user.list`, `user.view` and `user.invite` have no rule, so `authorize()` allows them for admins only ([policy.ts](../../apps/api/src/modules/policy/policy.ts)).

### 4.1 `GET /users`: list and search (change to the existing endpoint)

**Query** (`UserListQuerySchema`, in `packages/shared`), the same shape as `MemberListQuerySchema`:

| Param | Rule |
| --- | --- |
| `q` | optional, trimmed, 1–100 chars |
| `limit` | 1–100, default 50 |
| `cursor` | optional, opaque |

**Search semantics:** see OPEN-3.

| `q` looks like | Matches |
| --- | --- |
| a phone number (digits, spaces, `+`) | normalise with `members/domain/phone.ts`, then **exact** match on `person.phone_e164` |
| anything else | case-insensitive *contains* on `person.legal_name`, `person.display_name` or `app_user.email` |

**Order and pagination:** keyset on `(person.legal_name, app_user.id)`, using the cursor shape from ADR 0012. Fetch `limit + 1` rows.

**Response** (`UserListResponseSchema`): `{ items: UserSummary[], nextCursor: string | null }`

```
UserSummary = {
  id, personId,
  displayName,          // from person (join)
  email,                // the LOGIN email (app_user.email), not person.email
  isAdmin, status, lastLoginAt
}
```

The list never contains the phone number. You can search by phone, but the list doesn't show it (data minimisation, ADR 0012).

**SQL shape:** `app_user INNER JOIN person ON person.id = app_user.person_id`, plus the filter, keyset predicate, `ORDER BY` and `LIMIT`. See OPEN-4 about the module boundary.

**Change from today:** the current list returns up to 500 rows with no cursor and no names. This replaces it, and the response shape changes. The web app is the only client, so that's acceptable.

### 4.2 `GET /users/:id`: detail (exists, extend the response)

- `params.id` is `z.uuid()`, so a malformed id gives 400. This is already built.
- **Response** (`UserDetail`): everything in `UserSummary`, plus `createdAt` and the linked member's `locality`. It also returns `ETag: "<version>"`, ready for the disable and edit work later.
- 404 `USER_NOT_FOUND` if there's no such user.

### 4.3 `POST /users`: add a user (exists)

**Body:** `InviteUserBodySchema`, moved to `packages/shared`: `{ email, personId, isAdmin = false }`. The email is lowercased.

**Server checks**, in order, inside one transaction:

| Check | Result if it fails |
| --- | --- |
| The actor is an admin | 403 |
| The body is valid (email format, uuid) | 400 with field `errors` |
| The person exists | 404 `PERSON_NOT_FOUND` |
| The email isn't already used by another user | 409 `EMAIL_TAKEN` |
| The person has no user yet | 409 `PERSON_HAS_ACCOUNT` |
| CSRF header matches the cookie | 403 |

On success: insert `app_user` (`status = 'invited'`), insert an `audit_log` row (`user.invite`) **in the same transaction**, and return **201** with `UserDetail`.

The unique indexes `app_user_email_key` and `app_user_person_id_key` are the real guarantee. Two admins submitting at the same moment must still get a clean 409, never a 500. **Test this.**

### 4.4 Logging and PII

- The logger already drops the query string (`telemetry/logger.ts`), so `?q=9876543210` is never logged. That's a hard reason why search **must** be a query parameter: `GET /users/by-email/<email>` would put PII into every log line.
- Request bodies (email) aren't logged. Pino redaction covers `email` and `phone` keys.

## 5. Web app

Feature folder: `apps/web/src/features/users/` (`api.ts`, `pages.tsx`, `AddUserForm.tsx`, plus tests). Remove `UsersPage` from `features/members/pages.tsx`.

### 5.1 Routes

| Path | Screen | Guard |
| --- | --- | --- |
| `/admin/users` | List + search | `users.manage` (already exists) |
| `/admin/users/new` | Add user | `users.manage` |
| `/admin/users/$id` | Detail | `users.manage` |

The search term goes in the URL as `/admin/users?q=radha` (TanStack Router search params). Then the back button and bookmarks keep the search.

### 5.2 List screen (360 px first)

- A search box, debounced 300 ms like the members page. A "Add user" button.
- Each row is a card on mobile and a table row on wider screens: display name, login email, a status badge (`invited` / `active` / `disabled`), an "Admin" badge, and last login ("Never" if null).
- The whole row is a link to `/admin/users/$id`, so it's keyboard-accessible.
- A "Load more" button driven by `nextCursor` (`useInfiniteQuery`).
- Empty states: "No users yet" versus "No users match 'xyz'".

### 5.3 Detail screen

- All `UserDetail` fields, plus a link to the member profile (`/members/$personId`).
- Errors: 404 → "No such user" with a link back to the list. 400 (a hand-edited URL) → the same message.

### 5.4 Add user screen

- **Member**: a searchable `Select` fed by `GET /members?q=` (`membersListQuery`). It shows "Display name (Bhakti Vriksha)" and stores `personId`. The admin never sees a UUID.
- **Login email**: `TextInput`, validated with the shared schema.
- **Admin access**: `Checkbox`, unchecked by default, with helper text explaining what admin means.
- The submit button is disabled while the request is in flight, which prevents duplicate submits.
- On success: invalidate `['users','list']` and navigate to the new user's detail page with a confirmation: "Added. Ask {name} to sign in with Google using {email}."
- **Error mapping:**

| Code | Shown |
| --- | --- |
| `EMAIL_TAKEN` | under the **email** field: "Another user already has this email." |
| `PERSON_HAS_ACCOUNT` | under the **member** field: "This member already has a login." |
| `PERSON_NOT_FOUND` | under the **member** field: "This member no longer exists. Pick again." |
| 400 field errors | under the matching field |
| anything else | an alert at the top (`LoadError`) |

React Hook Form + `zodResolver` with the shared schema. Watch the input/output types (`.transform`, `.default`).

## 6. Tests

| Level | What |
| --- | --- |
| Unit (Vitest) | The "does `q` look like a phone" classifier; cursor encode/decode reused |
| Integration (Testcontainers) | Search by name, login email and phone; pagination across 2 pages with no duplicates or gaps; detail 404; add → 201 + audit row; each 409; **concurrent duplicate add → one 201, one 409** |
| Permission matrix | Rows for `GET /users?q=`, `GET /users/:id` and `POST /users` × every role the parent spec lists (Testing table): anonymous (401), member, leader in scope, leader out of scope, Program Director or Supervising Preacher (all 403), admin (allowed). Program Director and Supervising Preacher are **not** admins (A10) |
| Component (RTL + MSW) | List renders and searches; row click navigates; form: success, each error lands under the right field, client-side validation |
| E2E (Playwright, desktop + 360 px, axe) | Admin adds a user → sees them listed as `invited` → opens the detail page |

## 7. OPEN decisions

| # | Question | Recommendation |
| --- | --- | --- |
| OPEN-1 | Milestone: the parent spec puts "users and invites" in **M0**, but the `UsersPage` placeholder says **M1**. Which is right? | Treat it as finishing M0 scope |
| OPEN-2 | Button and page wording: "Add user" or "Invite user"? | "Add user", since no email is sent |
| OPEN-3 | Phone search: exact match after normalisation, or *contains*? | Exact, because partial phone search invites fishing through PII |
| OPEN-4 | The users repo joins `person`, which the members module owns. Is a direct join OK, or should it go through `members/index.ts`? | A direct DB join is fine (the schema lives in `db/`, a shared package). Write it down in an ADR so the boundary rule is explicit |
| OPEN-5 | Can an admin add **another admin**? | Yes, but it should be audited, which it already is |
| OPEN-6 | Should the login email default to the member's `person.email` when one exists? | Prefill it but keep it editable, since the Google account may differ from the contact email |
| OPEN-7 | The parent spec requires "an admin disabling a user revokes all of that user's sessions" (Authentication), and lists "users and invites" in M0. This draft defers disabling. Is that deferral acceptable, and in which milestone does disabling land? | Accept the deferral for this feature, but schedule disabling as the very next spec. Until it exists, there's no way to cut off a leaked or departed admin |
| OPEN-8 | The parent spec makes **directory** search typo-tolerant (`pg_trgm`). Should **user** search be typo-tolerant too? | Not yet: `ILIKE` contains is enough for a few dozen accounts. Revisit when the directory gets `pg_trgm` in M1 |

## 8. Delivery

Three small PRs, each under about 400 lines:

1. **API:** shared schemas, list/search with cursor, detail response, permission-matrix rows, integration tests.
2. **Web: list + detail:** routes, list with search, detail page, component tests.
3. **Web: add user:** form, error mapping, component tests, E2E.

**Developer writes** (learning mode): the join + search query (PR 1), `UserListQuerySchema` (PR 1), the permission-matrix rows (PR 1), and the add-user form (PR 3).
