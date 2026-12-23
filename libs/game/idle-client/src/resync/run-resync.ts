import { isDefinedError, safe } from '@orpc/client';
import type { ActivityData } from '@vers/contract-activity';
import type { ActivityInput, AvatarData, SimulationInputSource } from '@vers/idle-core';
import { systemClock } from '@zgeoff/std';
import type { CheckpointSubmitter } from '../submission/create-checkpoint-submitter';
import type { Outbox } from '../submission/outbox';
import type { ActivityServiceClient, LastPlayedPreference } from '../submission/types';
import { planResync } from './plan-resync';
import { runFastForward } from './run-fast-forward';
import type { FastForwardProgress, LatestActivityProgress, ResyncResult } from './types';

interface RunResyncOptions {
  readonly avatarID: string;

  readonly loadSimulationInput: (
    source: Readonly<SimulationInputSource>,
  ) => Promise<{ activity: ActivityInput; avatar: AvatarData }>;

  readonly capMs?: number;

  readonly createID: () => string;

  readonly outbox: Outbox;

  readonly claimWriter?: boolean;

  readonly client: Pick<
    ActivityServiceClient,
    'advanceActivity' | 'getLatestActivityProgress' | 'resumeActivity'
  >;

  // sends the starts still waiting on this device, and answers whether the server took any
  readonly deliverWaitingStarts?: () => Promise<boolean>;

  readonly isActivityLive?: (activityID: string) => boolean;

  readonly now?: () => number;

  readonly onProgress?: (progress: FastForwardProgress) => void;

  readonly onProgressFetched?: (progress: LatestActivityProgress) => Promise<void>;

  readonly onWriterLost?: (activityID: string) => void;

  readonly signal?: AbortSignal;

  readonly submitter: CheckpointSubmitter;

  // saves the start of the fight that was due when the tab died, and answers whether there was one
  readonly writeOwedStart?: (progress: LatestActivityProgress) => Promise<boolean>;
}

export async function runResync(options: Readonly<RunResyncOptions>): Promise<ResyncResult> {
  const first = await readLatestProgress(options);

  if (first === null) {
    return { plan: { kind: 'none' }, progress: null };
  }

  // A live activity's queued rows are its writer's normal in-flight pipeline, not stranded
  // work — draining would re-register as a no-op, find the rows still queued, and falsely
  // report a healthy session offline.
  let isLive = options.isActivityLive?.(first.activity.id) === true;

  // That reasoning holds only while this session is the run's writer. A live simulation of a run
  // another session took over is a dead fork: the caller stops it, and the pass proceeds as if
  // nothing were live — its queue drains (and is evicted server-side) like any stale fork's.
  if (isLive && first.activity.status === 'active' && !first.isWriter) {
    options.onWriterLost?.(first.activity.id);
    isLive = false;
  }

  const drained = isLive
    ? false
    : await drainQueuedCheckpoints(options.outbox, options.submitter, first);

  // a start waits while the server still holds the activity before it as active, so the queue just
  // drained can be what it waited for, and the activity it adds is the one to plan against
  const deliveredStart = !isLive && (await options.deliverWaitingStarts?.()) === true;

  if (deliveredStart) {
    return runResync(options);
  }

  let progress = drained ? await readLatestProgress(options) : first;

  if (progress === null) {
    return { plan: { kind: 'none' }, progress: null };
  }

  // the claim runs only after the drain: a pre-claim drain would deliver a dead fork into the
  // claimed stream. A claim freezes the head against the displaced writer, but another session
  // can claim over this one, so the refetch adopts the refetched writer verdict
  let mayWrite = progress.isWriter;

  if (options.claimWriter === true && progress.activity.status === 'active' && !mayWrite) {
    const claimed = await claimActivityWriter(options.client, progress.activity.id);

    if (claimed === null) {
      // the row left `active` between the fetch and the claim — refetch and let the plan resolve
      // the terminal outcome
      progress = await readLatestProgress(options);

      mayWrite = progress?.isWriter ?? false;
    } else {
      mayWrite = true;

      if (claimed.appendedHead !== progress.appendedHead) {
        progress = await readLatestProgress(options);

        mayWrite = progress?.isWriter ?? false;
      }
    }

    if (progress === null) {
      return { plan: { kind: 'none' }, progress: null };
    }
  }

  await options.onProgressFetched?.(progress);

  const isOwedStart = !isLive && (await options.writeOwedStart?.(progress)) === true;

  if (isOwedStart && (await options.deliverWaitingStarts?.()) === true) {
    return runResync(options);
  }

  const lastPlayed = await options.outbox.readLastPlayed();

  const plan = planResync({
    awayMs: pickAwayMs(progress, lastPlayed, (options.now ?? systemClock.now)()),
    mayWrite,
    progress,
    ...(options.capMs !== undefined && { capMs: options.capMs }),
  });

  if (plan.kind !== 'fast-forward') {
    return { plan, progress };
  }

  if (isLive) {
    return { plan: { context: plan.context, kind: 'attach-live' }, progress };
  }

  options.onProgress?.({ attempts: 0, levelUps: 0 });

  const report = await runFastForward({
    budgetMs: plan.budgetMs,
    createID: options.createID,
    loadSimulationInput: options.loadSimulationInput,
    client: options.client,
    progress,
    writeStop: (activityID) =>
      options.outbox.writePendingStopIntent({ activityID, avatarID: options.avatarID }),
    ...(options.onProgress !== undefined && { onProgress: options.onProgress }),
  });

  return { plan, progress, report };
}

async function readLatestProgress(
  options: Readonly<RunResyncOptions>,
): Promise<LatestActivityProgress | null> {
  const callOptions = options.signal === undefined ? undefined : { signal: options.signal };

  const [error, progress] = await safe(
    options.client.getLatestActivityProgress({ avatarID: options.avatarID }, callOptions),
  );

  if (error !== null) {
    if (isDefinedError(error) && error.code === 'NOT_FOUND') {
      return null;
    }

    throw error;
  }

  return progress;
}

async function drainQueuedCheckpoints(
  outbox: Outbox,
  submitter: CheckpointSubmitter,
  progress: Readonly<LatestActivityProgress>,
): Promise<boolean> {
  // a reply that a closed tab never heard leaves rows queued that the server already holds, and it
  // refuses a batch that starts with them
  await outbox.removeConfirmedCheckpoints(progress.activity.id, progress.appendedHead);

  const pending = await outbox.readQueuedCheckpoints(progress.activity.id);

  if (pending.length === 0) {
    return false;
  }

  await submitter.registerActivity({
    activityID: progress.activity.id,
    appendedHead: progress.appendedHead,
    avatarID: progress.activity.avatarID,
    lastHash: progress.activity.lastHash,
    scopeID: progress.activity.scopeID,
    startChainIndex: progress.activity.startChainIndex,
  });

  const remaining = await outbox.readQueuedCheckpoints(progress.activity.id);

  if (remaining.length > 0) {
    throw new Error('queued checkpoints could not be delivered before planning a resync');
  }

  return true;
}

async function claimActivityWriter(
  client: Pick<ActivityServiceClient, 'resumeActivity'>,
  activityID: string,
): Promise<ActivityData | null> {
  const [error, activity] = await safe(client.resumeActivity({ activityID }));

  if (error !== null) {
    if (isDefinedError(error) && error.code === 'NOT_FOUND') {
      return null;
    }

    throw error;
  }

  return activity;
}

// a record of any other head says nothing here: another device played past it, or this one never did
function pickAwayMs(
  progress: Readonly<LatestActivityProgress>,
  lastPlayed: LastPlayedPreference | undefined,
  nowMs: number,
): number | undefined {
  const isHead =
    lastPlayed?.activityID === progress.activity.id && lastPlayed.version === progress.appendedHead;

  return isHead ? nowMs - lastPlayed.playedAtMs : undefined;
}
