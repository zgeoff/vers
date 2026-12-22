import type { WorkerCallContext, WorkerContext } from './types';

export function handleDisconnectMessage(
  context: WorkerContext,
  callContext: WorkerCallContext,
): void {
  // deferred to a macrotask — closing synchronously here would race this very call's own answer,
  // which still has to go out over the same connection
  context.getClock().schedule(() => {
    callContext.close();
  }, 0);
}
