import {
  AddChildBodySchema,
  ChildListResponseSchema,
  RecordConsentBodySchema,
  SetVisibilityBodySchema,
  CreateMemberBodySchema,
  DuplicateQuerySchema,
  DuplicatesResponseSchema,
  LeaderCandidatesQuerySchema,
  LeaderCandidatesResponseSchema,
  MemberDetailSchema,
  MemberListQuerySchema,
  MemberListResponseSchema,
  UpdateMemberBodySchema,
} from '@iwapp/shared';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../errors.ts';
import { etagOf, expectedVersion } from '../../if-match.ts';
import { addChild, listChildren } from './children.ts';
import {
  archiveMember,
  createMember,
  findDuplicates,
  findLeaderCandidates,
  getMember,
  listMembers,
  recordConsent,
  setVisibility,
  withdrawConsent,
  unarchiveMember,
  updateMember,
  type Ctx,
} from './service.ts';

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

  // Before "/members/:id" for readers; Fastify matches the static path first anyway.
  app.get(
    '/members/duplicates',
    {
      schema: {
        tags: ['members'],
        querystring: DuplicateQuerySchema,
        response: { 200: DuplicatesResponseSchema },
      },
    },
    async (request) => findDuplicates(app.db, ctxOf(request), request.query),
  );

  app.get(
    '/members/leader-candidates',
    {
      schema: {
        tags: ['members'],
        querystring: LeaderCandidatesQuerySchema,
        response: { 200: LeaderCandidatesResponseSchema },
      },
    },
    async (request) => findLeaderCandidates(app.db, ctxOf(request), request.query),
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

  // Add a member (ADR 0021). A retry with the same Idempotency-Key gets the first answer.
  app.post(
    '/members',
    {
      config: { idempotent: true },
      schema: {
        tags: ['members'],
        headers: z.object({ 'idempotency-key': z.string().optional() }),
        body: CreateMemberBodySchema,
        response: { 201: MemberDetailSchema },
      },
    },
    async (request, reply) => {
      const member = await createMember(app.db, ctxOf(request), request.body);
      return reply.code(201).header('etag', etagOf(member.version)).send(member);
    },
  );

  // Your own children (ADR 0031).
  app.get(
    '/children',
    { schema: { tags: ['members'], response: { 200: ChildListResponseSchema } } },
    async (request) => listChildren(app.db, ctxOf(request)),
  );
  app.post(
    '/children',
    {
      config: { idempotent: true },
      schema: {
        tags: ['members'],
        headers: z.object({ 'idempotency-key': z.string().optional() }),
        body: AddChildBodySchema,
        response: { 201: MemberDetailSchema },
      },
    },
    async (request, reply) => {
      const child = await addChild(app.db, ctxOf(request), request.body);
      return reply.code(201).header('etag', etagOf(child.version)).send(child);
    },
  );

  // Archive / unarchive (ADR 0021): actions with If-Match, like disabling a login.
  for (const [action, run] of [
    ['archive', archiveMember],
    ['unarchive', unarchiveMember],
  ] as const) {
    app.post(
      `/members/:id/${action}`,
      {
        schema: {
          tags: ['members'],
          params: IdParams,
          headers: z.object({ 'if-match': z.string().optional() }),
          response: { 200: MemberDetailSchema },
        },
      },
      async (request, reply) => {
        const ctx = ctxOf(request);
        const member = await run(
          app.db,
          ctx,
          request.params.id,
          expectedVersion(request.headers['if-match']),
        );
        return reply.header('etag', etagOf(member.version)).send(member);
      },
    );
  }

  // Consent and visibility (spec §6, ADR 0023). Guarded by state (409), not If-Match: giving
  // consent twice or withdrawing none is refused; setting visibility is idempotent.
  app.post(
    '/members/:id/consent',
    {
      schema: {
        tags: ['members'],
        params: IdParams,
        body: RecordConsentBodySchema,
        response: { 200: MemberDetailSchema },
      },
    },
    async (request) =>
      recordConsent(app.db, ctxOf(request), request.params.id, request.body.method),
  );
  app.post(
    '/members/:id/consent/withdraw',
    { schema: { tags: ['members'], params: IdParams, response: { 200: MemberDetailSchema } } },
    async (request) => withdrawConsent(app.db, ctxOf(request), request.params.id),
  );
  app.put(
    '/members/:id/visibility',
    {
      schema: {
        tags: ['members'],
        params: IdParams,
        body: SetVisibilityBodySchema,
        response: { 200: MemberDetailSchema },
      },
    },
    async (request) => setVisibility(app.db, ctxOf(request), request.params.id, request.body),
  );

  done();
};
