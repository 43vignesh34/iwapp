# 0020. Full member profile fields, and who may change which

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

M1 B1 adds the rest of spec §5's `person` columns. The spec lists the columns but leaves open some details: gender values, how a date of birth and a birth year relate, who may edit the new fields, and who may read leaders' notes. The developer asked for M1 to be built in one go with defaults listed for veto (2026-12-23).

## Decision

1. **Columns, all optional** (data minimisation, §6): `initiated_name`, `gender`, `dob`, `birth_year`, `hometown`, `workplace`, `kc_since_year`, `whatsapp_e164`, `notes`, `guardian_person_id`. Expand-only migration 0007.
2. **Date of birth decides the birth year.** Sending `dob` sets `birth_year` to its year. A birth year alone stores an approximate age (spec A7). A database CHECK refuses a mismatch; nothing may be in the future.
3. **Who changes what:**
   - **A member, on their own profile:** contact and personal fields (spec §6): display name, locality, email, phone, WhatsApp, gender, date of birth or birth year, hometown.
   - **A leader in scope, or an admin:** every field (ADR 0015), adding legal name, initiated name, workplace, year connected, notes. A new policy action, `member.updateAll`.
4. **Gender is `male` or `female`, or not recorded** (null). Matches how the congregation addresses people (prabhu, mataji); "not recorded" covers everyone else.
5. **Notes:** leaders and admins write them. The member can **read** notes about themselves (DPDP right of access, spec §6 "members can see their own data"). Notes are never logged.
6. **The profile response says what the viewer may change:** `editable: all | own | none`, from the same policy rules. Field-level rights depend on the viewer and the person, which `/me` can't express. This is the per-resource answer ADR 0018 #8 deferred.
7. **`guardian_person_id` is added now, used in B4** (minors), so B4 needs no second migration on `person`.

## Alternatives rejected

- **Members edit every field of their own profile.** The spec limits them to contact and personal fields; a member shouldn't rewrite a leader's notes or their initiated name.
- **Hide notes from the member.** Simpler, but conflicts with the right of access.
- **Store age instead of birth year.** It goes stale every year.

## Consequences

- **Visibility (B4) builds on this:** the same fields fall into the field groups contact, personal, work and spiritual, and masking hides them per the member's choice.
- **Notes appear in the audit log's old/new values.** The audit log is admin-only and in the database, never in logs.
