import type {
  ActivityData,
  ActivityFailureAction,
  BuildSnapshot,
  Checkpoint,
} from '@vers/contract-activity';
import type { DB } from '@vers/db';
import { buildLevelFromXP } from '@vers/idle-core';
import { sql } from 'kysely';
import type { Kysely } from 'kysely';
import { z } from 'zod';
import { loadOptimisticBuild } from '../load-optimistic-build';
import { pickSimTimeCreditRate } from '../pick-sim-time-credit-rate';
import type { EmptyErrorPayload, MissingSessionPayload } from '../types';
import { toActivityData } from './to-activity-data';
import { toCheckpointData } from './to-checkpoint-data';

interface ReadLatestActivityProgressOpts {
  readonly context: {
    readonly actingSessionID: null | string;
    readonly actingUserID: null | string;
  };
  readonly errors: {
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
    readonly UNAUTHORIZED: (payload: MissingSessionPayload) => Error;
  };
  readonly input: { readonly avatarID: string };
}

interface ReadLatestActivityProgressResult {
  readonly activity: ActivityData;
  readonly anchor: Checkpoint | null;
  readonly appendedHead: number;
  readonly failureAction: ActivityFailureAction;
  readonly isWriter: boolean;
  readonly optimisticBuild: BuildSnapshot;
  readonly serverTime: Date;
  readonly simBudgetMs: number;
  readonly verifiedHead: number;
}

interface ReadLatestActivityProgressDeps {
  readonly db: Kysely<DB>;
  readonly simTimeCapMs: number;
}

export async function readLatestActivityProgress(
  deps: ReadLatestActivityProgressDeps,
  opts: ReadLatestActivityProgressOpts,
): Promise<ReadLatestActivityProgressResult> {
  if (opts.context.actingUserID === null) {
    throw opts.errors.UNAUTHORIZED({ data: { reason: 'missing-session' } });
  }

  const row = await deps.db
    .selectFrom('activities')
    .innerJoin('avatars', 'avatars.id', 'activities.avatarId')
    .selectAll('activities')
    .select([
      'avatars.failureAction',
      'avatars.isQa',
      'avatars.simBudgetMs',
      'avatars.simMeteredAt',
    ])

    // Cast to the row's timestamp column type so the driver parses the clock and the activity's
    // timestamps identically regardless of session timezone — clients subtract the two.
    .select(sql`now()::timestamp`.as('serverTime'))
    .where('activities.avatarId', '=', opts.input.avatarID)
    .where('avatars.userId', '=', opts.context.actingUserID)
    .orderBy('activities.startedAt', 'desc')
    .executeTakeFirst();

  if (row === undefined) {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  const anchor =
    row.verifiedHead === 0
      ? undefined
      : await deps.db
          .selectFrom('activityCheckpoints')
          .selectAll()
          .where('activityId', '=', row.id)
          .where('version', '=', row.verifiedHead)
          .executeTakeFirst();

  // the snapshot admission would re-author for the avatar's next start, so a device holding no
  // record of the previous run mints from the server's own fold
  const optimistic = await loadOptimisticBuild(deps.db, opts.input.avatarID);

  const serverTime = z.date().parse(row.serverTime);

  const accruedMs =
    Number(row.simBudgetMs) +
    (serverTime.getTime() - row.simMeteredAt.getTime()) * pickSimTimeCreditRate(row);

  return {
    activity: toActivityData(row),
    anchor: anchor === undefined ? null : toCheckpointData(anchor),
    appendedHead: row.appendedHead,
    failureAction: row.failureAction,
    isWriter: row.writerSessionId === null || row.writerSessionId === opts.context.actingSessionID,
    optimisticBuild: { level: buildLevelFromXP(optimistic.totalXP), xp: optimistic.totalXP },
    serverTime,
    simBudgetMs: Math.max(0, Math.floor(Math.min(deps.simTimeCapMs, accruedMs))),
    verifiedHead: row.verifiedHead,
  };
}
