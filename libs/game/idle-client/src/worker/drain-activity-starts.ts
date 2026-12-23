import type { ActivityData } from '@vers/contract-activity';
import { ingestAndBroadcastActivityStart } from './ingest-and-broadcast-activity-start';
import type { WorkerContext } from './types';

export async function drainActivityStarts(
  context: WorkerContext,
  avatarID: string,
): Promise<boolean> {
  const allRows = await context.getOutbox().readAllActivityStarts();

  const rows = allRows.filter((row) => row.avatarID === avatarID);
  const ordered = sortByPredecessor(rows);

  const dropped = new Set<string>();
  const deferred = new Set<string>();

  let hasIngested = false;

  for (const row of ordered) {
    const predecessorID = row.predecessorActivityID;

    if (predecessorID !== null && dropped.has(predecessorID)) {
      await removeUnverifiableStartRow(context, row.id);

      dropped.add(row.id);
      continue;
    }

    // the successor's anchor sits past the position its deferred predecessor has yet to advance,
    // so the server's anchor check refuses it until the predecessor lands: it waits with it
    if (predecessorID !== null && deferred.has(predecessorID)) {
      deferred.add(row.id);
      continue;
    }

    const outcome = await ingestAndBroadcastActivityStart(context, row.id);

    // the service never answered: every later row would fail the same way, so the drain marks the
    // connection down and leaves the rest for the next recovery
    if (outcome === 'undelivered') {
      context.updateConnectivity(false);
      break;
    }

    if (outcome === 'rejected') {
      // ingest already removed the pending row; clear the queued checkpoints that would
      // otherwise build onto an activity start that will never exist, and cascade to its
      // successors
      await context.getOutbox().removeQueuedCheckpoints(row.id);

      dropped.add(row.id);
      continue;
    }

    if (outcome === 'deferred') {
      deferred.add(row.id);
      continue;
    }

    if (outcome !== 'ingested') {
      continue;
    }

    hasIngested = true;

    // repair the durable predecessor a reload orphaned: record this drained activity start as the
    // avatar's last-started, so the next start stamps it rather than a stale or absent predecessor
    await context
      .getOutbox()
      .writeLastStartedActivity({ avatarID: row.avatarID, lastActivityID: row.id });

    await context.getSubmitter().registerActivity({
      activityID: row.id,
      appendedHead: 0,
      avatarID: row.avatarID,
      lastHash: row.startHash,
      previousNextSeed: row.seed,
      scopeID: row.scopeID,
      startChainIndex: row.startChainIndex,
    });
  }

  await removeDroppedLastStarted(context, avatarID, dropped);

  return hasIngested;
}

function sortByPredecessor(rows: ReadonlyArray<ActivityData>): Array<ActivityData> {
  const byID = new Map(rows.map((row) => [row.id, row]));
  const visited = new Set<string>();

  const ordered: Array<ActivityData> = [];

  const collectInOrder = (row: Readonly<ActivityData>): void => {
    if (visited.has(row.id)) {
      return;
    }

    visited.add(row.id);

    const predecessor =
      row.predecessorActivityID === null ? undefined : byID.get(row.predecessorActivityID);

    if (predecessor !== undefined) {
      collectInOrder(predecessor);
    }

    ordered.push(row);
  };

  for (const row of rows) {
    collectInOrder(row);
  }

  return ordered;
}

async function removeUnverifiableStartRow(
  context: WorkerContext,
  activityID: string,
): Promise<void> {
  await context.getOutbox().removeActivityStart(activityID);
  await context.getOutbox().removeQueuedCheckpoints(activityID);
}

async function removeDroppedLastStarted(
  context: WorkerContext,
  avatarID: string,
  dropped: ReadonlySet<string>,
): Promise<void> {
  const lastStarted = await context.getOutbox().readLastStartedActivity(avatarID);

  if (lastStarted !== undefined && dropped.has(lastStarted.lastActivityID)) {
    await context.getOutbox().removeLastStartedActivity(avatarID);
  }
}
