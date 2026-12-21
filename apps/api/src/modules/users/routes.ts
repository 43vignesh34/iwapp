import {
  InviteUserBodySchema,
  UserDetailSchema,
  UserListQuerySchema,
  UserListResponseSchema,
} from '@iwapp/shared';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../errors.ts';
import { getUser, inviteUser, listUsers } from './service.ts';

/** /api/v1/users: logins. Admins see all; leaders their scope (ADR 0017). Rules: authorize(). */
export const usersRoutes: FastifyPluginCallbackZod = (app, _options, done) => {
  const ctxOf = (request: {
    actor: Parameters<typeof inviteUser>[1]['actor'] | null;
    id: string;
  }) => {
    if (!request.actor) throw new AppError('unauthenticated', 'UNAUTHENTICATED', 'Sign in.');
    return { actor: request.actor, requestId: request.id };
  };

  app.get(
    '/users',
    {
      schema: {
        tags: ['users'],
        querystring: UserListQuerySchema,
        response: { 200: UserListResponseSchema },
      },
    },
    async (request) => listUsers(app.db, ctxOf(request), request.query),
  );

  app.post(
    '/users',
    {
      schema: {
        tags: ['users'],
        body: InviteUserBodySchema,
        response: { 201: UserDetailSchema },
      },
    },
    async (request, reply) => {
      const user = await inviteUser(app.db, ctxOf(request), request.body);
      return reply.code(201).send(user);
    },
  );

  app.get(
    '/users/:id',
    {
      schema: {
        tags: ['users'],
        params: z.object({ id: z.uuid() }),
        response: { 200: UserDetailSchema },
      },
    },
    async (request) => getUser(app.db, ctxOf(request), request.params.id),
  );

  done();
};
