import type { Db } from '@iwapp/db';
import type { LeaderNoticeListResponse } from '@iwapp/shared';
import { AppError } from '../../errors.ts';
import type { Actor } from '../auth/index.ts';
import { assertAllowed } from '../policy/index.ts';
import * as repo from './repo.ts';

export async function listNotices(db: Db, actor: Actor): Promise<LeaderNoticeListResponse> {
  assertAllowed(actor, 'notice.own');
  const rows = await repo.noticesFor(db, actor.personId);
  return { items: rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })) };
}

/**
 * Marks one of your own notices as read, which removes it for you alone. Someone else's looks the
 * same as one that doesn't exist. Not audited: the move it's about already is.
 */
export async function markRead(db: Db, actor: Actor, id: string): Promise<void> {
  assertAllowed(actor, 'notice.own');
  if (!(await repo.deleteNotice(db, id, actor.personId))) {
    throw new AppError('not_found', 'NOTICE_NOT_FOUND', 'No such notice.');
  }
}
