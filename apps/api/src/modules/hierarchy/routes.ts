import {
  UnitListResponseSchema,
  UnitMembersQuerySchema,
  UnitMembersResponseSchema,
} from '@iwapp/shared';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../errors.ts';
import { listUnitMembers, listUnits, type Ctx } from './service.ts';

const IdParams = z.object({ id: z.uuid() });

/** HTTP only: parse, call the service, choose the status. No rules, no SQL. */
export const hierarchyRoutes: FastifyPluginCallbackZod = (app, _options, done) => {
  const ctxOf = (request: { actor: Ctx['actor'] | null; id: string }): Ctx => {
    if (!request.actor) throw new AppError('unauthenticated', 'UNAUTHENTICATED', 'Sign in.');
    return { actor: request.actor, requestId: request.id };
  };

  app.get(
    '/units',
    { schema: { tags: ['units'], response: { 200: UnitListResponseSchema } } },
    async (request) => listUnits(app.db, ctxOf(request)),
  );

  app.get(
    '/units/:id/members',
    {
      schema: {
        tags: ['units'],
        params: IdParams,
        querystring: UnitMembersQuerySchema,
        response: { 200: UnitMembersResponseSchema },
      },
    },
    async (request) => listUnitMembers(app.db, ctxOf(request), request.params.id, request.query),
  );

  done();
};
