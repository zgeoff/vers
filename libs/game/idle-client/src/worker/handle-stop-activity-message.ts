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

// a page names the run it last rendered, so a stop sent as that run ends and chains on reaches the
// worker naming the run the live one continues: the player ended play, and the live run is the one
// to stop
function pickStopTarget(
  context: WorkerContext,
  input: Readonly<StopActivityInput>,
): Readonly<StopActivityInput> {
  const live = context.getActivity();

  if (live?.predecessorActivityID !== input.activityID || live.avatarID !== input.avatarID) {
    return input;
  }

  return { activityID: live.id, avatarID: input.avatarID };
}
