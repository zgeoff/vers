import { createBackgroundWork, isRecord } from '@zgeoff/std';
import type { LinkPort, Locks } from './types';

interface PeerMessage {
  readonly kind: 'peer';
  readonly lock: string;
}

// A browser tells neither side when the other one dies, but it frees every lock that the dead one
// held. So each side holds a lock, names it to the other, and waits for the other's.
export function openPeerPort(port: MessagePort, locks: Locks): LinkPort {
  const events = new EventTarget();

  const closed = Promise.withResolvers<void>();
  let isOpen = true;

  // a page calls while its worker is still starting, and nothing there listens yet
  let early: Array<unknown> | null = [];

  const close = () => {
    if (isOpen) {
      isOpen = false;

      closed.resolve();
      port.close();
      events.dispatchEvent(new Event('close'));
    }
  };

  const answerFreed = () => {
    close();

    return Promise.resolve();
  };

  // with no lock, neither side could tell that the other one died
  const background = createBackgroundWork({ onError: close });

  port.addEventListener('close', close);

  port.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (isTroubleNews(event.data)) {
      events.dispatchEvent(new MessageEvent('trouble', { data: event.data }));

      return;
    }

    if (!isPeerMessage(event.data)) {
      if (early) {
        early.push(event.data);
      } else {
        events.dispatchEvent(new MessageEvent('message', { data: event.data }));
      }

      return;
    }

    const lockOfPeer = event.data.lock;

    // the browser grants it once the other side is gone
    background.run("wait for the other side's lock", () => locks.request(lockOfPeer, answerFreed));
  });

  const lock = `vers-link-${crypto.randomUUID()}`;

  const holdLock = () => {
    port.postMessage({ kind: 'peer', lock } satisfies PeerMessage);

    // a worker outlives its pages, so it frees the lock of each link that closed
    return closed.promise;
  };

  background.run('hold a lock', () => locks.request(lock, holdLock));
  port.start();

  const addEventListener = (...listening: Parameters<EventTarget['addEventListener']>) => {
    events.addEventListener(...listening);

    if (listening[0] === 'message') {
      const waiting = early ?? [];

      early = null;

      for (const data of waiting) {
        events.dispatchEvent(new MessageEvent('message', { data }));
      }
    }
  };

  return {
    addEventListener,
    postMessage: (message: unknown) => {
      port.postMessage(message);
    },
  };
}

// whoever listens for it reads the rest
function isTroubleNews(message: unknown): boolean {
  return isRecord(message) && message['kind'] === 'trouble';
}

function isPeerMessage(message: unknown): message is PeerMessage {
  return (
    typeof message === 'object' &&
    message !== null &&
    'kind' in message &&
    message.kind === 'peer' &&
    'lock' in message &&
    typeof message.lock === 'string'
  );
}
