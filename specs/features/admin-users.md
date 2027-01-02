# Feature spec: Users (list, search, detail, add)

- **Status:** Approved decisions, for final review
- **Date:** 2026-12-06, rewritten 2026-12-20 after the open-decision review
- **Roadmap:** A2 (M0)
- **Parent spec:** master spec D2, §5 `app_user`, §6 Authentication and Permissions, §7 "Admin: users"
- **Decisions:** ADR 0017. Also relies on ADR 0011 (policy), 0012 (cursors, 403), 0013 (posts) and 0015 (scope, leader edits).

> **Changed by ADR 0030 (2027-01-02).** The Users screens (§6) are replaced by a Login card on the member's profile, and the list and search (§5.2) by the login filter and search on Members. `GET /members/{id}/login` replaces §5.3. The rules in §3, and adding a login (§5.4), still apply.

## 1. Goal

Admins and leaders can see who can sign in, find a login quickly, and let a member sign in, without touching the API by hand.

## 2. What a "user" is

- A **member** (`person`) is someone in the congregation records. Most members never sign in.
- A **user** (`app_user`) is a **login**: one Google email that lets one member sign in.
- **Adding a user sends nothing.** It saves a login with `status = 'invited'`. The person who added it tells the member to sign in with Google. On that first sign-in, the status becomes `active`.

```
add user ──► invited ──(first Google sign-in)──► active ──(disable: next feature, A3)──► disabled
```

## 3. Who can do what

| | Admin | Leader (own scope) | Program Director, Supervising Preacher | Member |
| --- | --- | --- | --- | --- |
| See the Users page | all logins | logins of members in scope | logins of anyone in a unit | no |
| Open a login's detail | any | in scope | anyone in a unit | no |
| Add a login | for anyone | for members in scope | for anyone in a unit | no |
| Tick "Admin" | yes | **no** | **no** | no |

- **"In scope"** means the same as on the Members page: the person has an active membership in a unit the leader leads, or in any unit below it.
- **A post holder's scope is every unit** (ADR 0015), so it covers everyone who belongs to a unit.
- **Someone with no unit at all** is in no one's scope, so only an admin can see or add their login. That's the same as the Members page today.

## 4. Stories

| # | Story |
| --- | --- |
| U1 | I see a list of logins: name, login email, status, an Admin badge and last login. |
| U2 | I search by name, login email or phone. Typing part of a phone number works. |
| U3 | I click a login to open its detail page. The URL can be bookmarked. |
| U4 | I add a login by picking a member, checking the prefilled email and saving. Errors say exactly what's wrong. |
| U5 | Members never see the menu item or the pages, and the API refuses them anyway. |

**Not in this feature:** disabling a login (A3: `specs/features/disable-user.md`); changing "Admin" after creation; cancelling an invite; sending emails; `Idempotency-Key` (A4).

## 5. API

Every route is under `/api/v1`. Every rule goes through `authorize()`, and the scope filter runs in SQL.

### 5.1 Policy

| Action | Rule for non-admins (admins always pass) |
| --- | --- |
| `user.list` | the actor leads something (`isLeader`); the query filters by scope |
| `user.view` | the login's person is in scope |
| `user.invite` | the target person is in scope |
| `user.grantAdmin` | **no rule**, so admins only. Checked when the body has `isAdmin: true` |

**Capabilities for `/me`:**
- `users.manage` is given when `user.list` passes, which now includes leaders.
- A new capability, `users.grantAdmin`, is admin-only. It shows or hides the Admin checkbox.

### 5.2 `GET /users`: list and search (replaces today's list)

**Query** (`UserListQuerySchema` in `packages/shared`):
- `q`: optional, trimmed, 1–100 characters.
- `limit`: 1–100, default 50.
- `cursor`: optional.

**Search:**

| `q` looks like | Matches |
| --- | --- |
| only digits, spaces and `+ - ( )`, with at least 4 digits | the digits appear anywhere in `person.phone_e164` |
| anything else | name (`legal_name` or `display_name`) or login email contains it, ignoring case |

**Scope:** admins see every login. Everyone else, post holders included, sees only logins whose person is in their scope (the same `EXISTS` filter as `listMembers`).

**Order:** by name, then id, using a keyset cursor (ADR 0012). The query fetches `limit + 1` rows to know whether there's a next page.

**Response:** `{ items: UserSummary[], nextCursor: string | null }`

```
UserSummary = { id, personId, displayName, email, isAdmin, status, lastLoginAt }
```

- `email` is the **login** email (`app_user.email`).
- The list **never shows phone numbers**, even when you search by one.

**SQL:** `app_user JOIN person`, plus the scope filter, the search, the keyset condition, `ORDER BY` and `LIMIT`. The join reads `person` but never writes to it (ADR 0017 #7).

### 5.3 `GET /users/:id`: detail (exists; the response grows)

- **Response** (`UserDetail`): `UserSummary` plus `createdAt` and the member's `locality`.
- **Errors:**
  - 400 if the id isn't a UUID.
  - 404 `USER_NOT_FOUND`.
  - 403 if the login is out of the actor's scope.

### 5.4 `POST /users`: add a login (exists; the rule changes)

**Body** (moved to `packages/shared`): `{ email, personId, isAdmin = false }`. The email is lowercased, and any domain is accepted.

**What happens, in order:**

| Step | If it fails |
| --- | --- |
| CSRF check (a hook, before the route) | 403 |
| Signed in? | 401 |
| Body valid (email format, UUID) | 400 `VALIDATION_FAILED`, with field errors |
| The person exists | 404 `PERSON_NOT_FOUND` |
| The person is in the actor's scope (`user.invite`) | 403 |
| `isAdmin: true` and the actor isn't an admin (`user.grantAdmin`) | 403 |
| The email isn't taken | 409 `EMAIL_TAKEN` |
| The person has no login yet | 409 `PERSON_HAS_ACCOUNT` |

- **On success:** insert the `app_user` and an `audit_log` row (`user.invite`) **in one transaction**, and return **201** with `UserDetail`.
- **The two 409s come from the database's unique indexes,** so two people adding the same login at once get one 201 and one 409, never a 500.

### 5.5 Sign-in message

A Google account with no login sees "Ask your leader or an admin to add you" (master spec §6, amended).

### 5.6 Logging

- Search stays a query parameter. The logger drops query strings, so a phone number in `?q=` is never logged.
- Pino redaction already covers `email` and `phone`.

## 6. Web app

Feature folder: `apps/web/src/features/users/`. Remove the placeholder `UsersPage` from `features/members/pages.tsx`.

| Path | Screen | Shown when |
| --- | --- | --- |
| `/admin/users` | List and search | `users.manage` |
| `/admin/users/new` | Add user | `users.manage` |
| `/admin/users/$id` | Detail | `users.manage` |

The menu item keeps the label "Users". The path stays `/admin/users`, so existing links keep working.

**List (360 px first)**
- A search box, debounced 300 ms; the search term lives in the URL (`?q=`). An **"Add user"** button.
- A table with Name, Email, Status, Admin and Last login ("Never" if empty). Each name links to the detail page.
- "Load more" when `nextCursor` is set.
- Empty states: "No users yet" and "No users match ‘…’".

**Detail**
- Every `UserDetail` field, plus a link to the member's profile.
- 404 or 400 shows "No such user", with a link back to the list.

**Add user**
- **Member:** a searchable picker fed by `GET /members?q=`, shown as "Display name (Unit)". Leaders only see their own scope here, which matches what the API allows.
- **Login email:** prefilled from the member's contact email when there is one, and editable.
- **Admin:** a checkbox, shown only with `users.grantAdmin`, unchecked by default.
- **Save:** disabled while saving. On success, go to the new login's page and show "Added. Ask {name} to sign in with Google using {email}."

**Error messages:**

| Code | Where | Text |
| --- | --- | --- |
| `EMAIL_TAKEN` | email field | Another user already has this email. |
| `PERSON_HAS_ACCOUNT` | member field | This member already has a login. |
| `PERSON_NOT_FOUND` | member field | This member no longer exists. Pick again. |
| 403 | top of the form | You can only add logins for members in your units. |
| 400 field errors | matching field | the server's message |
| anything else | top of the form | the generic load error |

## 7. Tests

| Level | What |
| --- | --- |
| Unit | The "does `q` look like a phone" check; the policy rules for `user.*` |
| Integration | Search by name, email and partial phone; a leader's search never returns out-of-scope logins, even by phone; two pages with no gaps or repeats; detail 404 and 403; add: 201 plus an audit row, each 409, a leader adding out of scope (403), a leader sending `isAdmin: true` (403); two simultaneous adds (one 201, one 409) |
| Permission matrix | `GET /users`: member 403, everyone else 200. `GET /users/{id}` (a Dwarka member's login): leaderOutOfScope 403, member 403, the rest 200. `POST /users` (a Dwarka person without a login, new fixture): leaderOutOfScope 403, member 403, the rest 201 |
| Component | List renders and searches; Admin checkbox hidden for leaders; each error lands in the right place |
| E2E (desktop + 360 px, axe) | A BV leader adds a login for someone in their BV, sees it as `invited`, and opens its detail page |

## 8. Delivery

Three PRs, each under about 400 lines:

1. **API:** policy rules and capabilities, list and search with cursor, detail response, add-user scope, matrix rows, integration tests, sign-in message.
2. **Web, list and detail:** routes, list with search, detail page, component tests.
3. **Web, add user:** form, errors, component tests, E2E.

Each PR updates the roadmap A2 row.
