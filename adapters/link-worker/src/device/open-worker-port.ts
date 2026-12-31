import { openPeerPort } from './open-peer-port';
import type { LinkPort, Locks } from './types';

type OpenedWorker = Pick<SharedWorker, 'port'> | Pick<Worker, 'postMessage'>;

// The page's port to its worker: the one that every tab shares, or this tab's own.
export function openWorkerPort(worker: OpenedWorker, locks: Locks): LinkPort {
  if ('port' in worker) {
    return openPeerPort(worker.port, locks);
  }

  const channel = new MessageChannel();

  worker.postMessage(null, [channel.port2]);

  return openPeerPort(channel.port1, locks);
}
