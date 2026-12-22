import { implement } from '@orpc/server';
import { formatStartDetail } from './format-start-detail';
import { handleCacheNodeSeedsMessage } from './handle-cache-node-seeds-message';
import { handleDisconnectMessage } from './handle-disconnect-message';
import { handleInitializeMessage } from './handle-initialize-message';
import { handleReadDebugSnapshotMessage } from './handle-read-debug-snapshot-message';
import { handleReadUndeliveredWorkMessage } from './handle-read-undelivered-work-message';
import { handleRemoveUndeliveredWorkMessage } from './handle-remove-undelivered-work-message';
import { handleReportOnlineMessage } from './handle-report-online-message';
import { handleSetFailureActionMessage } from './handle-set-failure-action-message';
import { handleSetSimulationSpeedMessage } from './handle-set-simulation-speed-message';
import { handleStartActivityMessage } from './handle-start-activity-message';
import { handleStopActivityMessage } from './handle-stop-activity-message';
import type { WorkerCallContext, WorkerContext } from './types';
import { workerContract } from './worker-contract';

const ACK = { ok: true as const };

export function createWorkerRouter(context: WorkerContext, ready: Readonly<Promise<void>>) {
  const os = implement(workerContract).$context<WorkerCallContext>();

  return {
    cacheNodeSeeds: os.cacheNodeSeeds.handler(async (opts) => {
      await ready;
      await handleCacheNodeSeedsMessage(context, opts.input);

      return ACK;
    }),

    disconnect: os.disconnect.handler(async (opts) => {
      await ready;

      handleDisconnectMessage(context, opts.context);

      return ACK;
    }),

    initialize: os.initialize.handler(async () => {
      await ready;

      return handleInitializeMessage(context);
    }),

    readDebugSnapshot: os.readDebugSnapshot.handler(async () => {
      await ready;

      return handleReadDebugSnapshotMessage(context);
    }),

    readUndeliveredWork: os.readUndeliveredWork.handler(async (opts) => {
      await ready;

      return handleReadUndeliveredWorkMessage(context, opts.input);
    }),

    removeUndeliveredWork: os.removeUndeliveredWork.handler(async (opts) => {
      await ready;
      await handleRemoveUndeliveredWorkMessage(context, opts.input);

      return ACK;
    }),

    reportOnline: os.reportOnline.handler(async (opts) => {
      await ready;
      await handleReportOnlineMessage(context, opts.input);

      return ACK;
    }),

    setFailureAction: os.setFailureAction.handler(async (opts) => {
      await ready;

      return handleSetFailureActionMessage(context, opts.input);
    }),

    setSimulationSpeed: os.setSimulationSpeed.handler(async (opts) => {
      await ready;

      return handleSetSimulationSpeedMessage(context, opts.input);
    }),

    startActivity: os.startActivity.handler(async (opts) => {
      await ready;

      const status = await handleStartActivityMessage(context, opts.input);

      context
        .getDebugRecorder()
        .recordEvent('start', formatStartDetail(opts.input.scopeID, status));

      return status;
    }),

    stopActivity: os.stopActivity.handler(async (opts) => {
      await ready;
      await handleStopActivityMessage(context, opts.input);

      return ACK;
    }),
  };
}
