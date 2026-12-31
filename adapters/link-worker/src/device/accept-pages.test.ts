import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import { acceptPages } from './accept-pages';
import { openWorkerPort } from './open-worker-port';
import { createMockLocks } from './test-utils/create-mock-locks';

function setupTest() {
  const locks = createMockLocks();

  const scope = new EventTarget();

  const received: Array<unknown> = [];
  const pages = acceptPages(scope, locks.openClient());

  const connect = (kind: 'connect' | 'message', port: MessagePort) => {
    onTestFinished(() => {
      port.close();
    });

    scope.dispatchEvent(Object.assign(new Event(kind), { ports: [port] }));
  };

  return {
    received,
    openShared: () => {
      const channel = new MessageChannel();

      connect('connect', channel.port2);

      return openWorkerPort({ port: channel.port1 }, locks.openClient());
    },
    openOwn: () =>
      openWorkerPort(
        {
          postMessage: (_message: unknown, transfer: unknown) => {
            const ports: ReadonlyArray<unknown> = Array.isArray(transfer) ? transfer : [];
            const [port] = ports;

            if (port instanceof MessagePort) {
              connect('message', port);
            }
          },
        },
        locks.openClient(),
      ),
    start: () => {
      pages.start((port) => {
        port.addEventListener('message', (event) => {
          received.push(event.data);
        });
      });
    },
  };
}

test('it takes a page that connected and called before the device was ready', async () => {
  const ctx = setupTest();

  ctx.openShared().postMessage('early');
  ctx.start();

  await waitFor(() => {
    expect(ctx.received).toStrictEqual(['early']);
  });
});

test('it takes a later tab of a shared worker, and the one page of its own worker', async () => {
  const ctx = setupTest();

  ctx.start();
  ctx.openShared().postMessage('shared');
  ctx.openOwn().postMessage('own');

  await waitFor(() => {
    expect(new Set(ctx.received)).toStrictEqual(new Set(['own', 'shared']));
  });
});
