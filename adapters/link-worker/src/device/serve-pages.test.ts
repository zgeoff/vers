import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import { acceptPages } from './accept-pages';
import { connectDevice } from './connect-device';
import { hearTrouble } from './hear-trouble';
import { openWorkerPort } from './open-worker-port';
import { servePages } from './serve-pages';
import { buildMockDeviceCalls } from './test-utils/build-mock-device-calls';
import { buildMockServerCalls } from './test-utils/build-mock-server-calls';
import { createMockLocks } from './test-utils/create-mock-locks';

function setupTest() {
  const locks = createMockLocks();

  const scope = new EventTarget();

  const faults: Array<unknown> = [];
  const disk = { isFull: false };

  const openDevice = () =>
    disk.isFull
      ? Promise.reject(new Error('the disk is full'))
      : Promise.resolve({
          openPage: () => ({
            calls: buildMockDeviceCalls({ readNotices: () => Promise.resolve([]) }),
            close: () => {},
          }),
        });

  // a tab that connects to the worker, and what its player sees
  const openTab = () => {
    const troubles: Array<string | null> = [];

    const device = connectDevice(() => {
      const channel = new MessageChannel();

      onTestFinished(() => {
        channel.port1.close();
        channel.port2.close();
      });

      const port = openWorkerPort({ port: channel.port1 }, locks.openClient());

      hearTrouble(port, (trouble) => {
        troubles.push(trouble);
      });

      scope.dispatchEvent(Object.assign(new Event('connect'), { ports: [channel.port2] }));

      return port;
    });

    return { device, troubles };
  };

  return {
    disk,
    faults,
    openTab,
    startWorker: () => {
      const opened = servePages({
        pages: acceptPages(scope, locks.openClient()),
        openDevice,
        server: buildMockServerCalls({}),
        recordFault: (fault) => {
          faults.push(fault);
        },
      });

      return { opened };
    },
  };
}

test('it tells each page that the save cannot open, and records the fault', async () => {
  const ctx = setupTest();

  ctx.disk.isFull = true;

  ctx.startWorker();

  const first = ctx.openTab();

  await waitFor(() => {
    expect(first.troubles.at(-1)).toBe('failed');
  });

  const second = ctx.openTab();

  await waitFor(() => {
    expect({ first: first.troubles, second: second.troubles }).toStrictEqual({
      first: ['failed', null, 'failed'],
      second: [null, 'failed'],
    });
  });

  expect(ctx.faults).toStrictEqual([new Error('the disk is full'), new Error('the disk is full')]);
});

test('it serves every page once a page connects after the save can open', async () => {
  const ctx = setupTest();

  ctx.disk.isFull = true;

  ctx.startWorker();

  const first = ctx.openTab();

  await waitFor(() => {
    expect(first.troubles.at(-1)).toBe('failed');
  });

  ctx.disk.isFull = false;

  const second = ctx.openTab();

  const answers = await Promise.all([first.device.readNotices(), second.device.readNotices()]);

  expect({ answers, first: first.troubles, second: second.troubles }).toStrictEqual({
    answers: [[], []],
    first: ['failed', null, null],
    second: [null, null],
  });
});

test('it clears the trouble of an earlier worker from a page that connects later', async () => {
  const ctx = setupTest();

  await ctx.startWorker().opened;

  const tab = ctx.openTab();

  await tab.device.readNotices();

  expect(tab.troubles).toStrictEqual([null]);
});
