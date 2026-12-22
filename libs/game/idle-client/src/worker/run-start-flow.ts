import type { ActivityData } from '@vers/contract-activity';
import { buildOptimisticBuildSnapshot } from './build-optimistic-build-snapshot';
import { handleSetActivityMessage } from './handle-set-activity-message';
import { loadActivityStart } from './load-activity-start';
import { submitStopIntent } from './submit-stop-intent';
import type { FlowSignals, StartActivityInput, WorkerContext } from './types';
import type { StartStatus } from './worker-contract';

export async function runStartFlow(
  context: WorkerContext,
  input: Readonly<StartActivityInput>,
  token: string,
  signals: Readonly<FlowSignals>,
): Promise<StartStatus> {
  // a pure unwind: no row has been minted yet, so there is nothing to compensate
  if (isSuperseded(context, token)) {
    return { kind: 'failed' };
  }

  signals.cancel.throwIfAborted();

  const live = context.getActivity();

  // the live run this flow must stop back before installing: an installed row whose simulation is
  // the one actually ticking, not a stopped remnant or a row left by another avatar's turn
  const running = live !== null && context.getSimulation().activity?.id === live.id ? live : null;

  // already running here — the player's request is already satisfied, and re-minting would fork
  // the checkpoint stream the live simulation is already advancing
  if (
    running !== null &&
    running.avatarID === input.avatarID &&
    running.scopeType === input.scopeType &&
    running.scopeID === input.scopeID
  ) {
    return { activityID: running.id, kind: 'attached' };
  }

  // a start folds its build and predecessor from what the last reconstruction recorded, so a
  // worker that has reconstructed nothing since it booted would mint a run the server refuses
  if (!context.hasReconstructed(input.avatarID)) {
    return { kind: 'unreconstructed' };
  }

  // the mint is attempted before the live run is stopped: a mint that fails (a missing cache)
  // leaves the current run intact rather than stranding the worker with no live run and a stale
  // stopped one
  const minted = await loadActivityStart(context, { ...input, startKey: token });

  if (minted === null) {
    return { kind: 'failed' };
  }

  let row = minted;

  if (running !== null) {
    // installing the new run stops the old one too, but only once this flow gets there; every
    // await before then is a window the old run would keep advancing in
    context.getSimulation().stopActivity();

    // the stop flushes the row's earned checkpoints first, so they reach the server before the
    // row closes to further appends
    await submitStopIntent(context, { avatarID: running.avatarID, id: running.id });

    context.resetRewardSlotLedger();

    if (isSuperseded(context, token)) {
      return { kind: 'failed' };
    }

    // the stopped run kept playing through the mint's reads, and the server folds every
    // checkpoint it appended into the next build, so the build is read again once it has halted,
    // and so is the predecessor, because a run stopped before its first checkpoint is dropped
    const predecessorActivityID = await context.getOutbox().readNextPredecessorID(minted.avatarID);

    row = {
      ...minted,
      buildSnapshot: buildOptimisticBuildSnapshot(context, minted.avatarID),
      predecessorActivityID,
    };
  }

  // written before install: a crash here still leaves a recoverable activity start for a later
  // reconcile
  await context.writeMintedActivityStart(row);

  if (isSuperseded(context, token)) {
    await context.getOutbox().removeMintedActivityStart(row);

    return { kind: 'failed' };
  }

  try {
    return await setLiveStartedRow(context, token, row, signals);
  } catch (error) {
    // the fight never ran, so no later start may name it as the one before
    await context.getOutbox().removeMintedActivityStart(row);

    throw error;
  }
}

function isSuperseded(context: WorkerContext, token: string): boolean {
  return context.getStartToken() !== token;
}

async function setLiveStartedRow(
  context: WorkerContext,
  token: string,
  row: Readonly<ActivityData>,
  signals: Readonly<FlowSignals>,
): Promise<StartStatus> {
  // a stop landed mid-start: the fresh row is stopped back durably, as any player stop delivers
  if (signals.stop.aborted) {
    await submitStopIntent(context, row);

    return { kind: 'failed' };
  }

  if (isSuperseded(context, token)) {
    return { kind: 'failed' };
  }

  await handleSetActivityMessage(context, { activity: row });

  // the install's registration await is this flow's last yield; a call that arrived during it
  // owns the claim, and its queued flow will replace this install
  if (isSuperseded(context, token)) {
    return { kind: 'failed' };
  }

  return { activity: row, kind: 'started' };
}
