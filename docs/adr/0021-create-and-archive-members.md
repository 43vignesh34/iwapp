# 0021. Adding and archiving members

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

M1 B2. The spec says admins and leaders create members, a leader's new member is "auto-added to the leader's unit" (§6), and profiles can be archived (§3). It doesn't say which unit when a leader leads several, what archiving does to memberships or logins, or who may archive. Built with defaults for veto, as the developer asked (2026-12-23).

## Decision

1. **Who adds:** admins anyone, anywhere (or into no unit); leaders into a Bhakti Vriksha in their scope (`member.create`). The `members.create` capability now includes leaders.
2. **Which unit:** `unitId` names the BV; it must be an active Bhakti Vriksha (400 `UNIT_NOT_A_BV`). A leader whose scope holds exactly one BV may leave it out: that is "auto-added to the leader's unit". A leader over several BVs must pick (400 `UNIT_REQUIRED`).
3. **`POST /members` honours Idempotency-Key** (ADR 0019). The duplicate check (phone, email, fuzzy name) comes with B3.
4. **Archiving sets `status = archived` and nothing else.** Memberships and history stay, so unarchiving restores the person as they were (status back to `active`). Archived people are left out of the member list (unless `includeArchived=true`), unit member lists and unit counts.
5. **Archiving is refused while the person:**
   - leads a unit or holds a post (409 `MEMBER_LEADS`): hand over first (ADR 0016);
   - can still sign in (409 `MEMBER_HAS_LOGIN`): disable the login first. That keeps the users module the only writer of logins (ADR 0017 #7).
6. **Who archives:** leaders in scope and admins (`member.archive`), the same people who edit every field. Archive and unarchive are actions with `If-Match`, like disabling a login (ADR 0018).
7. **New memberships are written by the hierarchy module** (`addUnitMember` in its `index.ts`), inside the same transaction as the new person and the audit row.

## Alternatives rejected

- **Archiving ends memberships.** Cleaner counts, but then unarchiving can't restore them, and leaders lose the archived person from their scope.
- **Archiving also disables the login.** One step fewer, but the members module would write the users module's table.
- **Leaders add members to any unit kind.** Members belong in a Bhakti Vriksha; sectors and circles hold leaders.

## Consequences

- Every list that shows people must leave out archived ones; the member list, unit member list and counts do so now.
- Unarchiving sets `active`, losing an earlier `moved` or `inactive`. Revisit if those statuses get their own workflow.
