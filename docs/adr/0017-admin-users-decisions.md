# 0017. Admin → Users: leaders add logins in their scope, and other decisions

- **Status:** Accepted
- **Date:** 2026-12-20

## Context

Before building Admin → Users (roadmap A2), the developer reviewed the open decisions in `specs/features/admin-users.md` one at a time on 20 Dec.

One answer **overrides the master spec**. §6 says only admins "manage users", and D2 says "an admin invites each user". The developer wants leaders to share that work, so the admin isn't the bottleneck for every login.

## Decision

1. **Leaders add logins for members in their scope.** That's the same scope they already see and edit (ADR 0015):
   - A BV leader adds logins for people in their BV.
   - A circle or sector leader adds logins for anyone under their unit.
   - The Program Director and the Supervising Preacher can add a login for anyone in a unit, since their scope is every unit.
   - Admins can add a login for anyone, including people in no unit.
2. **Only an admin can make someone an admin.** A leader can't tick "Admin", and the API refuses `isAdmin: true` from a non-admin with a 403. This is a separate policy action, `user.grantAdmin`, which has no non-admin rule.
3. **Leaders see the Users page, limited to logins in their scope.** The list and the detail page use the same scope as the Members page. Admins see every login.
4. **Search by phone matches partial numbers, but only inside the searcher's scope.** A leader can already see phone numbers in their scope, so partial matching shows them nothing new. This follows need-to-know (DPDP Act data minimisation).
5. **The button says "Add user", not "Invite user".** No email is sent: the person who adds the login tells the person to sign in with Google.
6. **The login email is prefilled from the member's contact email.** It stays editable, and **any address is accepted**, not only Gmail:
   - A Google account can sit on any email, including Workspace or Yahoo addresses.
   - A login that doesn't match a Google account never activates, so a wrong address does no harm.
7. **The users module may read the `person` table directly, in a join, but never write to it.**
   - This is the usual modular-monolith rule: a module owns the writes to its tables, and others may read them.
   - It bends the boundary rule in ADR 0001, for reads only.
8. **Disabling a login (§6 line 229) is the very next feature (A3), not part of this one.**
9. **User search is plain (`ILIKE` contains) for now.** Typo tolerance (`pg_trgm`) comes when Members search gets it in M1 (B3).
10. **This is M0 work.** The "M1" label on the placeholder page is wrong.

## Alternatives rejected

- **Admins only, as the spec says.** Every login would wait on one or two admins.
- **Gmail-only login emails.** That would lock out people who sign in with Google using another address.
- **Exact-match phone search.** It protects nothing extra once results are limited to the searcher's scope, and it's harder to use.
- **Read names through `members/index.ts`.** Search and paging across two modules would need two queries and in-memory merging.

## Consequences

- **Good:** leaders can onboard their own people. Admin rights stay with admins.
- **Bad:** more people can create logins, so the audit log matters more. Every add already writes an `audit_log` row naming who did it.
- **Phone search needs visibility checks later.** When field visibility lands (B4), phone search must skip people who hid their phone from leaders. Otherwise a search would reveal that the number exists.
- **A3 must decide who can disable a login:** admins only, or leaders in scope too.
- **When someone moves out of a leader's scope,** their login stays as it is. Only who can see it changes.
- **Master spec amended:** D2, §6 Authentication ("Ask an admin to invite you"), and the §6 Permissions table ("manage users").
