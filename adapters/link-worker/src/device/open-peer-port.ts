import type { LinkPort } from './types';

interface Locks {
  readonly request: (name: string, run: () => Promise<void>) => Promise<unknown>;
}

interface PeerMessage {
  readonly kind: 'peer';
  readonly lock: string;
}

// A browser tells neither side when the other one dies, but it frees every lock that the dead one
// held. So each side holds a lock, names it to the other, and waits for the other's.
export function openPeerPort(port: MessagePort, locks: Locks): LinkPort {
  const events = new EventTarget();

  let isOpen = true;

  const close = () => {
    if (isOpen) {
      isOpen = false;

      port.close();
      events.dispatchEvent(new Event('close'));
    }
  };

  port.addEventListener('close', close);

  port.addEventListener('message', (event: MessageEvent<unknown>) => {
    if (!isPeerMessage(event.data)) {
      events.dispatchEvent(new MessageEvent('message', { data: event.data }));

      return;
    }

    // the browser grants it once the other side is gone
    locks.request(event.data.lock, () => {
      close();

      return Promise.resolve();
    });
  });

  const lock = `vers-link-${crypto.randomUUID()}`;

  locks.request(lock, () => {
    port.postMessage({ kind: 'peer', lock } satisfies PeerMessage);

    // this side holds it for as long as it lives
    return new Promise(() => {});
  });

  port.start();

  return {
    addEventListener: events.addEventListener.bind(events),
    postMessage: (message: unknown) => {
      port.postMessage(message);
    },
  };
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
