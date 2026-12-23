import { buildUndeliveredWork } from '../submission/build-undelivered-work';
import { collectOwnedActivityIDs } from '../submission/collect-owned-activity-ids';
import type { WorkerContext } from './types';
import type { UndeliveredWork, UndeliveredWorkInput } from './worker-contract';

export async function handleReadUndeliveredWorkMessage(
  context: WorkerContext,
  input: Readonly<UndeliveredWorkInput>,
): Promise<UndeliveredWork> {
  const [starts, checkpoints] = await Promise.all([
    context.getOutbox().readAllActivityStarts(),
    context.getOutbox().readAllQueuedCheckpoints(),
  ]);

  const owned = collectOwnedActivityIDs({ avatarIDs: input.avatarIDs, checkpoints, starts });

  return buildUndeliveredWork({
    checkpoints: checkpoints.filter((checkpoint) => owned.has(checkpoint.activityID)),
    startIDs: starts.filter((start) => owned.has(start.id)).map((start) => start.id),
  });
}
