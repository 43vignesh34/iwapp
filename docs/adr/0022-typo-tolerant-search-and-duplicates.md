# 0022. Typo-tolerant search and the duplicate check, with pg_trgm

- **Status:** Accepted
- **Date:** 2026-12-23

## Context

M1 B3. The spec wants search "by name, phone or email, with typo tolerance" using `pg_trgm` (§3, §4), and a duplicate check "by phone, email and fuzzy name before saving" (§3, journey 4). It doesn't set thresholds, say how a check that looks beyond the adder's scope avoids leaking data, or say whether a likely duplicate blocks the save.

## Decision

1. **`pg_trgm`** is created by migration 0008 (`CREATE EXTENSION IF NOT EXISTS`). It's a trusted extension, so the database owner (`iwapp_migrator`) may create it; Neon supports it. GIN trigram indexes on the two name columns also speed up `ILIKE '%…%'`.
2. **Typo tolerance is per word.** A name matches when **every word typed** starts, or nearly matches (trigram similarity ≥ 0.4), some word of the legal or display name. Measured on Postgres 17:
   - radika→radhika 0.5, krisna→krishna 0.5, sarma→sharma 0.44: found;
   - gopi→gopal 0.375, unrelated words 0: not found.
   - Whole-name word similarity (`<%`) was rejected by measurement: "Radika" vs "Radhika Sharma" is only 0.5, while "test bv" vs "Test Other Leader" is 0.625.
3. **One search box, three kinds:** 4+ digits → part of a phone number; otherwise email contains, or the name rule above. The same as Users (ADR 0017 #4), and the users list gets the same name rule (ADR 0017 #9 deferred it to here). Results never leave the searcher's scope.
4. **The duplicate check looks at everyone, archived included,** because the duplicate is often in another BV. It answers with **basic details only** (display name, BV, why it matched), which every signed-in user may already see (ADR 0015), plus `canOpen` (whether the asker may open the profile). Same phone (normalised) ranks first, then same email, then legal-name similarity ≥ 0.5. At most 5.
5. **A likely duplicate warns; it doesn't block.** Namesakes are common. The adder decides. Linking the duplicate as a spouse (journey 4) needs family links (M2).
6. **Who:** whoever may add members (`member.list`: leaders and admins).

## Alternatives rejected

- **Block the save on a likely duplicate.** Two real people called Radha Krishnan would be impossible to add.
- **Duplicate check only within the adder's scope.** Misses the most common case: someone already registered in another BV.
- **Full-text search (`tsvector`).** Built for words in documents, not typos in names.

## Consequences

- **Transliteration variants are still missed** (laxmi/lakshmi 0.27). Revisit with a phonetic match if leaders report it.
- **Visibility (B4):** phone and email search must skip people who hid those fields from leaders (as ADR 0017 already noted).
- At 10,000 people the per-word comparison scans the scoped rows in milliseconds; the trigram indexes help the `ILIKE` part.
