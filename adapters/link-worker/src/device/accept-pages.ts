import { openPeerPort } from './open-peer-port';
import type { LinkPort, Locks } from './types';

type OnPage = (port: LinkPort) => void;

// Takes each page that connects to this worker. Call it before the first await of the start file,
// because the browser tells a shared worker of its first page once, right after the file ran.
export function acceptPages(
  scope: Pick<EventTarget, 'addEventListener'>,
  locks: Locks,
): { readonly start: (onPage: OnPage) => void } {
  const early: Array<LinkPort> = [];

  let tellPage: OnPage = (port) => {
    early.push(port);
  };

  const receivePort = (event: Event) => {
    const ports: ReadonlyArray<unknown> =
      'ports' in event && Array.isArray(event.ports) ? event.ports : [];

    const [port] = ports;

    if (port instanceof MessagePort) {
      tellPage(openPeerPort(port, locks));
    }
  };

  // a shared worker gets its page's port in a connect event, and one tab's worker in a message
  scope.addEventListener('connect', receivePort);
  scope.addEventListener('message', receivePort);

  return {
    start: (onPage) => {
      tellPage = onPage;

      for (const port of early.splice(0)) {
        onPage(port);
      }
    },
  };
}
