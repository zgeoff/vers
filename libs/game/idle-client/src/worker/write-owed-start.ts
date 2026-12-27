import type { LatestActivityProgress } from '../resync/types';
import { buildContinuationStartKey } from '../submission/build-continuation-start-key';
import { loadActivityStart } from './load-activity-start';
import { pickPostTerminalAction } from './pick-post-terminal-action';
import type { WorkerContext } from './types';

// A tab can die after it saved the end of a fight and before it saved the start of the next. Only a
// worker that has run nothing yet can tell: in any other, the next start may still be on its way.
export async function writeOwedStart(
  context: WorkerContext,
  progress: Readonly<LatestActivityProgress>,
): Promise<boolean> {
  const ended = progress.activity;
  const outbox = context.getOutbox();

  const lastPlayed = await outbox.readLastPlayed();

  if (
    context.hasReconstructed(ended.avatarID) ||
    ended.status !== 'stopped' ||
    lastPlayed?.endedAs === undefined ||
    lastPlayed.activityID !== ended.id ||
    lastPlayed.version !== progress.appendedHead
  ) {
    return false;
  }

  const action = pickPostTerminalAction({
    checkpointType: lastPlayed.endedAs,
    failureAction: context.getFailureAction(),
    remainingBudgetMs: context.getRemainingBudgetMs(),
  });

  if (action !== 'start-next') {
    await outbox.removeLastPlayed(ended.id);

    return false;
  }

  const start = await loadActivityStart(context, {
    avatarID: ended.avatarID,
    predecessorActivityID: ended.id,
    scopeID: ended.scopeID,
    scopeType: ended.scopeType,
    startKey: buildContinuationStartKey(ended.id),
  });

  // a stop that landed during the reads above took the record away
  const current = await outbox.readLastPlayed();

  if (start === null || current?.activityID !== ended.id) {
    return false;
  }

  const playedAt = new Date(lastPlayed.playedAtMs);

  // the time away counts from the end of the last fight, and the server's own fold is the build
  await context.writeMintedActivityStart({
    ...start,
    buildSnapshot: progress.optimisticBuild,
    createdAt: playedAt,
    playedAt,
    startedAt: playedAt,
  });

  return true;
}
