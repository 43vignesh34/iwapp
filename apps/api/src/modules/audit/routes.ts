import { AuditListQuerySchema, AuditListResponseSchema } from '@iwapp/shared';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { AppError } from '../../errors.ts';
import { listAuditEntries } from './read.ts';

/** /api/v1/audit: who changed what, newest first. Admins only (M1 B5). */
export const auditRoutes: FastifyPluginCallbackZod = (app, _options, done) => {
  app.get(
    '/audit',
    {
      schema: {
        tags: ['audit'],
        querystring: AuditListQuerySchema,
        response: { 200: AuditListResponseSchema },
      },
    },
    async (request) => {
      if (!request.actor) throw new AppError('unauthenticated', 'UNAUTHENTICATED', 'Sign in.');
      return listAuditEntries(app.db, { actor: request.actor }, request.query);
    },
  );
  done();
};
