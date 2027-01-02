import { InviteUserBodySchema, MemberLoginResponseSchema, UserDetailSchema } from '@iwapp/shared';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../errors.ts';
import { etagOf, expectedVersion } from '../../if-match.ts';
import { disableUser, enableUser, getMemberLogin, inviteUser } from './service.ts';

const IdParams = z.object({ id: z.uuid() });

/** Logins. Admins: everyone's; leaders: their scope's (ADR 0017, 0030). Rules: authorize(). */
export const usersRoutes: FastifyPluginCallbackZod = (app, _options, done) => {
  const ctxOf = (request: {
    actor: Parameters<typeof inviteUser>[1]['actor'] | null;
    id: string;
  }) => {
    if (!request.actor) throw new AppError('unauthenticated', 'UNAUTHENTICATED', 'Sign in.');
    return { actor: request.actor, requestId: request.id };
  };

  app.post(
    '/users',
    {
      // A retried add with the same Idempotency-Key gets the first answer (ADR 0019).
      config: { idempotent: true },
      schema: {
        tags: ['users'],
        headers: z.object({ 'idempotency-key': z.string().optional() }),
        body: InviteUserBodySchema,
        response: { 201: UserDetailSchema },
      },
    },
    async (request, reply) => {
      const user = await inviteUser(app.db, ctxOf(request), request.body);
      return reply.code(201).header('etag', etagOf(user.version)).send(user);
    },
  );

  // Here and not in the members module: this module owns logins, and already builds on members.
  app.get(
    '/members/:id/login',
    {
      schema: { tags: ['users'], params: IdParams, response: { 200: MemberLoginResponseSchema } },
    },
    async (request) => getMemberLogin(app.db, ctxOf(request), request.params.id),
  );

  // Disable / enable a login (ADR 0018). Actions, not a PATCH: each has its own rule and side
  // effects. No body; If-Match says which version you saw.
  for (const [action, run] of [
    ['disable', disableUser],
    ['enable', enableUser],
  ] as const) {
    app.post(
      `/users/:id/${action}`,
      {
        schema: {
          tags: ['users'],
          params: IdParams,
          headers: z.object({ 'if-match': z.string().optional() }),
          response: { 200: UserDetailSchema },
        },
      },
      async (request, reply) => {
        const ctx = ctxOf(request);
        const user = await run(
          app.db,
          ctx,
          request.params.id,
          expectedVersion(request.headers['if-match']),
        );
        return reply.header('etag', etagOf(user.version)).send(user);
      },
    );
  }

  done();
};
