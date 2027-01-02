# Feature spec: Typo-tolerant search and the duplicate check (M1 B3)

- **Status:** Built with defaults for review (ADR 0022)
- **Date:** 2026-12-23
- **Roadmap:** B3 (M1)
- **Parent spec:** master spec §3 Members (duplicate check) and Directory (search with typo tolerance), §4 (`pg_trgm`), journey 4

## Search (`GET /members?q=`)

| You type | It matches |
| --- | --- |
| 4+ digits (spaces, `+ - ( )` allowed) | part of the phone number |
| anything else | contact or login email contains it (ADR 0030), or every word you typed starts or nearly matches a word of the name |

Within your scope, as before. "Radika" finds Radhika; "Krisna" finds Krishna.

## Duplicate check (`GET /members/duplicates?legalName=&phone=&email=`)

- Leaders and admins. At least one of the three.
- Looks across everyone, archived included. Returns up to 5: display name, BV, reason (`phone`, `email`, `name`), archived, `canOpen`.
- Never returns phone numbers or emails.

## Web

- Members search box: "Search by name, phone or email".
- Add member: before saving, check for duplicates. If any, show them (with a link when `canOpen`) and two buttons: **Add anyway** and **Cancel**.

## Tests

Integration: typo search in scope only, email and partial phone search, duplicates by phone (any format), email and name, cross-BV candidate not openable, no contact details in the answer, 400 with nothing to check, 403 for members. Matrix row. Component tests in the web PR.
