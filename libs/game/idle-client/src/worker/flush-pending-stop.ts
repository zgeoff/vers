import { isDefinedError, safe } from '@orpc/client';
import type { CheckpointSubmitter } from '../submission/create-checkpoint-submitter';
import type { PendingStopIntent } from '../submission/types';
import type { WorkerContext } from './types';

export type PendingStopFlushOutcome = 'delivered' | 'none' | 'undelivered';

export async function flushPendingStop(
  context: WorkerContext,
  avatarID: string | undefined,
): Promise<PendingStopFlushOutcome> {
  const intents = await context.getOutbox().readPendingStopIntents();

  if (intents.length === 0) {
    return 'none';
  }

  const blockedAvatarIDs = new Set<string>();

  // oldest first: the server admits an avatar's next fight only once the one before it has closed
  for (const intent of intents) {
    if (blockedAvatarIDs.has(intent.avatarID)) {
      continue;
    }

    const isReachable = await probeReachable(context, intent.avatarID, avatarID);

    const isDelivered = isReachable ? await deliverStop(context, intent) : false;

    if (!isDelivered) {
      blockedAvatarIDs.add(intent.avatarID);
    }
  }

  return blockedAvatarIDs.size === 0 ? 'delivered' : 'undelivered';
}

// the server answers a stop for another account's avatar as if the fight were gone, and that account
// still needs its stop
async function probeReachable(
  context: WorkerContext,
  avatarID: string,
  playingAvatarID: string | undefined,
): Promise<boolean> {
  if (avatarID === playingAvatarID) {
    return true;
  }

  const [error] = await safe(context.getClient().getLatestActivityProgress({ avatarID }));

  return error === null;
}

const REFUSED_FLUSH_STATES: ReadonlySet<string> = new Set(['evicted', 'invalid']);

async function deliverStop(
  context: WorkerContext,
  intent: Readonly<PendingStopIntent>,
): Promise<boolean> {
  const submitter = context.getSubmitter();

  // the server admits a start only on the anchor its predecessor's last checkpoint leaves, so a run
  // the stopped one chained on offline lands first, or the stopped run's start defers behind it
  for (const activityID of await readStartChain(context, intent.activityID)) {
    await flushQueue(context, submitter, activityID, intent.avatarID);
  }

  // a stop request seals the row, so a checkpoint still waiting on the network would never land
  // after it; a stream the server refused never delivers, and the stop goes ahead without it
  const remaining = await context.getOutbox().readQueuedCheckpoints(intent.activityID, 1);

  const flushState = submitter
    .collectActivityStates()
    .find((state) => state.activityID === intent.activityID)?.state;

  if (remaining.length > 0 && flushState !== undefined && !REFUSED_FLUSH_STATES.has(flushState)) {
    return false;
  }

  // a fight stopped before its first checkpoint has nothing to settle, so its start is never sent
  const start = await context.getOutbox().readActivityStart(intent.activityID);

  if (start !== undefined && remaining.length === 0) {
    await context.getOutbox().removeMintedActivityStart(start);
  }

  const [error] = await safe(
    context.getClient().stopActivity({
      activityID: intent.activityID,
      avatarID: intent.avatarID,
    }),
  );

  const superseded =
    isDefinedError(error) && (error.code === 'NOT_FOUND' || error.code === 'SESSION_EVICTED');

  if (error !== null && !superseded) {
    return false;
  }

  await context.getOutbox().removePendingStopIntent(intent.activityID);

  return true;
}

// oldest first, back to the first activity the server already admitted, which holds no start row
async function readStartChain(context: WorkerContext, activityID: string): Promise<Array<string>> {
  const chain = [activityID];

  let start = await context.getOutbox().readActivityStart(activityID);

  while (
    start?.predecessorActivityID !== undefined &&
    start.predecessorActivityID !== null &&
    !chain.includes(start.predecessorActivityID)
  ) {
    chain.unshift(start.predecessorActivityID);

    start = await context.getOutbox().readActivityStart(start.predecessorActivityID);
  }

  return chain;
}

async function flushQueue(
  context: WorkerContext,
  submitter: CheckpointSubmitter,
  activityID: string,
  avatarID: string,
): Promise<void> {
  const isRegistered = submitter
    .collectActivityStates()
    .some((state) => state.activityID === activityID);

  const queued = await context.getOutbox().readQueuedCheckpoints(activityID);

  const first = queued.at(0);

  // a worker that booted after the stop holds no stream for the activity, so its queue rebuilds the
  // stream from the outbox rows themselves before the stop request seals the row
  if (!isRegistered && first !== undefined) {
    await submitter.registerActivity({
      activityID,
      appendedHead: first.version - 1,
      avatarID,
      lastHash: first.prevHash,
      startChainIndex: first.payload.chainIndex - first.version,
    });
  } else {
    await submitter.flushNow(activityID);
  }
}
