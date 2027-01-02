# Feature spec: Disable and enable a login

- **Status:** For review
- **Date:** 2026-12-21
- **Roadmap:** A3 (M0)
- **Parent spec:** master spec §5 `app_user` and `user_session`, §6 Authentication (line 229) and Permissions, §7 API conventions (`If-Match`) and "Admin: users"
- **Decisions:** ADR 0018. Builds on ADR 0010 (sessions), 0011 (policy) and 0017 (Users).

> **Changed by ADR 0030 (2027-01-02).** Disable and Enable are on the Login card of the member's profile. The rules and the API here still apply.

## 1. Goal

Someone who shouldn't sign in any more can be switched off at once, by an admin or by their leader, and switched back on if that was a mistake.

## 2. Lifecycle

```
add user ──► invited ──(first Google sign-in)──► active
                │                                   │
                └────────────► disabled ◄───────────┘
                                   │
                    enable ────────┴──► active (has signed in before) or invited (never has)
```

## 3. Who can do what

| | Admin | Leader (own scope), post holders included | Member |
| --- | --- | --- | --- |
| Disable or enable a login | any login | logins of members in scope | no |
| ...when the login is an admin's | yes | **no** | no |
| ...when the login is your own | **no** | **no** | no |

## 4. Stories

| # | Story |
| --- | --- |
| D1 | On a login's page I press **Disable**, confirm, and it shows `disabled`. That person is signed out everywhere at once. |
| D2 | A disabled person who tries to sign in sees "This account has been disabled." (exists today). |
| D3 | On a disabled login I press **Enable**, and it goes back to `active` or `invited`. |
| D4 | I never see Disable on my own login, or on an admin's login unless I'm an admin. |

**Not in this feature:** changing "Admin" on an existing login; deleting a login; emailing the person.

## 5. API

### 5.1 Policy

| Action | Rule for non-admins (admins always pass) |
| --- | --- |
| `user.disable` | the login's person is in scope (same as `user.invite`) |
| `user.grantAdmin` | no rule (admin-only). Also checked when the **target** login is an admin |

"Not yourself" isn't a permission, it's a business rule, so the service checks it for everyone, admins included.

### 5.2 `GET /users/:id` (exists; small change)

- `UserDetail` gains `version`.
- The response sends `ETag: "<version>"`, as the members API does.

### 5.3 `POST /users/:id/disable` and `POST /users/:id/enable`

- **Headers:** `If-Match: "<version>"` (required).
- **Body:** none.
- **Response:** 200 with `UserDetail` and the new `ETag`.

**What happens, in order:**

| Step | If it fails |
| --- | --- |
| Signed in, CSRF | 401 / 403 |
| `If-Match` present and a number | 428 `IF_MATCH_REQUIRED` / 400 `INVALID_IF_MATCH` |
| The actor leads something (`user.list`) | 403 |
| The login exists | 404 `USER_NOT_FOUND` |
| The person is in scope (`user.disable`) | 403 |
| The target is an admin and the actor isn't (`user.grantAdmin`) | 403 |
| The target isn't the actor | 409 `CANNOT_DISABLE_SELF` |
| The version matches | 412 `VERSION_MISMATCH` |
| Disable: not already disabled. Enable: currently disabled | 409 `USER_ALREADY_DISABLED` / 409 `USER_NOT_DISABLED` |

**In one transaction:**
- **Disable:** set `status = 'disabled'` and bump `version`; revoke all the user's sessions (auth module, through its `index.ts`); audit `user.disable` with `status: {old, new}`.
- **Enable:** set `status` to `active` if they have signed in before (`last_login_at` is set), otherwise `invited`, and bump `version`; audit `user.enable`.

The version check sits in the `UPDATE ... WHERE version = $expected`, so two people pressing at once get one 200 and one 412.

## 6. Web app

**Login detail page (`/admin/users/$id`):**
- **Disable** (red, outline) when the login isn't disabled; **Enable** when it is.
- Hidden when the login is your own, or is an admin's and you can't grant Admin (`users.grantAdmin`).
- Disable opens a confirm dialog: "Disable {name}'s login? They'll be signed out everywhere and can't sign in until someone enables it." Buttons: **Cancel**, **Disable**.
- Enable needs no confirm.
- After either, the page shows the new status, and the users list is refreshed.

**Error messages (shown at the top of the page):**

| Code | Text |
| --- | --- |
| 412 `VERSION_MISMATCH` | Someone else changed this login. The page now shows the latest; try again if you still need to. (The page reloads the login.) |
| 409 `USER_ALREADY_DISABLED` / `USER_NOT_DISABLED` | Same text and reload as 412 |
| 403 | You can only change logins for members in your units. |
| anything else | the server's message |

## 7. Tests

| Level | What |
| --- | --- |
| Unit | `user.disable` policy rows: admin, leader in scope, leader out of scope, member |
| Integration | Disable: 200, status, every session revoked, audit row, the old cookie now gets 401; enable back to `active` and to `invited`; leader out of scope 403; leader disabling an admin 403; disabling yourself 409 (admin too); stale `If-Match` 412; missing `If-Match` 428; already disabled 409; two disables at once (one 200, one 412) |
| Permission matrix | `POST /users/{id}/disable` and `/enable` on a Dwarka member's login: member 403, leaderOutOfScope 403, the rest 200 |
| Component | Buttons shown and hidden by the rules in §6; confirm dialog; 412 message and reload |
| E2E (desktop + 360 px, axe) | A BV leader disables a login in their BV, sees `disabled`, then enables it again |

## 8. Delivery

Two PRs after this one:

1. **API:** policy, repo, service, routes, `version` + ETag on detail, matrix rows, integration tests.
2. **Web:** buttons, confirm dialog, errors, component tests, E2E.

Each updates the roadmap A3 row.
