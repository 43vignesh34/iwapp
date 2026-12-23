# 0023. Consent and field visibility

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

M1 B4. Spec §5 defines `person_consent` and `person_visibility` (field groups contact, personal, work, spiritual; levels private, leaders, admins; default leaders). §6 says leaders see contact and personal fields "if the member's visibility is leaders", admins see them "unless the member set private", and withdrawing consent "hides the optional fields at once and flags the profile for review" (journey 6). It doesn't say what happens before anyone has consented, or who may record or change these.

## Decision

1. **No consent recorded yet: everything stays visible, and the profile is flagged** ("No consent recorded"), so leaders collect consent over time. Decided by the developer on 2026-12-23 (option "Everything, flagged"). DPDP duties start in May 2027.
2. **Field groups** (shared `GROUP_OF_FIELD`):
   - contact: email, phone, WhatsApp;
   - personal: gender, date of birth or birth year, hometown;
   - work: workplace;
   - spiritual: initiated name, year connected.
   - Names, locality, status and units are basic: visible to anyone who may open the profile.
3. **Who sees a group:**
   - the member always;
   - admins unless `private`;
   - leaders in scope only at `leaders` (the default when no row exists).
4. **Withdrawn consent:** leaders in scope see no optional field and no notes. Admins still see everything not `private`, to review the profile. The flag is the consent status itself (`withdrawn`), shown on the profile.
5. **Masking happens once, in the service's `toDetail`;** hidden fields come back `null`, and `hidden` lists the groups (and `notes`), so the screen can say "hidden by the member".
6. **Nobody edits a field they can't see** (403 `FIELD_HIDDEN`), so a leader can't overwrite a number blind.
7. **Search respects it:** phone and email search on Members and Users skip people whose contact details the searcher may not see (closes the consequence noted in ADR 0017 and 0022).
8. **Who records what:**
   - Consent: the member online (`self`); a leader in scope or an admin for paper or in-person consent (`paper`, `leader`).
   - Withdrawal: the member, or a leader in scope or an admin on their request.
   - Visibility: the member only (admins may set it on their behalf). Leaders never set it.
   - Each action writes an audit row.
9. **State, not `If-Match`, guards these writes:** a second consent → 409 `CONSENT_ALREADY_GIVEN` (backed by a partial unique index); withdrawing none → 409 `NO_ACTIVE_CONSENT`; `PUT /visibility` is idempotent.

## Alternatives rejected

- **Hide optional fields until consent is recorded.** Strict, but leaders would lose every phone number until paper forms were collected. The developer chose the flagged option.
- **Mask in each route.** One forgotten route would leak; one function can't be forgotten.
- **Leaders set visibility.** It's the member's choice about their own data.

## Consequences

- **Minors (B4b)** add: contact fields admin-only for under-18s, and consent recorded on the guardian's behalf.
- **The privacy notice text** (version `2026-12-v1`) needs the temple's data-protection contact (Q5) before launch.
- **Lists stay unmasked because they carry no contact fields.** Any future list that adds one must apply the same rule.
