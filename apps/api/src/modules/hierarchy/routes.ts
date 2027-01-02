import {
  AddLeaderBodySchema,
  ArchiveUnitBodySchema,
  ArchiveUnitResponseSchema,
  CreateUnitBodySchema,
  HandoverBodySchema,
  MoveUnitBodySchema,
  RenameUnitBodySchema,
  UnitDetailSchema,
  UnitListResponseSchema,
  UnitMembersQuerySchema,
  UnitMembersResponseSchema,
} from '@iwapp/shared';
import type { FastifyPluginCallbackZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { AppError } from '../../errors.ts';
import { etagOf, expectedVersion } from '../../if-match.ts';
import {
  addLeader,
  archiveUnit,
  createUnit,
  getUnit,
  handOver,
  listUnitMembers,
  listUnits,
  moveUnit,
  removeLeader,
  renameUnit,
  type Ctx,
} from './service.ts';

const IdParams = z.object({ id: z.uuid() });
const IfMatch = z.object({ 'if-match': z.string().optional() });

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

  app.post(
    '/units',
    {
      // A retried create with the same Idempotency-Key gets the first answer (ADR 0019).
      config: { idempotent: true },
      schema: {
        tags: ['units'],
        headers: z.object({ 'idempotency-key': z.string().optional() }),
        body: CreateUnitBodySchema,
        response: { 201: UnitDetailSchema },
      },
    },
    async (request, reply) => {
      const unit = await createUnit(app.db, ctxOf(request), request.body);
      return reply.code(201).header('etag', etagOf(unit.version)).send(unit);
    },
  );

  app.get(
    '/units/:id',
    { schema: { tags: ['units'], params: IdParams, response: { 200: UnitDetailSchema } } },
    async (request, reply) => {
      const unit = await getUnit(app.db, ctxOf(request), request.params.id);
      return reply.header('etag', etagOf(unit.version)).send(unit);
    },
  );

  app.patch(
    '/units/:id',
    {
      schema: {
        tags: ['units'],
        params: IdParams,
        headers: IfMatch,
        body: RenameUnitBodySchema,
        response: { 200: UnitDetailSchema },
      },
    },
    async (request, reply) => {
      const unit = await renameUnit(
        app.db,
        ctxOf(request),
        request.params.id,
        expectedVersion(request.headers['if-match']),
        request.body.name,
      );
      return reply.header('etag', etagOf(unit.version)).send(unit);
    },
  );

  app.post(
    '/units/:id/leaders',
    {
      schema: {
        tags: ['units'],
        params: IdParams,
        headers: IfMatch,
        body: AddLeaderBodySchema,
        response: { 200: UnitDetailSchema },
      },
    },
    async (request, reply) => {
      const unit = await addLeader(
        app.db,
        ctxOf(request),
        request.params.id,
        expectedVersion(request.headers['if-match']),
        request.body.personId,
      );
      return reply.header('etag', etagOf(unit.version)).send(unit);
    },
  );

  app.delete(
    '/units/:id/leaders/:personId',
    {
      schema: {
        tags: ['units'],
        params: IdParams.extend({ personId: z.uuid() }),
        headers: IfMatch,
        response: { 200: UnitDetailSchema },
      },
    },
    async (request, reply) => {
      const unit = await removeLeader(
        app.db,
        ctxOf(request),
        request.params.id,
        expectedVersion(request.headers['if-match']),
        request.params.personId,
      );
      return reply.header('etag', etagOf(unit.version)).send(unit);
    },
  );

  app.post(
    '/units/:id/handover',
    {
      schema: {
        tags: ['units'],
        params: IdParams,
        headers: IfMatch,
        body: HandoverBodySchema,
        response: { 200: UnitDetailSchema },
      },
    },
    async (request, reply) => {
      const unit = await handOver(
        app.db,
        ctxOf(request),
        request.params.id,
        expectedVersion(request.headers['if-match']),
        request.body,
      );
      return reply.header('etag', etagOf(unit.version)).send(unit);
    },
  );

  app.post(
    '/units/:id/move',
    {
      schema: {
        tags: ['units'],
        params: IdParams,
        headers: IfMatch,
        body: MoveUnitBodySchema,
        response: { 200: UnitDetailSchema },
      },
    },
    async (request, reply) => {
      const unit = await moveUnit(
        app.db,
        ctxOf(request),
        request.params.id,
        expectedVersion(request.headers['if-match']),
        request.body,
      );
      return reply.header('etag', etagOf(unit.version)).send(unit);
    },
  );

  app.post(
    '/units/:id/archive',
    {
      schema: {
        tags: ['units'],
        params: IdParams,
        headers: IfMatch,
        body: ArchiveUnitBodySchema,
        response: { 200: ArchiveUnitResponseSchema },
      },
    },
    async (request) =>
      archiveUnit(
        app.db,
        ctxOf(request),
        request.params.id,
        expectedVersion(request.headers['if-match']),
        request.body,
      ),
  );

  done();
};
