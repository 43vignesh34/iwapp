# 0027. No groups: only the hierarchy and the Gita course

- **Status:** Accepted
- **Date:** 2027-01-02
- **Changes:** ADR 0025 (group joins are dropped)

## Context

The master spec gave the app general groups (services, initiatives, yatras, harinama and courses), with owners, co-owners and join requests. On 2027-01-02 the developer decided these don't belong in the app: it covers circles, sectors, Bhakti Vrikshas and the Gita course.

## Decision

1. **There are no groups.** The `grp` table, group memberships, owners, co-owners, the Groups screens and group join requests are all dropped.
2. **The Gita course stays** (sessions, attendance, engagement). It gets its own tables instead of being a kind of group. Who starts a course, who joins and who sees it are decided in its own spec (D1).
3. **`membership` is only for hierarchy units.**

## Alternatives rejected

- **Keep the general groups table and use it only for courses.** It would carry kinds, owners and rules that nothing uses.
- **Hide groups in the UI but build them anyway.** Work and personal data with no purpose.

## Consequences

- Roadmap C3 is dropped. C7 no longer waits for it, and D1 needs only C1.
- The master spec, the roadmap and `member-requests.md` are amended with this ADR.
- No code changes: groups were never built. The unused `owner` and `facilitator` values in the `membership_role` enum stay until D1 settles the course tables.
- This narrows the PRD (2.2 and 5.2, groups and initiatives). The reviewer should know.
