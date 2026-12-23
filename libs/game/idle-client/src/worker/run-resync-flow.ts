import { ORPCError, safe } from '@orpc/client';
import type {
  ActivityData,
  ActivityFailureAction as ContractFailureAction,
} from '@vers/contract-activity';
import type { ActivityCheckpoint, Simulation } from '@vers/idle-core';
import {
  ActivityCheckpointType,
  ActivityFailureAction,
  buildSimulationInput,
  createSimulation,
} from '@vers/idle-core';
import invariant from 'tiny-invariant';
import { loadContentDocument } from '../content/load-content-document';
import { runReconstruction } from '../resync/run-reconstruction';
import { runResync } from '../resync/run-resync';
import type { FastForwardReport, ResyncPlan, ResyncResult } from '../resync/types';
import type { ActivitySubmissionContext } from '../submission/types';
import { WorkerMessageType } from '../types';
import { drainActivityStarts } from './drain-activity-starts';
import { findLiveRun } from './find-live-run';
import { flushPendingStop } from './flush-pending-stop';
import { isAbortError } from './is-abort-error';
import { pickFetchedBaseline } from './pick-fetched-baseline';
import { pickKeepActivityIDs } from './pick-keep-activity-ids';
import { readDeliveredLastStartedID } from './read-delivered-last-started-id';
import { registerSimulationListeners } from './register-simulation-listeners';
import { reportWorkerFault } from './report-worker-fault';
import { resetSimulation } from './reset-simulation';
import { submitStopIntent } from './submit-stop-intent';
import type { FlowSignals, WorkerContext } from './types';
import { updateWriterDisplacedStatus } from './update-writer-displaced-status';
import type { ResyncStatus } from './worker-to-client-message-schema';
import { writeOwedStart } from './write-owed-start';

export async function runResyncFlow(
  context: WorkerContext,
  avatarID: string,
  claim: boolean,
  signals: Readonly<FlowSignals>,
): Promise<void> {
  const heldActivity = context.getActivity();

  // the held activity is stale client state: a run can end server-side and the account switch
  // avatars while this worker still holds the old row, so reset before installing anything for
  // the new avatar
  if (heldActivity !== null && heldActivity.avatarID !== avatarID) {
    resetSimulation(context);
  }

  // the speed was set for the avatar the worker last resynced; another avatar starts at real time
  if (context.getResyncAvatarID() !== avatarID && context.getSimulationSpeed() !== 1) {
    context.setSimulationSpeed(1);
    context.broadcast({ speed: 1, type: WorkerMessageType.SimulationSpeedStatus });
  }

  context.setResyncAvatarID(avatarID);

  try {
    // Held batches must land before the progress fetch, or the resync plans against an appended
    // head those checkpoints are still about to advance.
    await context.getSubmitter().flushHeld();

    // An undelivered stop gates the whole resync: until the server row reads closed, the progress
    // fetch would find it active and plan a catch-up for a run the player already ended.
    await flushPendingStop(context, avatarID);

    const heldStops = await context.getOutbox().readPendingStopIntents();

    if (heldStops.some((stop) => stop.avatarID === avatarID)) {
      emitResyncStatus(context, buildResyncFailure(context, avatarID));
    } else {
      const reconstructed = await runResyncPass(context, avatarID, claim, signals);

      if (reconstructed) {
        context.registerReconstruction(avatarID);
      } else {
        emitResyncStatus(context, buildResyncFailure(context, avatarID));
      }
    }
  } catch (error) {
    if (isAbortError(error, signals.cancel)) {
      return;
    }

    if (error instanceof ORPCError && error.code === 'UNAUTHORIZED') {
      emitResyncStatus(context, { avatarID, kind: 'session-expired' });
    } else {
      reportWorkerFault('resync', error);
      emitResyncStatus(context, buildResyncFailure(context, avatarID));
    }
  }

  // a shutdown closes the tabs' channel, and a send on it throws
  if (signals.cancel.aborted && !signals.stop.aborted) {
    return;
  }

  // a tab reads the worker's live run as the avatar's run only once a resync has settled, since
  // until then a run the outbox still holds has not been installed; the notice carries the
  // simulation, because a run's own updates start only on its first tick
  const liveRun = findLiveRun(context);

  context.registerResyncSettled(avatarID);

  context.broadcast({
    avatarID,
    ...(liveRun !== undefined && { liveRun }),
    state: context.getSimulation().getSnapshot(),
    type: WorkerMessageType.ResyncSettled,
  });
}

function emitResyncStatus(context: WorkerContext, status: Readonly<ResyncStatus>): void {
  context.broadcast({ status, type: WorkerMessageType.ResyncStatus });
}

// a failure before the first reconstruction since boot is the state the tab must name, since the
// worker refuses every start until a reconstruction completes
function buildResyncFailure(context: WorkerContext, avatarID: string): ResyncStatus {
  return { avatarID, kind: context.hasReconstructed(avatarID) ? 'failed' : 'unreconstructed' };
}

// resolves false when the stream the resync rebuilt diverged: a reconstruction that could not
// reproduce the server's own checkpoints leaves the worker as unreconstructed as before
async function runResyncPass(
  context: WorkerContext,
  avatarID: string,
  claim: boolean,
  signals: Readonly<FlowSignals>,
): Promise<boolean> {
  // read before the server's answer, so a start that lands during it is not taken for a deleted one
  const deliveredID = await readDeliveredLastStartedID(context, avatarID);

  const result = await runResync({
    avatarID,
    loadSimulationInput: async (source) => {
      const document = await loadContentDocument(
        context.getClient(),
        context.getOutbox(),
        source.contentVersion,
        signals.cancel,
      );

      return buildSimulationInput(document.encounter, source, {
        failureAction: context.getFailureAction(),
      });
    },
    claimWriter: claim,
    client: context.getClient(),
    deliverWaitingStarts: () => drainActivityStarts(context, avatarID),
    isActivityLive: (activityID) => context.getSimulation().activity?.id === activityID,
    onWriterLost: (activityID) => {
      if (context.getActivity()?.id === activityID) {
        resetSimulation(context);
      }
    },
    onProgress: (progress) => {
      emitResyncStatus(context, { ...progress, kind: 'fast-forwarding' });
    },
    onProgressFetched: async (progress) => {
      // a dirty value is flushed only when it was set for this avatar; otherwise the server's value
      // wins and the cache is rewritten clean, so a leftover from another avatar never reaches the
      // wrong row
      const cached = await context.getOutbox().readFailureActionCache();

      if (context.isFailureActionDirty() && cached?.avatarID === avatarID) {
        await flushFailureAction(context, avatarID, signals.cancel);

        return;
      }

      await updateFailureActionFromServer(
        context,
        avatarID,
        toActivityFailureAction(progress.failureAction),
      );
    },
    signal: signals.cancel,
    createID: context.createID,
    now: context.getClock().now,
    outbox: context.getOutbox(),
    submitter: context.getSubmitter(),
    writeOwedStart: (progress) => writeOwedStart(context, progress),
  });

  try {
    const waitingStarts = await context.getOutbox().readAllActivityStarts();

    await context
      .getOutbox()
      .sweepStaleCheckpoints(
        pickKeepActivityIDs(result, waitingStarts, context.getSimulation().activity?.id),
      );
  } catch (error) {
    // a stranded row costs nothing but disk until the next sweep
    reportWorkerFault('resync', error);
  }

  const reconstructed = await applyResyncResult(context, result, signals);

  if (result.progress === null && deliveredID !== undefined) {
    await context.getOutbox().removeLastStartedActivity(avatarID);
  }

  await updateLatestRunRecords(context, result);

  return reconstructed;
}

async function flushFailureAction(
  context: WorkerContext,
  avatarID: string,
  cancelSignal: AbortSignal,
): Promise<void> {
  const failureAction = context.getFailureAction();

  const [error] = await safe(
    context.getClient().updateFailureAction({ avatarID, failureAction }, { signal: cancelSignal }),
  );

  if (error !== null) {
    return;
  }

  context.setFailureActionDirty(false);

  await context.getOutbox().writeFailureActionCache({ avatarID, dirty: false, failureAction });
}

async function updateFailureActionFromServer(
  context: WorkerContext,
  avatarID: string,
  failureAction: ActivityFailureAction,
): Promise<void> {
  const changed = failureAction !== context.getFailureAction();

  context.setFailureAction(failureAction);
  context.setFailureActionDirty(false);

  await context.getOutbox().writeFailureActionCache({ avatarID, dirty: false, failureAction });

  if (changed) {
    emitFailureActionStatus(context, failureAction);
  }
}

function emitFailureActionStatus(
  context: WorkerContext,
  failureAction: ActivityFailureAction,
): void {
  context.broadcast({ failureAction, type: WorkerMessageType.FailureActionStatus });
}

function toActivityFailureAction(failureAction: ContractFailureAction): ActivityFailureAction {
  return failureAction === 'retry' ? ActivityFailureAction.Retry : ActivityFailureAction.Abort;
}

function applyResyncResult(
  context: WorkerContext,
  result: Readonly<ResyncResult>,
  signals: Readonly<FlowSignals>,
): Promise<boolean> {
  // A fetched row that is no longer active moots any recorded displacement for it: the run is
  // over, so neither a queued eviction settlement nor a lingering notice should tell the player
  // it continues elsewhere.
  const fetchedActivity = result.progress?.activity;

  if (fetchedActivity !== undefined && fetchedActivity.status !== 'active') {
    context.getSubmitter().removeEviction(fetchedActivity.id);

    if (context.getWriterDisplacedActivityID() === fetchedActivity.id) {
      updateWriterDisplacedStatus(context, null);
    }
  }

  if (result.report !== undefined) {
    return applyFastForward(context, result.report, signals);
  }

  if (result.plan.kind === 'rebase') {
    emitResyncStatus(context, { kind: 'capped' });

    return Promise.resolve(true);
  }

  if (result.plan.kind === 'active-elsewhere') {
    applyActiveElsewhere(context, result.plan.activityID);

    return Promise.resolve(true);
  }

  if (result.plan.kind === 'attach-live') {
    return applyAttachLive(context, result.plan, result.progress, signals);
  }

  return Promise.resolve(true);
}

async function applyFastForward(
  context: WorkerContext,
  report: FastForwardReport,
  signals: Readonly<FlowSignals>,
): Promise<boolean> {
  // The progression already broadcast `fast-forwarding`, so it must still resolve — with the
  // displaced outcome, not `done`, since the tallies past the confirmed head never persisted.
  if (report.reason === 'displaced') {
    applyActiveElsewhere(context, report.activity.id);
    emitResyncStatus(context, { activityID: report.activity.id, kind: 'active-elsewhere' });

    return true;
  }

  // the closed row's tallies already persisted, so an avatar switch resolves as a normal outcome;
  // the stamped resync avatar clears too, or the next connectivity proof would resync this same
  // dead avatar again
  if (report.reason === 'avatar-switched') {
    resetSimulation(context);

    context.setResyncAvatarID(null);

    emitResyncStatus(context, {
      activeAvatarName: report.activeAvatarName,
      attempts: report.attempts,
      kind: 'avatar-switched',
      levelUps: report.levelUps,
    });

    return true;
  }

  // the catch-up spent the node's positions on the server alone, so a start minted from the cached
  // place would be refused as stale
  await context.getOutbox().writeNodeAnchor(report.activity.avatarID, report.activity.scopeID, {
    chainIndex: report.activity.startChainIndex,
    nextSeed: report.activity.seed,
  });

  let reconstructed = true;

  if (report.finalRowTerminal) {
    // The plan's abort policy mints its final continuation's row exactly like any other, but the
    // policy's online counterpart never starts a successor — stop this row back durably so the
    // gap reads idle server-side, instead of sitting active for the next resync to revive.
    await submitStopIntent(context, report.activity);
  } else if (report.activity.status === 'active') {
    reconstructed = await applyHeadAttach({
      context,
      activity: report.activity,
      submission: {
        activityID: report.activity.id,
        appendedHead: report.appendedHead,
        avatarID: report.activity.avatarID,
        lastHash: report.activity.lastHash,
        scopeID: report.activity.scopeID,
        startChainIndex: report.activity.startChainIndex,
      },
      signals,
      skipTerminalHead: true,
    });
  }

  // a diverged head attach resolves the announced fast-forward through the outer flow's failure
  // status instead, since `done` would read as a completed catch-up on a worker that still refuses
  // every start
  if (reconstructed) {
    emitResyncStatus(context, {
      attempts: report.attempts,
      kind: 'done',
      levelUps: report.levelUps,
    });
  }

  return reconstructed;
}

function applyActiveElsewhere(context: WorkerContext, activityID: string): void {
  if (context.getActivity()?.id === activityID) {
    resetSimulation(context);
  }

  updateWriterDisplacedStatus(context, activityID);
}

interface ApplyHeadAttachOptions {
  readonly context: WorkerContext;
  readonly activity: Readonly<ActivityData>;
  readonly submission: Readonly<ActivitySubmissionContext>;
  readonly signals: Readonly<FlowSignals>;
  readonly skipTerminalHead: boolean;
}

async function applyHeadAttach(options: ApplyHeadAttachOptions): Promise<boolean> {
  const context = options.context;
  const activity = options.activity;
  const submission = options.submission;
  const signals = options.signals;

  const document = await loadContentDocument(
    context.getClient(),
    context.getOutbox(),
    activity.contentVersion,
    signals.cancel,
  );

  const input = buildSimulationInput(document.encounter, activity, {
    failureAction: context.getFailureAction(),
  });

  if (submission.appendedHead === 0) {
    // a catch-up whose answer was lost moved the place on the server alone
    await context.getOutbox().writeNodeAnchor(activity.avatarID, activity.scopeID, {
      chainIndex: activity.startChainIndex,
      nextSeed: activity.seed,
    });

    await context.getSubmitter().registerActivity(submission);

    const simulation = createSimulation();

    simulation.startActivity(input.avatar, input.activity);

    context.setLatestRun({
      activityID: activity.id,
      avatarID: activity.avatarID,
      baselineXP: activity.buildSnapshot.xp,
      deltaXP: 0,
      tail: null,
    });

    await setLiveSimulationOrStopBack(context, activity, simulation, signals);

    return true;
  }

  const reconstruction = runReconstruction({
    activity: input.activity,
    appendedHead: submission.appendedHead,
    avatar: input.avatar,
  });

  if ('divergence' in reconstruction) {
    emitDivergence(context, activity.id);

    return false;
  }

  // a stop before the next checkpoint leaves the server's anchor here
  if (reconstruction.lastCheckpoint.type !== ActivityCheckpointType.Started) {
    await context.getOutbox().writeNodeAnchor(activity.avatarID, activity.scopeID, {
      chainIndex: activity.startChainIndex + submission.appendedHead,
      nextSeed: reconstruction.lastCheckpoint.nextSeed,
    });
  }

  if (options.skipTerminalHead && isTerminalCheckpoint(reconstruction.lastCheckpoint)) {
    return true;
  }

  const reconstructed = reconstruction.simulation.activity;

  invariant(reconstructed !== null, 'a reconstruction that reached its target holds its activity');

  // the replayed prefix never passes through the live tick, so the next mint's xp fold is seeded
  // from it here — the live ticks that follow carry the record forward
  context.setLatestRun({
    activityID: activity.id,
    avatarID: activity.avatarID,
    baselineXP: activity.buildSnapshot.xp,
    deltaXP: reconstructed.rewards.xp,
    tail: reconstruction.lastCheckpoint,
  });

  await context.getSubmitter().registerActivity({
    ...submission,
    previousNextSeed: reconstruction.lastCheckpoint.nextSeed,
  });

  await setLiveSimulationOrStopBack(context, activity, reconstruction.simulation, signals);

  return true;
}

async function setLiveSimulationOrStopBack(
  context: WorkerContext,
  activity: Readonly<ActivityData>,
  simulation: Simulation,
  signals: Readonly<FlowSignals>,
): Promise<void> {
  if (signals.stop.aborted) {
    await submitStopIntent(context, activity);

    return;
  }

  context.setActivity(activity);
  context.setSimulation(simulation);

  registerSimulationListeners(context, simulation);

  // an install resolves any recorded displacement: this session either took the writer back or
  // moved on to a different run
  updateWriterDisplacedStatus(context, null);
}

function emitDivergence(context: WorkerContext, activityID: string): void {
  reportWorkerFault(
    'checkpoint-stream',
    new Error(`checkpoint stream rejected for activity ${activityID}: reconstruction-divergence`),
  );

  context.broadcast({ activityID, type: WorkerMessageType.CheckpointStreamInvalid });
}

function isTerminalCheckpoint(checkpoint: ActivityCheckpoint): boolean {
  return (
    checkpoint.type === ActivityCheckpointType.Completed ||
    checkpoint.type === ActivityCheckpointType.Failed
  );
}

function applyAttachLive(
  context: WorkerContext,
  plan: Extract<ResyncPlan, { kind: 'attach-live' }>,
  progress: ResyncResult['progress'],
  signals: Readonly<FlowSignals>,
): Promise<boolean> {
  if (context.getSimulation().activity?.id === plan.context.activityID) {
    return Promise.resolve(true);
  }

  invariant(
    progress !== null,
    'an attach-live plan always carries the progress it was decided from',
  );

  return applyHeadAttach({
    context,
    activity: progress.activity,
    submission: plan.context,
    signals,
    skipTerminalHead: false,
  });
}

// A worker with no later run of its own adopts the server's latest row as the next mint's fold
// source and predecessor: a fresh device, or one whose previous run the server closed, otherwise
// mints from xp 0 with no predecessor and is refused.
async function updateLatestRunRecords(
  context: WorkerContext,
  result: Readonly<ResyncResult>,
): Promise<void> {
  const fetched = pickFetchedBaseline(result);

  if (fetched === null) {
    return;
  }

  const activity = fetched.activity;
  const held = context.getLatestRun();
  const heldID = held !== null && held.avatarID === activity.avatarID ? held.activityID : undefined;

  if (
    context.getActivity()?.id !== activity.id &&
    !(await probeRecordAhead(context, heldID, activity.id))
  ) {
    context.setLatestRun({
      activityID: activity.id,
      avatarID: activity.avatarID,
      baselineXP: fetched.xp,
      deltaXP: 0,
      tail: null,
    });
  }

  const lastStarted = await context.getOutbox().readLastStartedActivity(activity.avatarID);

  if (!(await probeRecordAhead(context, lastStarted?.lastActivityID, activity.id))) {
    await context
      .getOutbox()
      .writeLastStartedActivity({ avatarID: activity.avatarID, lastActivityID: activity.id });
  }
}

async function probeRecordAhead(
  context: WorkerContext,
  recordedID: string | undefined,
  fetchedID: string,
): Promise<boolean> {
  if (recordedID === undefined) {
    return false;
  }

  if (recordedID === fetchedID) {
    return true;
  }

  // a start still in the durable store was minted here and has not reached the server, so it
  // succeeds the fetched row rather than preceding it
  return (await context.getOutbox().readActivityStart(recordedID)) !== undefined;
}
