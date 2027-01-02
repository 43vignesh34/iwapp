import type {} from '@fastify/rate-limit'; // adds the `rateLimit` route option's types
import {
  AccountRequestListQuerySchema,
  AccountRequestListResponseSchema,
  ApplicantStateSchema,
  ApproveAccountRequestBodySchema,
  ApproveAccountRequestResponseSchema,
  SubmitAccountRequestBodySchema,
} from '@iwapp/shared';
import type { FastifyRequest } from 'fastify';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../errors.ts';
import {
  applicantState,
  approveRequest,
  declineRequest,
  listRequests,
  submitRequest,
  withdrawRequest,
} from './service.ts';

const unauthenticated = () =>
  new AppError('unauthenticated', 'UNAUTHENTICATED', 'Sign in to continue.');

function ctxOf(request: FastifyRequest) {
  if (!request.actor) throw unauthenticated();
  return { actor: request.actor, requestId: request.id };
}

/** The auth hook has already checked the applicant cookie; this satisfies the types. */
function applicantOf(request: FastifyRequest): string {
  if (!request.applicantEmail) throw unauthenticated();
  return request.applicantEmail;
}

const IdParams = z.object({ id: z.uuid() });

/**
 * /account-request (one): the person asking, known only by their Google email.
 * /account-requests (many): the leaders, post holders and admins who answer.
 */
export const requestsRoutes: FastifyPluginCallbackZod = (app, _options, done) => {
  app.get(
    '/account-request',
    {
      config: { applicant: true },
      schema: { tags: ['requests'], response: { 200: ApplicantStateSchema } },
    },
    async (request) => applicantState(app.db, applicantOf(request)),
  );

  app.post(
    '/account-request',
    {
      config: {
        applicant: true,
        // Per Google account, not per IP: on a Sunday the whole temple shares one Wi-Fi.
        rateLimit: {
          max: 10,
          timeWindow: '1 minute',
          keyGenerator: (request) => request.applicantEmail ?? request.ip,
        },
      },
      schema: {
        tags: ['requests'],
        body: SubmitAccountRequestBodySchema,
        response: { 204: z.null() },
      },
    },
    async (request, reply) => {
      await submitRequest(app.db, applicantOf(request), request.id, request.body);
      return reply.code(204).send(null);
    },
  );

  app.delete(
    '/account-request',
    {
      config: { applicant: true },
      schema: { tags: ['requests'], response: { 204: z.null() } },
    },
    async (request, reply) => {
      await withdrawRequest(app.db, applicantOf(request), request.id);
      return reply.code(204).send(null);
    },
  );

  app.get(
    '/account-requests',
    {
      schema: {
        tags: ['requests'],
        querystring: AccountRequestListQuerySchema,
        response: { 200: AccountRequestListResponseSchema },
      },
    },
    async (request) => listRequests(app.db, ctxOf(request), request.query),
  );

  app.post(
    '/account-requests/:id/approve',
    {
      schema: {
        tags: ['requests'],
        params: IdParams,
        body: ApproveAccountRequestBodySchema,
        response: { 200: ApproveAccountRequestResponseSchema },
      },
    },
    async (request) => approveRequest(app.db, ctxOf(request), request.params.id, request.body),
  );

  app.post(
    '/account-requests/:id/decline',
    { schema: { tags: ['requests'], params: IdParams, response: { 204: z.null() } } },
    async (request, reply) => {
      await declineRequest(app.db, ctxOf(request), request.params.id);
      return reply.code(204).send(null);
    },
  );

  done();
};
