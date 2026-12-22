import { isDefinedError, safe } from '@orpc/client';
import type { ActivityData, AdvanceCheckpointInvalidReason } from '@vers/contract-activity';
import { buildOfflineActivityStartSubmission } from '@vers/contract-activity';
import type { LatestActivityProgress } from '../resync/types';
import { isRateLimitedError } from './is-rate-limited-error';
import { isStaleChainHeadFinal } from './is-stale-chain-head-final';
import type { Outbox } from './outbox';
import { pickRefusedSnapshotDisposition } from './pick-refused-snapshot-disposition';
import type { ActivityServiceClient, NodeSeedAnchor } from './types';

export type IngestActivityStartOutcome =
  | 'absent'
  | 'deferred'
  | 'ingested'
  | 'rejected'
  | 'undelivered';

export type IngestActivityStartNotice =
  | { readonly activeAvatarName: string; readonly kind: 'avatar-switched' }
  | { readonly kind: 'sim-version-expired' };

interface RefusedSnapshot {
  readonly anchor?: NodeSeedAnchor;
  readonly latest: LatestActivityProgress | null;
  readonly row: ActivityData;
}

export interface StartRefusal {
  readonly code: string;
  readonly reason: null | string;
}

export interface IngestActivityStartResult {
  readonly notice?: IngestActivityStartNotice;
  readonly outcome: IngestActivityStartOutcome;
  readonly refusal?: StartRefusal;
  readonly refusedSnapshot?: RefusedSnapshot;
}

type IngestClient = Pick<ActivityServiceClient, 'advanceActivity' | 'getLatestActivityProgress'>;

const REJECTED_CODES: ReadonlySet<string> = new Set([
  'NODE_NOT_REVEALED',
  'NODE_UNKNOWN',
  'NOT_FOUND',
]);

const CHECKPOINT_INVALID_DISPOSITIONS: Readonly<
  Record<AdvanceCheckpointInvalidReason, 'progress-check' | 'rejected'>
> = {
  'broken-chain-link': 'rejected',
  'build-snapshot-mismatch': 'progress-check',
  'continuation-not-terminal': 'rejected',
  'hash-mismatch': 'rejected',
  'invalid-reward-slots': 'rejected',
  'invalid-rewards': 'rejected',
  'non-contiguous-chain-index': 'rejected',
  'non-contiguous-versions': 'rejected',
  'non-integer-time': 'rejected',
  'start-hash-mismatch': 'rejected',
  'terminal-not-last': 'rejected',
  'time-regression': 'rejected',
};

export async function ingestActivityStart(
  client: IngestClient,
  outbox: Outbox,
  activityID: string,
): Promise<IngestActivityStartResult> {
  const row = await outbox.readActivityStart(activityID);

  if (row === undefined) {
    return { outcome: 'absent' };
  }

  // a client-minted activity start always carries its start key; a row missing one can never be
  // projected into a submission, so drop it rather than let the projection throw and abort a
  // multi-row drain
  if (row.startKey === null) {
    await outbox.removeActivityStart(activityID);

    return { outcome: 'rejected' };
  }

  const activityStart = buildOfflineActivityStartSubmission(row);

  const [error] = await safe(
    client.advanceActivity({ activityID, continuations: [], expectedHead: 0, activityStart }),
  );

  if (error === null) {
    await outbox.removeActivityStart(activityID);

    return { outcome: 'ingested' };
  }

  // a rate limit answered, so the row keeps on a deferral's backoff with no connectivity change
  if (isRateLimitedError(error)) {
    return { outcome: 'deferred' };
  }

  // the service never answered, so the row keeps and the caller has a connectivity transition to
  // make that a server-side deferral does not
  if (!isDefinedError(error)) {
    return { outcome: 'undelivered' };
  }

  const refusal = buildStartRefusal(error);

  if (error.code === 'CHECKPOINT_INVALID') {
    if (CHECKPOINT_INVALID_DISPOSITIONS[error.data.reason] === 'progress-check') {
      return resolveRefusedSnapshot(client, outbox, row, refusal);
    }

    await outbox.removeActivityStart(activityID);

    return { outcome: 'rejected', refusal };
  }

  // the account switched avatars while this device held the activity start: the row keeps for a
  // switch back, and the player is told which avatar the account is on now
  if (error.code === 'AVATAR_NOT_ACTIVE') {
    return {
      notice: { activeAvatarName: error.data.activeAvatarName, kind: 'avatar-switched' },
      outcome: 'deferred',
      refusal,
    };
  }

  // only a reload delivers an engine the service would accept, so the row goes with the notice
  if (error.code === 'SIM_VERSION_EXPIRED') {
    await outbox.removeActivityStart(activityID);

    return { notice: { kind: 'sim-version-expired' }, outcome: 'rejected', refusal };
  }

  if (
    error.code === 'CONFLICT' &&
    error.data.reason === 'stale-chain-head' &&
    error.data.anchor !== undefined
  ) {
    return resolveStaleChainHead(client, outbox, { anchor: error.data.anchor, refusal, row });
  }

  if (REJECTED_CODES.has(error.code)) {
    await outbox.removeActivityStart(activityID);

    return { outcome: 'rejected', refusal };
  }

  return { outcome: 'deferred', refusal };
}

function buildStartRefusal(error: Readonly<{ code: string; data: unknown }>): StartRefusal {
  const data: unknown = error.data;

  const reason =
    typeof data === 'object' && data !== null && 'reason' in data && typeof data.reason === 'string'
      ? data.reason
      : null;

  return { code: error.code, reason };
}

async function resolveRefusedSnapshot(
  client: IngestClient,
  outbox: Outbox,
  row: Readonly<ActivityData>,
  refusal: StartRefusal,
): Promise<IngestActivityStartResult> {
  // the server folds without a predecessor this device has not delivered yet; the drain delivers
  // it first, and this row's resend follows
  const predecessorPending = await probePredecessorPending(outbox, row.predecessorActivityID);

  if (predecessorPending) {
    return { outcome: 'deferred', refusal };
  }

  const progress = await readLatestProgress(client, row.avatarID);

  if (
    progress === undefined ||
    pickRefusedSnapshotDisposition({
      latest: progress.latest,
      predecessorID: row.predecessorActivityID,
    }) === 'deferred'
  ) {
    return { outcome: 'deferred', refusal };
  }

  // the caller removes the row once its drop has cleared everything chained on it; removing it
  // here would leave a drop that fails part way with no root for the next reconnect to retry from
  return { outcome: 'rejected', refusal, refusedSnapshot: { latest: progress.latest, row } };
}

async function probePredecessorPending(
  outbox: Outbox,
  predecessorID: null | string,
): Promise<boolean> {
  return predecessorID !== null && (await outbox.readActivityStart(predecessorID)) !== undefined;
}

async function readLatestProgress(
  client: IngestClient,
  avatarID: string,
): Promise<{ readonly latest: LatestActivityProgress | null } | undefined> {
  const [error, progress] = await safe(client.getLatestActivityProgress({ avatarID }));

  if (error === null) {
    return { latest: progress };
  }

  return isDefinedError(error) && error.code === 'NOT_FOUND' ? { latest: null } : undefined;
}

interface StaleStart {
  readonly anchor: NodeSeedAnchor;
  readonly refusal: StartRefusal;
  readonly row: ActivityData;
}

async function resolveStaleChainHead(
  client: IngestClient,
  outbox: Outbox,
  refused: Readonly<StaleStart>,
): Promise<IngestActivityStartResult> {
  const row = refused.row;
  const anchor = refused.anchor;
  const refusal = refused.refusal;

  const [starts, checkpoints, stopIntent] = await Promise.all([
    outbox.readAllActivityStarts(),
    outbox.readAllQueuedCheckpoints(),
    outbox.readPendingStopIntent(),
  ]);

  if (!isStaleChainHeadFinal({ anchor, checkpoints, row, starts, stopIntent })) {
    return { outcome: 'deferred', refusal };
  }

  // the refused anchor predates the outbox read above, and an earlier activity's delivery can land
  // between the two; the outbox keeps work until the server acknowledges it, so an answer to a
  // resend sent after an empty read reflects every earlier delivery
  const [error] = await safe(
    client.advanceActivity({
      activityID: row.id,
      activityStart: buildOfflineActivityStartSubmission(row),
      continuations: [],
      expectedHead: 0,
    }),
  );

  if (error === null) {
    await outbox.removeActivityStart(row.id);

    return { outcome: 'ingested' };
  }

  if (
    !isDefinedError(error) ||
    error.code !== 'CONFLICT' ||
    error.data.reason !== 'stale-chain-head' ||
    error.data.anchor === undefined
  ) {
    return { outcome: 'deferred', refusal };
  }

  const progress = await readLatestProgress(client, row.avatarID);

  if (progress === undefined) {
    return { outcome: 'deferred', refusal };
  }

  return {
    outcome: 'rejected',
    refusal,
    refusedSnapshot: { anchor: error.data.anchor, latest: progress.latest, row },
  };
}
