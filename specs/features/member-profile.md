# Feature spec: Full member profile (M1 B1)

- **Status:** Built with defaults for review (ADR 0020)
- **Date:** 2026-12-23
- **Roadmap:** B1 (M1)
- **Parent spec:** master spec §3 Members, §5 `person`, §6 Permissions ("Edit profile fields"), A7

## Goal

A profile holds everything spec §5 lists, and each person can change what they're allowed to.

## Fields

| Field | Who changes it | Notes |
| --- | --- | --- |
| Display name, locality | Member, leader, admin | Required |
| Email, phone, WhatsApp | Member, leader, admin | Phones normalised to E.164 |
| Gender | Member, leader, admin | `male`, `female` or not recorded |
| Date of birth / birth year | Member, leader, admin | A date sets the year; a year alone = approximate |
| Hometown | Member, leader, admin | |
| Legal name, initiated name | Leader, admin | |
| Workplace, year connected to KC | Leader, admin | |
| Notes | Leader, admin | The member can read them; never logged |

"Leader" = a leader in scope (ADR 0015). Post holders count as leaders over every unit.

## API

- `GET /members/:id` returns every field, plus `editable: all | own | none`.
- `PATCH /members/:id` (If-Match, as before) accepts every field. A leader-only field from a member → 403, and nothing is saved. New 400 codes: `INVALID_WHATSAPP`, `DOB_IN_FUTURE`, `YEAR_IN_FUTURE`, `BIRTH_YEAR_MISMATCH`.
- Every change is audit-logged in the same transaction (unchanged).

## Web

The profile shows the fields in groups (Contact, Personal, Spiritual and work, Notes). The edit form shows only the fields the viewer may change (`editable`).

Under **Units**, a Bhakti Vriksha the person leads is listed once, as Leader, not also as Member. Someone who leads a sector or circle still shows the Bhakti Vriksha they belong to.

**Login card (ADR 0030):** for admins, and leaders with the member in scope. It shows the login email, status, Admin badge and last sign-in, with Add login, Disable and Enable. An archived member can't be given a login. Members don't see the card.

**My children (ADR 0031):** on your own profile, if you are an adult. It lists the children you are the guardian of and has **Add my child**: name, date of birth, and agreeing to the privacy notice. A likely double is questioned, with **Add anyway**. On your child's profile you can edit, give or withdraw consent, and choose who sees what.

**Member list:** a Login filter (everyone, no login, invited, active, disabled, admins). The search and this filter are kept in the URL, so Back from a profile returns to the same list.

## Tests

Unit: dob/birth-year rules, leader-only field detection, the `member.updateAll` rule. Integration: member edits own fields, member refused leader-only fields, leader edits all, mismatched year and future date refused, bad WhatsApp refused, audit row. Component and E2E: in the web PR.
