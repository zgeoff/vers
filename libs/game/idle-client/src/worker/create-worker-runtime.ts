import type { SupportedMessagePort } from '@orpc/client/message-port';
import { RPCHandler } from '@orpc/server/message-port';
import { createId } from '@paralleldrive/cuid2';
import { createTraceContext } from '@vers/trace';
import { systemClock } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import { createActivityServiceClient } from '../submission/create-activity-service-client';
import { createIndexedDBOutbox } from '../submission/create-indexeddb-outbox';
import type { ActivityServiceClient, CheckpointJournal } from '../submission/types';
import { WORKER_TO_CLIENT_CHANNEL } from '../transport/constants';
import { createPlayClient } from './create-play-client';
import type { WorkerCallContext } from './types';

export interface WorkerRuntime {
  readonly handleConnect: (event: MessageEvent) => void;
  readonly stop: () => void;

  readonly upgrade: (port: SupportedMessagePort, callContext: WorkerCallContext) => void;

  readonly [Symbol.dispose]: () => void;
}

interface CreateWorkerRuntimeOptions {
  readonly bundledEngineHash?: string;
  readonly client?: ActivityServiceClient;
  readonly journal?: CheckpointJournal;
  readonly now?: () => number;
  readonly timestep?: number;
}

export function createWorkerRuntime(options: CreateWorkerRuntimeOptions = {}): WorkerRuntime {
  const broadcastChannel = new BroadcastChannel(WORKER_TO_CLIENT_CHANNEL);

  const playClient = createPlayClient({
    ...options,
    clock: systemClock,
    createGameAPI: (hooks) => options.client ?? createActivityServiceClient(hooks),
    createID: createId,
    createTrace: createTraceContext,
    now: options.now ?? (() => performance.now()),
    outbox: createIndexedDBOutbox(),
    tabs: {
      broadcast: (message) => {
        broadcastChannel.postMessage(message);
      },
    },
  });

  const handler = new RPCHandler(playClient.router);

  const upgrade = (port: SupportedMessagePort, callContext: WorkerCallContext) => {
    handler.upgrade(port, { context: callContext });
  };

  const handleConnect = (event: MessageEvent) => {
    const [port] = event.ports;

    invariant(port, 'port is required');

    port.start();

    upgrade(port, {
      close: () => {
        port.close();
      },
    });
  };

  globalThis.addEventListener('online', playClient.handleOnline);
  globalThis.addEventListener('offline', playClient.handleOffline);

  const stop = () => {
    playClient.stop();
    globalThis.removeEventListener('online', playClient.handleOnline);
    globalThis.removeEventListener('offline', playClient.handleOffline);
    broadcastChannel.close();
  };

  return { [Symbol.dispose]: stop, handleConnect, stop, upgrade };
}
