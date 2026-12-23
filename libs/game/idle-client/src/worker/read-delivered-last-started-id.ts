import type { WorkerContext } from './types';

// the fight this device started last, once its start no longer waits here
export async function readDeliveredLastStartedID(
  context: WorkerContext,
  avatarID: string,
): Promise<string | undefined> {
  const outbox = context.getOutbox();

  const lastStarted = await outbox.readLastStartedActivity(avatarID);

  if (lastStarted === undefined) {
    return undefined;
  }

  const waiting = await outbox.readActivityStart(lastStarted.lastActivityID);

  return waiting === undefined ? lastStarted.lastActivityID : undefined;
}
