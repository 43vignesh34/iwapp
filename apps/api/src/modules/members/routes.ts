import {
  MemberDetailSchema,
  MemberListQuerySchema,
  MemberListResponseSchema,
  UpdateMemberBodySchema,
} from '@iwapp/shared';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../errors.ts';
import { expectedVersion } from '../../if-match.ts';
import { getMember, listMembers, updateMember, type Ctx } from './service.ts';

const IdParams = z.object({ id: z.uuid() });

/** HTTP only: parse, call the service, choose the status. No rules, no SQL. */
export const membersRoutes: FastifyPluginCallbackZod = (app, _options, done) => {
  const ctxOf = (request: { actor: Ctx['actor'] | null; id: string }): Ctx => {
    if (!request.actor) throw new AppError('unauthenticated', 'UNAUTHENTICATED', 'Sign in.');
    return { actor: request.actor, requestId: request.id };
  };

  app.get(
    '/members',
    {
      schema: {
        tags: ['members'],
        querystring: MemberListQuerySchema,
        response: { 200: MemberListResponseSchema },
      },
    },
    async (request) => listMembers(app.db, ctxOf(request), request.query),
  );

  app.get(
    '/members/:id',
    { schema: { tags: ['members'], params: IdParams, response: { 200: MemberDetailSchema } } },
    async (request, reply) => {
      const member = await getMember(app.db, ctxOf(request), request.params.id);
      return reply.header('etag', `"${String(member.version)}"`).send(member);
    },
  );

  app.patch(
    '/members/:id',
    {
      schema: {
        tags: ['members'],
        params: IdParams,
        headers: z.object({ 'if-match': z.string().optional() }),
        body: UpdateMemberBodySchema,
        response: { 200: MemberDetailSchema },
      },
    },
    async (request, reply) => {
      const member = await updateMember(
        app.db,
        ctxOf(request),
        request.params.id,
        expectedVersion(request.headers['if-match']),
        request.body,
      );
      return reply.header('etag', `"${String(member.version)}"`).send(member);
    },
  );

  done();
};
