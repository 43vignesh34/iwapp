# 0018. Disabling a login: leaders in scope, never yourself, admins only for admins

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

The master spec (§6 line 229) says "an admin disabling a user revokes all of that user's sessions". It doesn't say whether leaders may disable, whether a login can be switched back on, or what happens to someone who disables themselves. ADR 0017 left the first question to A3.

On 21 Dec the developer chose: **leaders in scope can disable, as well as admins** (option A). Leaders already add logins in their scope (ADR 0017 #1), so they should be able to take them away too.

## Decision

1. **Leaders disable logins of members in their scope; admins disable any login.** It's the same scope as adding a login, so a BV leader can disable logins only in their BV.
2. **Only an admin can disable an admin's login.** A leader could otherwise lock an admin out.
3. **Nobody can disable their own login, not even an admin.** This also means the last admin can never lock everyone out. The API answers 409 `CANNOT_DISABLE_SELF`.
4. **Disabling does three things in one transaction:**
   - sets `app_user.status` to `disabled`;
   - revokes every session the user has;
   - writes an `audit_log` row (`user.disable`).

   The user's next request already fails, because every request checks the user is still active (ADR 0010). Revoking the sessions as well stops a refresh token from being used later.

5. **An invited login can be disabled too.** That's how you cancel an invite you made by mistake.
6. **A disabled login can be enabled again, under the same rules.** It goes back to `active` if the person has signed in before (a Google `sub` is stored), otherwise to `invited`. This is an addition to the spec, so a mistaken disable is never permanent.
7. **Two action endpoints, not a PATCH:** `POST /users/:id/disable` and `POST /users/:id/enable`. Both need `If-Match` (spec §7).
8. **The web app works out which buttons to show from `/me`.** The API still checks every rule.

## Alternatives rejected

- **Admins only (option B).** Every disable would wait on an admin, which is the workload ADR 0017 set out to avoid.
- **`PATCH /users/:id` with `{ status }`.** Status isn't a free-form field: each change has its own rule and its own side effects (revoking sessions). An endpoint per action keeps the rules and the audit entries clear.
- **No re-enable.** A wrong click would need a new login, and the history would be split across two rows. The unique indexes on person and email would block that anyway.
- **A per-login `allowedActions` list in the API response.** Cleaner for the UI, but it's a new pattern. Not worth it for two buttons; revisit if more per-row actions arrive.

## Consequences

- **Good:** leaders can clean up their own logins. No one can lock out the last admin.
- **Bad:** more people can disable logins, so the audit log matters. Every disable and enable writes a row naming who did it.
- **When someone moves out of a leader's scope,** that leader can no longer disable their login. Only an admin, or a leader whose scope now covers them, can.
- **Master spec amended:** §6 line 229 and the §6 Permissions row for users.
