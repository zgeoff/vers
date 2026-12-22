import { ignoreRejection } from '@zgeoff/std';
import { reportWorkerFault } from './report-worker-fault';
import { runReconnectRecovery } from './run-reconnect-recovery';
import type { WorkerLifecycleContext } from './types';

export function scheduleReconnectRecovery(context: WorkerLifecycleContext): void {
  const recover = async (): Promise<void> => {
    try {
      await context.failureActionSeeded;
      await runReconnectRecovery(context.runtime);
    } catch (error) {
      reportWorkerFault('reconnect', error);
    }
  };

  ignoreRejection(recover(), 'reportWorkerFault has the failure');
}
