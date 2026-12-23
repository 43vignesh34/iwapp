# 0019. Idempotency-Key: optional, per user, stored in Postgres for 24 hours

- **Status:** Accepted
- **Date:** 2026-12-21

## Context

The master spec (§7) says "a retried POST carries an `Idempotency-Key` header, so mobile retries never create duplicate records". It doesn't say how the server behaves. Roadmap A4 puts this in before more create endpoints arrive (B2, create member).

The problem: a phone sends "add this member", the server saves it, and the answer is lost on a bad network. The phone retries. Without protection, that's two members.

There is an IETF draft for this header ([draft-ietf-httpapi-idempotency-key-header](https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/)), and Stripe's API popularised the pattern. We follow both.

## Decision

1. **The header is optional.** A POST without it works exactly as today. Making it required would break every existing client and test for little gain; the web app and the future mobile app send it.
2. **Opt-in per route.** Only POSTs that _create_ something use it: `POST /users` now, `POST /members` in B2. Not sign-in or refresh (their own rules) and not disable/enable (`If-Match` already makes a retry safe: the second gets 409 or 412).
3. **Keys belong to one user.** The stored key is `(user_id, key)`, so one user can never replay, or even detect, another user's request.
4. **What the server does with a key:**

   | Situation                                             | Answer                                                                              |
   | ----------------------------------------------------- | ----------------------------------------------------------------------------------- |
   | New key                                               | Run the request. A 2xx answer is stored; anything else isn't, so a retry runs again |
   | Same key, same request, finished                      | The stored answer again, with `Idempotent-Replayed: true`. Nothing runs twice       |
   | Same key, still running                               | 409 `IDEMPOTENCY_KEY_IN_USE`                                                        |
   | Same key, different request (other path or body)      | 422 `IDEMPOTENCY_KEY_REUSED`                                                        |
   | Key empty, over 255 characters or not printable ASCII | 400 `INVALID_IDEMPOTENCY_KEY`                                                       |

5. **Stored in Postgres**, in a technical table `idempotency_key` (ADR 0009: no `version` or `updated_*`). One database (ADR 0002), so no Redis.
6. **Kept for 24 hours.** After that a key counts as new. A row stuck "running" for over 60 seconds (the server crashed mid-request) is treated as abandoned.
7. **Not in the same transaction as the business write.** The key is claimed before the handler runs and completed after it. If the server dies between the two, a retry after 60 seconds runs again. For `POST /users` the unique indexes then answer 409 rather than creating a duplicate.

## Alternatives rejected

- **Required on every POST.** Breaks today's clients for a protection most requests never need.
- **Claim and complete the key inside the service's own transaction.** Exactly-once even through a crash, but every service would have to take the key and share its transaction. Too invasive for a 60-second crash window. Revisit if a create endpoint has no unique constraint to fall back on.
- **Keys shared across users.** Simpler lookup, but a guessed key would replay someone else's response, personal data included.
- **Redis or an in-memory cache.** A second store to run, or lost on every Cloud Run restart and not shared between instances.

## Consequences

- **Good:** a retry on a bad network can't create a second login or member.
- **Bad:** stored answers contain personal data (a new login's email) for up to 24 hours. The table is never logged, expired rows are ignored, and a nightly purge comes with `nightly.yml` (M4). Erasure (M4) must clear it too.
- **Each new create endpoint** opts in with one line of route config and a test.
