import { DynamicLink, createORPCClient } from '@orpc/client';
import { RPCLink } from '@orpc/client/message-port';
import { ignoreRejection } from '@zgeoff/std';
import { setWriterContention } from '../state/set-writer-contention';
import { createBroadcastPort } from './create-broadcast-port';
import type { WorkerClient } from './types';

interface CreateWebLocksClientOptions {
  readonly createWorker?: () => void;
}

export function createWebLocksClient(
  options: Readonly<CreateWebLocksClientOptions> = {},
): WorkerClient {
  const createWorker = options.createWorker ?? createElectionWorker;

  createWorker();

  // a writer from another build refuses this tab's frames; the tab reports the contention rather
  // than leaving every call pending. A refused link rejects every later call, so the next writer
  // is reached over a fresh one
  const port = createBroadcastPort({
    onRefused: () => {
      link = new RPCLink({ port });

      setWriterContention(true);
    },
  });

  let link = new RPCLink({ port });

  const client: WorkerClient = createORPCClient(new DynamicLink(() => link));

  // oRPC's `RPCLink` has no close-notify of its own, so `pagehide` is the one teardown signal
  // every environment delivers
  window.addEventListener('pagehide', () => {
    ignoreRejection(client.disconnect({}), 'the page is closing, so nothing is left to act on it');
  });

  return client;
}

function createElectionWorker(): Worker {
  // the browser holds the worker for the page's lifetime once constructed; callers discard the
  // handle — the worker's only channel to the page is the broadcast pair, never this reference
  return new Worker(new URL('../worker/worker-election.ts', import.meta.url), { type: 'module' });
}
