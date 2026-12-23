import { idempotencyKey, type DbOrTx } from '@iwapp/db';
import { and, eq, isNull, lt, or, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { AppError } from '../errors.ts';
import { isValidKey, requestHash } from './idempotency-key.ts';

/**
 * Idempotency-Key on create POSTs (ADR 0019, specs/features/idempotency-key.md).
 *
 * A route opts in with `config: { idempotent: true }`. Then, when the request carries the header:
 *   preHandler  claim the key, or answer from it (replay, 409 still running, 422 reused)
 *   onSend      store a 2xx answer under the key, or release the key for anything else
 *
 * preHandler runs after authentication, CSRF and body validation, so a 401, 403 or 400 never
 * claims a key.
 */

const KEEP = sql`interval '24 hours'`;
const ABANDONED = sql`interval '60 seconds'`;

/**
 * Takes the key for this request in ONE statement, so two simultaneous requests can't both win.
 * An existing row is only taken over when it has expired or was abandoned mid-request.
 * Returns true if we now own the key.
 */
async function claim(db: DbOrTx, userId: string, key: string, hash: string): Promise<boolean> {
  const rows = await db
    .insert(idempotencyKey)
    .values({ userId, key, requestHash: hash })
    .onConflictDoUpdate({
      target: [idempotencyKey.userId, idempotencyKey.key],
      set: {
        requestHash: hash,
        statusCode: null,
        responseBody: null,
        responseEtag: null,
        createdAt: sql`now()`,
      },
      setWhere: or(
        lt(idempotencyKey.createdAt, sql`now() - ${KEEP}`),
        and(
          isNull(idempotencyKey.statusCode),
          lt(idempotencyKey.createdAt, sql`now() - ${ABANDONED}`),
        ),
      ),
    })
    .returning({ userId: idempotencyKey.userId });
  return rows.length > 0;
}

async function find(db: DbOrTx, userId: string, key: string) {
  const [row] = await db
    .select()
    .from(idempotencyKey)
    .where(and(eq(idempotencyKey.userId, userId), eq(idempotencyKey.key, key)));
  return row;
}

const where = (userId: string, key: string) =>
  and(eq(idempotencyKey.userId, userId), eq(idempotencyKey.key, key));

export function registerIdempotency(app: FastifyInstance) {
  app.addHook('preHandler', async (request, reply) => {
    if (!request.routeOptions.config.idempotent) return;
    const header = request.headers['idempotency-key'];
    if (header === undefined) return; // optional (ADR 0019 #1)
    const key = Array.isArray(header) ? '' : header;
    if (!isValidKey(key)) {
      throw new AppError(
        'invalid',
        'INVALID_IDEMPOTENCY_KEY',
        'Idempotency-Key must be 1–255 printable characters, no spaces.',
      );
    }
    const actor = request.actor;
    if (!actor) return; // the route answers 401 itself

    const hash = requestHash(request.method, request.url, request.body);
    if (await claim(app.db, actor.userId, key, hash)) {
      request.idempotency = { userId: actor.userId, key };
      return;
    }

    const existing = await find(app.db, actor.userId, key);
    if (!existing) {
      // Released by a failed first attempt between our claim and our read: just ask again.
      throw new AppError('conflict', 'IDEMPOTENCY_KEY_IN_USE', 'This request is still running.');
    }
    if (existing.requestHash !== hash) {
      throw new AppError(
        'unprocessable',
        'IDEMPOTENCY_KEY_REUSED',
        'This Idempotency-Key was already used for a different request.',
      );
    }
    if (existing.statusCode === null) {
      throw new AppError('conflict', 'IDEMPOTENCY_KEY_IN_USE', 'This request is still running.');
    }
    // Same request, already done: the first answer again. The handler doesn't run.
    reply.code(existing.statusCode).header('idempotent-replayed', 'true');
    if (existing.responseEtag) reply.header('etag', existing.responseEtag);
    return reply.send(existing.responseBody);
  });

  app.addHook('onSend', async (request, reply, payload) => {
    const owned = request.idempotency;
    if (!owned) return payload;
    request.idempotency = undefined; // once only
    try {
      if (reply.statusCode >= 200 && reply.statusCode < 300 && typeof payload === 'string') {
        const etag = reply.getHeader('etag');
        await app.db
          .update(idempotencyKey)
          .set({
            statusCode: reply.statusCode,
            responseBody: JSON.parse(payload) as unknown,
            responseEtag: typeof etag === 'string' ? etag : null,
          })
          .where(where(owned.userId, owned.key));
      } else {
        // Nothing was created, so a retry should run again.
        await app.db.delete(idempotencyKey).where(where(owned.userId, owned.key));
      }
    } catch (error) {
      // The answer itself succeeded; don't turn it into a 500. The key is left "running" and
      // counts as abandoned after 60 seconds. The body is never logged (personal data).
      request.log.warn({ err: error }, 'could not record the idempotency key');
    }
    return payload;
  });
}

declare module 'fastify' {
  interface FastifyContextConfig {
    /** This create POST honours Idempotency-Key (ADR 0019). */
    idempotent?: boolean;
  }
  interface FastifyRequest {
    /** Set when this request claimed an Idempotency-Key and must complete or release it. */
    idempotency?: { userId: string; key: string };
  }
}
