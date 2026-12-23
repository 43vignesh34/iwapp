/**
 * What a search box entry means (Members and Users; admin-users spec §5.2). Pure, no I/O.
 *
 * Only digits and phone punctuation, with at least 4 digits → part of a phone number. Stored
 * phones are E.164 ("+919845012345"), so we match on digits only. Partial matches are allowed
 * because results never leave the searcher's scope (ADR 0017 #4). Anything else is text.
 */
export type Search = { kind: 'phone'; digits: string } | { kind: 'text'; text: string };

const MIN_PHONE_DIGITS = 4;

export function classifySearch(q: string): Search {
  const digits = q.replace(/\D/g, '');
  if (/^[\d\s+\-()]+$/.test(q) && digits.length >= MIN_PHONE_DIGITS) {
    return { kind: 'phone', digits };
  }
  return { kind: 'text', text: q };
}
