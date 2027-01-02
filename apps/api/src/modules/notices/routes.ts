import { LeaderNoticeListResponseSchema } from '@iwapp/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../errors.ts';
import { listNotices, markRead } from './service.ts';

function actorOf(request: FastifyRequest) {
  if (!request.actor) throw new AppError('unauthenticated', 'UNAUTHENTICATED', 'Sign in.');
  return request.actor;
}

/** HTTP only: parse, call the service, choose the status. */
export const noticesRoutes: FastifyPluginCallbackZod = (app, _options, done) => {
  app.get(
    '/notices',
    { schema: { tags: ['notices'], response: { 200: LeaderNoticeListResponseSchema } } },
    async (request) => listNotices(app.db, actorOf(request)),
  );

  app.post(
    '/notices/:id/read',
    {
      schema: {
        tags: ['notices'],
        params: z.object({ id: z.uuid() }),
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      await markRead(app.db, actorOf(request), request.params.id);
      return reply.code(204).send(null);
    },
  );

  done();
};
