import { buildContinuationStartKey } from '../submission/build-continuation-start-key';
import { buildDeferred } from './build-deferred';
import type { StopActivityInput, WorkerContext } from './types';

export async function handleStopActivityMessage(
  context: WorkerContext,
  input: Readonly<StopActivityInput>,
): Promise<void> {
  const deferred = buildDeferred<void>();

  context.getLifecycle().send({
    deferred,
    input: pickStopTarget(context, input),
    type: 'STOP_ACTIVITY',
  });

  await deferred.promise;
}

// a page names the run it last rendered, so a stop sent as that run chains on names the run the live
// continuation succeeds. A start the player chose has its own start key, so a late stop for the run
// before it never ends it
function pickStopTarget(
  context: WorkerContext,
  input: Readonly<StopActivityInput>,
): Readonly<StopActivityInput> {
  const live = context.getActivity();

  if (
    live?.startKey !== buildContinuationStartKey(input.activityID) ||
    live.avatarID !== input.avatarID
  ) {
    return input;
  }

  return { activityID: live.id, avatarID: input.avatarID };
}
