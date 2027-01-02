import { expect, mock, onTestFinished, test } from 'bun:test';
import type { ServerCalls, ShownItem } from '@vers/device-contract';
import { waitFor } from '@zgeoff/testing';
import { connectDevice } from './connect-device';
import { serveDevice } from './serve-device';
import { buildMockDeviceCalls } from './test-utils/build-mock-device-calls';
import { buildMockServerCalls } from './test-utils/build-mock-server-calls';
import { openChannelLink } from './test-utils/open-channel-link';
import { openLineLink } from './test-utils/open-line-link';
import type { TestLink } from './test-utils/types';

type Overrides = Parameters<typeof buildMockDeviceCalls>[0];

function setupTest(openLink: () => TestLink) {
  const opened: Array<TestLink> = [];
  const closed = Promise.withResolvers<void>();

  onTestFinished(() => {
    for (const link of opened) {
      link.stop();
    }
  });

  return {
    opened,
    closed: closed.promise,
    idle: {
      kind: 'status',
      status: {
        mustSignIn: false,
        mustUpdate: false,
        isOffline: false,
        playsUntilMs: null,
        doing: { kind: 'idle' },
      },
    } satisfies ShownItem,
    connect: (overrides: Overrides, serverOverrides: Partial<ServerCalls> = {}) =>
      connectDevice(() => {
        const link = openLink();
        const calls = buildMockDeviceCalls(overrides);
        const server = buildMockServerCalls(serverOverrides);

        opened.push(link);

        serveDevice(link.deviceEnd, { calls, server, close: closed.resolve });

        return link.pageEnd;
      }),
  };
}

test.each([
  ['a worker port', openChannelLink],
  ['lines of text', openLineLink],
])('it carries a call and its answer over %s', async (_name, openLink) => {
  const ctx = setupTest(openLink);
  const taken: Array<unknown> = [];

  const device = ctx.connect({
    chooseAvatar: (input) => {
      taken.push(input);

      return Promise.resolve({ kind: 'refused', reason: 'no-avatar-chosen' });
    },
  });

  const answer = await device.chooseAvatar({ avatarID: 'a "\n é' });

  expect({ taken, answer }).toStrictEqual({
    taken: [{ avatarID: 'a "\n é' }],
    answer: { kind: 'refused', reason: 'no-avatar-chosen' },
  });
});

test.each([
  ['a worker port', openChannelLink],
  ['lines of text', openLineLink],
])("it carries a screen's call to a server and its answer over %s", async (_name, openLink) => {
  const ctx = setupTest(openLink);
  const taken: Array<unknown> = [];

  const device = ctx.connect(
    {},
    {
      callFeature: (input) => {
        taken.push(input);

        return Promise.resolve({
          kind: 'answered',
          value: { kind: 'answered', answer: { offers: [] } },
        });
      },
    },
  );

  const call = {
    accountID: 'ada',
    input: { feature: 'shop', name: 'listOffers', avatarID: 'a', input: { afterID: null } },
  };

  const answer = await device.server.callFeature(call);

  expect({ taken, answer }).toStrictEqual({
    taken: [call],
    answer: { kind: 'answered', value: { kind: 'answered', answer: { offers: [] } } },
  });
});

test.each([
  ['the new name once the game has taken it', { kind: 'renamed' }, [['a', 'Sage']]],
  ['no name that the game refused', { kind: 'name-taken' }, []],
] as const)('it saves on this device %s', async (_name, value, saved) => {
  const ctx = setupTest(openLineLink);
  const taken: Array<unknown> = [];

  const device = ctx.connect(
    {
      writeName: (avatarID, name) => {
        taken.push([avatarID, name]);

        return Promise.resolve();
      },
    },
    { renameAvatar: () => Promise.resolve({ kind: 'answered', value }) },
  );

  const answer = await device.server.renameAvatar({
    accountID: 'ada',
    input: { avatarID: 'a', name: 'Sage' },
  });

  expect({ answer, taken }).toStrictEqual({
    answer: { kind: 'answered', value },
    taken: [...saved],
  });
});

test('it asks for the news that an avatar is gone before it answers that the game deleted it', async () => {
  const ctx = setupTest(openLineLink);
  let asks = 0;

  const device = ctx.connect(
    {
      askForNews: () => {
        asks += 1;

        return Promise.resolve();
      },
    },
    {
      deleteAvatar: () => Promise.resolve({ kind: 'answered', value: { kind: 'deleted' } }),
    },
  );

  const answer = await device.server.deleteAvatar({
    accountID: 'ada',
    input: { avatarID: 'a', name: 'Sage' },
  });

  expect({ answer, asks }).toStrictEqual({
    answer: { kind: 'answered', value: { kind: 'deleted' } },
    asks: 1,
  });
});

test("it hears from a screen's call to the game whether there is a connection", async () => {
  const ctx = setupTest(openLineLink);
  const heard: Array<boolean> = [];

  const answers = [{ kind: 'no-answer' }, { kind: 'answered', value: [] }] satisfies ReadonlyArray<
    Awaited<ReturnType<ServerCalls['listAvatars']>>
  >;

  const device = ctx.connect(
    {
      setOffline: (isOffline) => {
        heard.push(isOffline);
      },
    },
    { listAvatars: () => Promise.resolve(answers.shift() ?? { kind: 'not-found' }) },
  );

  await device.server.listAvatars({ accountID: 'ada' });
  await device.server.listAvatars({ accountID: 'ada' });
  await device.server.listAvatars({ accountID: 'ada' });

  expect(heard).toStrictEqual([true, false]);
});

test("it hears from a screen's calls to the game and to a feature that the app is too old", async () => {
  const ctx = setupTest(openLineLink);
  const askToUpdate = mock(() => {});

  const device = ctx.connect(
    { askToUpdate },
    {
      listAvatars: () => Promise.resolve({ kind: 'app-outdated' }),
      callFeature: () => Promise.resolve({ kind: 'app-outdated' }),
    },
  );

  const listed = await device.server.listAvatars({ accountID: 'ada' });

  const called = await device.server.callFeature({
    accountID: 'ada',
    input: { feature: 'shop', name: 'buy', avatarID: 'a', input: null },
  });

  expect({ listed, called, asks: askToUpdate.mock.calls.length }).toStrictEqual({
    listed: { kind: 'app-outdated' },
    called: { kind: 'app-outdated' },
    asks: 2,
  });
});

test("it answers no-answer to a screen's call when the device died before it", async () => {
  const ctx = setupTest(openLineLink);
  const device = ctx.connect({});

  ctx.opened[0]?.killDevice();

  const answer = await device.server.renameAvatar({
    accountID: 'ada',
    input: { avatarID: 'a', name: 'Sage' },
  });

  expect(answer).toStrictEqual({ kind: 'no-answer' });
});

test('it carries a watch of a page that has no avatar', async () => {
  const ctx = setupTest(openChannelLink);

  const device = ctx.connect({
    watch: async function* watch(input) {
      if (input.avatarID === null) {
        yield await Promise.resolve(ctx.idle);
      }
    },
  });

  const items = await Array.fromAsync(device.watch({ avatarID: null }));

  expect(items).toStrictEqual([ctx.idle]);
});

test.each([
  ['a worker port', openChannelLink],
  ['lines of text', openLineLink],
])('it carries each item of a watch over %s, in order', async (_name, openLink) => {
  const ctx = setupTest(openLink);

  const device = ctx.connect({
    watch: async function* watch() {
      yield await Promise.resolve(ctx.idle);
      yield { kind: 'changed' };
    },
  });

  const items = await Array.fromAsync(device.watch({ avatarID: 'a' }));

  expect(items).toStrictEqual([ctx.idle, { kind: 'changed' }]);
});

test.each([
  ['a worker port', openChannelLink],
  ['lines of text', openLineLink],
])(
  'it answers no-answer to an open call, and ends the watch, when the device dies behind %s',
  async (_name, openLink) => {
    const ctx = setupTest(openLink);
    const started = Promise.withResolvers<void>();

    const device = ctx.connect({
      watch: async function* watch() {
        yield ctx.idle;

        await new Promise(() => {});
      },
      sendAll: () => {
        started.resolve();

        return new Promise(() => {});
      },
    });

    const items = device.watch({ avatarID: 'a' });

    await items.next();

    const open = device.sendAll();

    await started.promise;

    const waiting = items.next();

    ctx.opened[0]?.killDevice();

    const answer = await open;
    const last = await waiting;
    const later = await device.listAvatars();

    expect({ answer, isDone: last.done, later }).toStrictEqual({
      answer: { kind: 'no-answer' },
      isDone: true,
      later: { kind: 'no-answer' },
    });
  },
);

test.each([
  ['a worker port', openChannelLink],
  ['lines of text', openLineLink],
])(
  'it closes the page and its watch when the page dies in front of %s',
  async (_name, openLink) => {
    const ctx = setupTest(openLink);
    const signals: Array<AbortSignal | undefined> = [];

    const device = ctx.connect({
      watch: async function* watch(_input, signal) {
        signals.push(signal);
        yield ctx.idle;

        await new Promise(() => {});
      },
    });

    await device.watch({ avatarID: 'a' }).next();

    ctx.opened[0]?.killPage();

    await ctx.closed;

    await waitFor(() => {
      expect(signals.map((signal) => signal?.aborted)).toStrictEqual([true]);
    });
  },
);

test('it reaches the next device by itself, and sends no old call to it', async () => {
  const ctx = setupTest(openLineLink);
  const taps: Array<number> = [];

  const device = ctx.connect({
    watch: async function* watch() {
      yield await Promise.resolve(ctx.idle);
    },
    sendAll: () => {
      const number = ctx.opened.length;

      taps.push(number);

      return number === 1 ? new Promise(() => {}) : Promise.resolve({ kind: 'sent' });
    },
  });

  const lost = device.sendAll();

  await waitFor(() => {
    expect(taps).toStrictEqual([1]);
  });

  ctx.opened[0]?.killDevice();

  const first = await lost;

  // a watch waits for the next device, so a page has nothing to time
  const items = await Array.fromAsync(device.watch({ avatarID: 'a' }));
  const second = await device.sendAll();

  expect({ first, items, second, taps }).toStrictEqual({
    first: { kind: 'no-answer' },
    items: [ctx.idle],
    second: { kind: 'sent' },
    taps: [1, 2],
  });
});

test('it drops what a slow page has not read yet when the device dies', async () => {
  const ctx = setupTest(openLineLink);
  const sent = Promise.withResolvers<void>();

  const device = ctx.connect({
    watch: async function* watch() {
      yield ctx.idle;
      yield { kind: 'changed' };
      sent.resolve();

      await new Promise(() => {});
    },
  });

  const items = device.watch({ avatarID: 'a' });

  const first = await items.next();

  await sent.promise;

  ctx.opened[0]?.killDevice();

  const second = await items.next();

  expect([first, second]).toStrictEqual([
    { done: false, value: ctx.idle },
    { done: true, value: undefined },
  ]);
});

test('it throws for a call that the device refuses to read', async () => {
  const ctx = setupTest(openLineLink);
  const device = ctx.connect({});

  await expect(device.readAvatar({ avatarID: '' })).rejects.toMatchObject({ code: 'BAD_REQUEST' });
});
