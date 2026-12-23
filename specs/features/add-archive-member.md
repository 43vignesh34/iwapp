# Feature spec: Add and archive members (M1 B2)

- **Status:** Built with defaults for review (ADR 0021)
- **Date:** 2026-12-23
- **Roadmap:** B2 (M1)
- **Parent spec:** master spec §3 Members ("create … archive"), §6 Permissions ("Create a member"), §7 (`Idempotency-Key`, `If-Match`)

## Who can do what

| | Admin | Leader (own scope) | Member |
| --- | --- | --- | --- |
| Add a member | Anywhere, or into no unit | Into a BV in scope (their only BV by default) | No |
| Archive / unarchive | Anyone | In scope | No |

## API

- `POST /members` (Idempotency-Key): name, display name, locality, optional profile fields, optional `unitId`. 201 + `MemberDetail`. Errors: 400 `UNIT_REQUIRED`, `UNIT_NOT_A_BV`, field codes from B1; 404 `UNIT_NOT_FOUND`; 403 out of scope.
- `POST /members/:id/archive` and `/unarchive` (If-Match). 200 + `MemberDetail`. Errors: 409 `MEMBER_LEADS`, `MEMBER_HAS_LOGIN`, `MEMBER_ALREADY_ARCHIVED`, `MEMBER_NOT_ARCHIVED`; 412 stale.
- `GET /members?includeArchived=true` lists archived people too; by default they're left out (also from unit lists and counts).
- Person, membership and audit row in one transaction.

## Web

- Members page: **Add member** (with `members.create`) → form (names, locality, phone, email, BV when the leader has several or is an admin) → the new profile. A **Show archived** switch.
- Profile (`editable: all`): **Archive** with a confirm; **Unarchive** on an archived profile; an "Archived" badge.

## Tests

Policy rows; integration (auto-BV, pick-a-BV, out of scope, not a BV, admin no unit, member refused, idempotent retry, archive hides and unarchive restores, refused while leading or with a login, 412, twice); matrix rows for all three endpoints; component tests and E2E in the web PR.
