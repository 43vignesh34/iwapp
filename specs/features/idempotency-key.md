# Feature spec: Idempotency-Key on create POSTs

- **Status:** For review
- **Date:** 2026-12-21
- **Roadmap:** A4 (M0, cross-cutting)
- **Parent spec:** master spec §7 "Concurrency and retries", §6 (logs never hold personal data), §5 (tables)
- **Decisions:** ADR 0019. Builds on ADR 0002 (one database), 0009 (technical tables), 0010 (sessions).

## 1. Goal

If a create request is sent twice, because of a retry or a double click, only one record is created, and both callers get the same answer.

## 2. How a client uses it

```
POST /api/v1/users
Idempotency-Key: 0193b2c4-7d1e-7a00-9c3f-2b8e5f0a1d77
{ "personId": "…", "email": "radha@gmail.com" }
```

- Make one key (a UUID) per thing you're creating. Send the **same key** on every retry of it, and a **new key** for the next thing.
- The header is optional. Without it, the POST works as before.

## 3. Server behaviour

Only routes that opt in (`config: { idempotent: true }`): **`POST /users`** now; `POST /members` when B2 builds it.

| Situation | Answer |
| --- | --- |
| No header | Runs as today |
| Key invalid (empty, over 255 chars, not printable ASCII) | 400 `INVALID_IDEMPOTENCY_KEY` |
| New key for this user | Runs. A 2xx answer is stored for 24 h; any other answer isn't, so a retry runs again |
| Same key, same request, finished | The stored status, body and `ETag`, plus `Idempotent-Replayed: true`. The handler doesn't run |
| Same key, still running (under 60 s old) | 409 `IDEMPOTENCY_KEY_IN_USE` |
| Same key, different method, path or body | 422 `IDEMPOTENCY_KEY_REUSED` |
| Same key, older than 24 h, or "running" for over 60 s | Treated as new |

"Same request" means the same SHA-256 of `method + path + body`.

**Order:** after sign-in, CSRF and body validation, before the handler. So a 401, 403 or 400 never claims a key.

## 4. Table

`idempotency_key` (technical table, ADR 0009):

| Column | Notes |
| --- | --- |
| `user_id` | uuid, part of the primary key |
| `key` | text, part of the primary key |
| `request_hash` | text, SHA-256 hex |
| `status_code` | int, null while running |
| `response_body` | jsonb, null while running |
| `response_etag` | text, nullable |
| `created_at` | timestamptz, default now() |

Primary key `(user_id, key)`. A migration adds it (expand only; nothing else changes).

**Claiming a key** is one statement, so two simultaneous requests can't both win:

```sql
insert into idempotency_key (user_id, key, request_hash) values ($1, $2, $3)
on conflict (user_id, key) do update
  set request_hash = excluded.request_hash, status_code = null, response_body = null,
      response_etag = null, created_at = now()
  where idempotency_key.created_at < now() - interval '24 hours'
     or (idempotency_key.status_code is null and idempotency_key.created_at < now() - interval '60 seconds')
returning user_id;
```

A row back means we own the key: run the handler. No row means someone else holds it, so read it and answer per §3.

## 5. Code

- `apps/api/src/plugins/idempotency.ts`: a Fastify plugin. A `preHandler` hook claims or replays; an `onSend` hook stores a 2xx answer or releases the key otherwise.
- Repo functions live with the plugin; the table schema goes in `db/src/schema/`.
- Logging: the key itself is fine to log; the stored body never is.

## 6. Web app

- `api()` takes an optional `idempotencyKey` and sends the header.
- **Add user:** the form keeps one key while it's open (`crypto.randomUUID()`), so a double click or a retry sends the same key. After a success it makes a new one.

## 7. Tests

| Level | What |
| --- | --- |
| Unit | Key validation; the request hash (same body, different key order → same hash) |
| Integration | Replay: second call returns the same 201 body with `Idempotent-Replayed`, and only one login exists; different body → 422; two at once → one 201 and one 409 (or a replay); a 4xx isn't stored (retry runs again); keys are per user (another user's same key runs as new); no header → unchanged; expired key runs again |
| Component | Add user sends the same key on a retry, a new key after success |
| Permission matrix | No new endpoints. Unchanged |

## 8. Delivery

Two PRs: **API** (table, migration, plugin, `POST /users` opts in, tests), then **web** (`api()` option, Add user form, component test). Each updates the roadmap A4 row.
