# 0024. Minors and guardians

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

M1 B4b. Spec §6: "a profile for anyone under 18 needs a linked guardian and the guardian's consent. Minors' contact fields are visible to admins only." §5 adds `guardian_person_id` (added in B1, ADR 0020 #7). The spec doesn't say how to judge age from a birth year alone, whether a missing guardian blocks the profile, or who links one. The roadmap noted this wasn't assigned to a milestone; it lands with B4.

## Decision

1. **Who counts as a minor:**
   - under 18 by date of birth;
   - **or possibly** under 18 when only a birth year is known (this year − birth year ≤ 18);
   - unknown age is not a minor.
   - Erring towards protection costs at most a year of admin-only contact details.
2. **A minor's contact group is hidden from leaders**, whatever the visibility setting, and phone and email search skip them for leaders. Admins and the minor see it.
3. **Guardians:** a leader in scope or an admin links one (`guardianPersonId`, a leader-only field). It must be another member, and an adult (400 `GUARDIAN_INVALID`).
4. **Consent for a minor is the guardian's:** recorded as `paper` or `leader`, never `self` (400 `CONSENT_METHOD`), and only once a guardian is linked (409 `GUARDIAN_REQUIRED`).
5. **A minor without a guardian is flagged, not refused** (the profile shows `isMinor` and `guardian: null`), as with consent (ADR 0023 #1): blocking would stop leaders recording children who come with a family member not yet in the app.
6. **The seed adds a few minors linked to guardians** (spec §10).

## Consequences

- **When a minor turns 18,** their contact details become visible to leaders automatically (the rule is computed, not stored).
- **The guardian's consent row doesn't name the guardian;** `recorded_by` and the linked guardian at the time say who. Add a column if auditors need it.
