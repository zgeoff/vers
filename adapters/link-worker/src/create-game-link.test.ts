import { expect, onTestFinished, test } from 'bun:test';
import { createGameCalls } from './create-game-calls';
import { createGameLink } from './create-game-link';
import { createPageClient } from './create-page-client';
import { openGamePeer } from './open-game-peer';
import { readPortAccount } from './read-port-account';
import { buildMockGameCalls } from './test-utils/build-mock-game-calls';
import { refuseCall } from './test-utils/refuse-call';
import { sendPortMessage } from './test-utils/send-port-message';
import type { MockCall } from './test-utils/types';
import type { GamePeer } from './types';

interface NewAvatar {
  readonly name: string;
}

interface TestCalls {
  readonly listAvatars: (player: object) => Promise<ReadonlyArray<string>>;
  readonly createAvatar: (player: object, input: NewAvatar) => Promise<unknown>;
  readonly deliver: (player: object, input: object) => Promise<unknown>;
}

interface TestSaveCalls {
  readonly loadSave: (player: null, sent: string) => Promise<unknown>;
}

interface TestGame {
  readonly openLedger: (feature: string) => {
    readonly submit: (batch: object) => Promise<unknown>;
    readonly readItems: (ids: ReadonlyArray<string>) => Promise<unknown>;
  };
  readonly openAvatarLedger: (avatarID: string) => {
    readonly readAccount: () => Promise<unknown>;
  };
  readonly readAccountID: (avatarID: string) => Promise<unknown>;
  readonly readAvatarID: (name: string) => Promise<unknown>;
  readonly readItemContent: () => Promise<unknown>;
}

function setupTest() {
  const page = new MessageChannel();
  const features = new MessageChannel();

  onTestFinished(() => {
    for (const port of [page.port1, page.port2, features.port1]) {
      port.close();
    }
  });

  const link = createGameLink({
    pagePort: page.port2,
    accountID: 'saved-account',
    release: 'build-1',
    playerCalls: {
      listAvatars: 'nothing',
      createAvatar: 'input',
      deliver: 'input',
      takeDevice: 'input',
      prepareGear: 'input',
      returnGear: 'input',
    },
    saveCalls: {
      loadSave: (sent) => Promise.resolve({ loaded: sent }),
    },
  });

  page.port1.postMessage({ kind: 'features-port' }, [features.port2]);

  return {
    link,
    pagePort: page.port1,
    featuresPort: features.port1,
    createGame: (peer: GamePeer) =>
      createGameCalls<TestGame>(peer, {
        openLedger: true,
        openAvatarLedger: true,
        readAccountID: true,
        readAvatarID: true,
        readItemContent: true,
      }),
    saves: createPageClient<TestSaveCalls>(page.port1, { loadSave: true }),
    client: createPageClient<TestCalls>(page.port1, {
      listAvatars: true,
      createAvatar: true,
      deliver: true,
    }),
  };
}

test('it makes each page call as the saved account', async () => {
  const ctx = setupTest();
  const seen: Array<unknown> = [];

  const calls = buildMockGameCalls({
    createAvatar: (...args) => {
      seen.push(args);

      return Promise.resolve({ made: 'avatar-1' });
    },
  });

  await ctx.link.open(calls);

  const answer = await ctx.client.createAvatar({ name: 'Heron' });

  expect({ answer, seen }).toStrictEqual({
    answer: { kind: 'answered', value: { made: 'avatar-1' } },
    seen: [[{ accountID: 'saved-account', sessionID: null }, { name: 'Heron' }]],
  });
});

test('it answers a call about the save itself with what was sent alone', async () => {
  const ctx = setupTest();

  await ctx.link.open(buildMockGameCalls({}));

  const answer = await ctx.saves.loadSave('a file');

  expect(answer).toStrictEqual({ kind: 'answered', value: { loaded: 'a file' } });
});

test.each([
  ['createSignInNumber', [41], []],
  ['takeDevice', [{ deviceID: 'device-1' }, 41], [{ deviceID: 'device-1' }]],
  ['prepareGear', [{ itemID: 'sword' }, 41], [{ itemID: 'sword' }]],
  ['returnGear', [{ itemID: 'sword' }, 41], [{ itemID: 'sword' }]],
])('it drops the sign-in number that a page adds to %s', async (name, sent, passed) => {
  const ctx = setupTest();
  const seen: Array<unknown> = [];

  const record: MockCall = (_player, ...args) => {
    seen.push(...args);

    return Promise.resolve('done');
  };

  await ctx.link.open(buildMockGameCalls({ [name]: record }));

  await sendPortMessage(ctx.pagePort, { kind: 'call', id: 7, name, args: sent });

  expect(seen).toStrictEqual(passed);
});

test.each([
  ['UNAUTHORIZED', 'session-expired'],
  ['NOT_FOUND', 'not-found'],
  ['disk full', 'no-answer'],
])('it answers a page call that fails with %s as %s', async (message, kind) => {
  const ctx = setupTest();

  await ctx.link.open(buildMockGameCalls({ deliver: () => Promise.reject(new Error(message)) }));

  const answer: unknown = await ctx.client.deliver({});

  expect(answer).toStrictEqual({ kind });
});

test('it answers a call that throws before it returns a promise', async () => {
  const ctx = setupTest();

  const calls = buildMockGameCalls({
    deliver: () => {
      throw new Error('NOT_FOUND');
    },
  });

  await ctx.link.open(calls);

  const answer = await ctx.client.deliver({});

  expect(answer).toStrictEqual({ kind: 'not-found' });
});

test.each(['openSessionCheck', 'openLedger', 'readReports', 'constructor'])(
  'it refuses %s from the page',
  async (name) => {
    const ctx = setupTest();

    await ctx.link.open(buildMockGameCalls({ [name]: () => Promise.resolve('reached') }));

    await readPortAccount(ctx.pagePort);

    const reply = await sendPortMessage(ctx.pagePort, { kind: 'call', id: 7, name, args: [] });

    expect(reply).toStrictEqual({ kind: 'failed', id: 7, why: 'not-found' });
  },
);

test('it gives each caller its own answer when a later call finishes first', async () => {
  const ctx = setupTest();
  const slow = Promise.withResolvers<unknown>();

  const calls = buildMockGameCalls({
    createAvatar: () => slow.promise,
    listAvatars: () => Promise.resolve(['avatar-1']),
  });

  await ctx.link.open(calls);

  const first = ctx.client.createAvatar({ name: 'Heron' });

  const second = await ctx.client.listAvatars();

  slow.resolve({ made: 'avatar-2' });

  const last = await first;

  expect({ second, last }).toStrictEqual({
    second: { kind: 'answered', value: ['avatar-1'] },
    last: { kind: 'answered', value: { made: 'avatar-2' } },
  });
});

test('it gives the features side the saved account when the link opens', async () => {
  const ctx = setupTest();
  const opening = openGamePeer(ctx.featuresPort);

  await ctx.link.open(buildMockGameCalls());

  const peer = await opening;

  expect(peer.accountID).toBe('saved-account');
});

test('it serves a second features port with the same account', async () => {
  const ctx = setupTest();

  const next = new MessageChannel();

  onTestFinished(() => {
    next.port1.close();
    next.port2.close();
  });

  await ctx.link.open(
    buildMockGameCalls({}, { readAccountID: (avatarID) => Promise.resolve({ avatarID }) }),
  );

  await openGamePeer(ctx.featuresPort);

  ctx.pagePort.postMessage({ kind: 'features-port' }, [next.port2]);

  const peer = await openGamePeer(next.port1);
  const owner = await ctx.createGame(peer).readAccountID('avatar-1');

  expect({ accountID: peer.accountID, owner }).toStrictEqual({
    accountID: 'saved-account',
    owner: { avatarID: 'avatar-1' },
  });
});

test('it finds an avatar by its name for the features side', async () => {
  const ctx = setupTest();

  await ctx.link.open(
    buildMockGameCalls({}, { readAvatarID: (name) => Promise.resolve({ named: name }) }),
  );

  const peer = await openGamePeer(ctx.featuresPort);
  const found = await ctx.createGame(peer).readAvatarID('Karnak');

  expect(found).toStrictEqual({ named: 'Karnak' });
});

test('it gives the features side the live recipes', async () => {
  const ctx = setupTest();

  await ctx.link.open(
    buildMockGameCalls({}, { readItemContent: () => Promise.resolve({ crafts: ['sharpen'] }) }),
  );

  const peer = await openGamePeer(ctx.featuresPort);
  const content = await ctx.createGame(peer).readItemContent();

  expect(content).toStrictEqual({ crafts: ['sharpen'] });
});

test('it closes the port of a features worker once another takes its place', async () => {
  const ctx = setupTest();

  const next = new MessageChannel();

  const closed = Promise.withResolvers<string>();

  onTestFinished(() => {
    next.port1.close();
  });

  ctx.featuresPort.addEventListener('close', () => {
    closed.resolve('closed');
  });

  await ctx.link.open(buildMockGameCalls());

  await openGamePeer(ctx.featuresPort);

  ctx.pagePort.postMessage({ kind: 'features-port' }, [next.port2]);

  const peer = await openGamePeer(next.port1);
  const outcome = await closed.promise;

  expect([outcome, peer.accountID]).toStrictEqual(['closed', 'saved-account']);
});

test('it carries ledger calls for the feature and avatar that opened them', async () => {
  const ctx = setupTest();

  const calls = buildMockGameCalls(
    {},
    {
      openLedger: (feature) => ({
        submit: (batch: unknown) => Promise.resolve({ kind: 'done', feature, batch }),
        readHold: refuseCall,
        listHolds: refuseCall,
        readItems: (ids: unknown) => Promise.resolve([feature, ids]),
      }),
      openAvatarLedger: (avatarID) => ({
        readAccount: () => Promise.resolve({ owner: avatarID }),
        listGear: refuseCall,
      }),
    },
  );

  await ctx.link.open(calls);

  const peer = await openGamePeer(ctx.featuresPort);

  const game = ctx.createGame(peer);

  const sale = await game.openLedger('shop').submit({ key: 'sale-1' });
  const items = await game.openLedger('quest').readItems(['item-1']);
  const account = await game.openAvatarLedger('avatar-1').readAccount();

  expect({ sale, items, account }).toStrictEqual({
    sale: { kind: 'done', feature: 'shop', batch: { key: 'sale-1' } },
    items: ['quest', ['item-1']],
    account: { owner: 'avatar-1' },
  });
});

test('it reports a failed write as unknown and a failed read as no reply', async () => {
  const ctx = setupTest();

  await ctx.link.open(buildMockGameCalls());

  const peer = await openGamePeer(ctx.featuresPort);

  const game = ctx.createGame(peer);

  const sale = await game.openLedger('shop').submit({});
  const owner = await game.readAccountID('avatar-1');
  const [items] = await Promise.allSettled([game.openLedger('shop').readItems([])]);

  expect({ sale, owner, items }).toMatchObject({
    sale: { kind: 'unknown' },
    owner: { kind: 'unknown' },
    items: { status: 'rejected', reason: { name: 'NoReplyError' } },
  });
});

test('it throws when the game knows no such feature', async () => {
  const ctx = setupTest();

  const calls = buildMockGameCalls(
    {},
    {
      openLedger: () => {
        throw new RangeError('Unknown feature');
      },
    },
  );

  await ctx.link.open(calls);

  const peer = await openGamePeer(ctx.featuresPort);

  const game = ctx.createGame(peer);

  const [sale] = await Promise.allSettled([game.openLedger('nobody').submit({})]);

  expect(sale).toMatchObject({
    status: 'rejected',
    reason: { message: 'game refused openLedger' },
  });
});

test.each([
  ['openLedger', ['shop', 'readPurse', 'x']],
  ['openLedger', ['shop', 'constructor', 'x']],
  ['openAvatarLedger', ['avatar-1', 'submit']],
  ['readAccountID', [{}]],
  ['listAvatars', []],
  ['addVersion', [{}]],
])('it refuses %s with %j from the features side', async (name, args) => {
  const ctx = setupTest();

  await ctx.link.open(buildMockGameCalls());

  await openGamePeer(ctx.featuresPort);

  const reply = await sendPortMessage(ctx.featuresPort, { kind: 'call', id: 900, name, args });

  expect(reply).toStrictEqual({ kind: 'failed', id: 900, why: 'refused' });
});

test('it finishes a call in flight before it stops', async () => {
  const ctx = setupTest();
  const slow = Promise.withResolvers<unknown>();
  const started = Promise.withResolvers<undefined>();

  const calls = buildMockGameCalls({
    createAvatar: () => {
      started.resolve(undefined);

      return slow.promise;
    },
  });

  const listener = await ctx.link.open(calls);

  const calling = ctx.client.createAvatar({ name: 'Heron' });

  await started.promise;

  const stopping = listener.stop();

  slow.resolve({ made: 'avatar-1' });

  await stopping;

  const answer = await calling;

  expect(answer).toStrictEqual({ kind: 'answered', value: { made: 'avatar-1' } });
});

test('it closes a features port that arrives while it stops', async () => {
  const ctx = setupTest();
  const slow = Promise.withResolvers<unknown>();

  const late = new MessageChannel();

  const outcome = Promise.withResolvers<string>();

  onTestFinished(() => {
    late.port1.close();
  });

  for (const type of ['message', 'close']) {
    late.port1.addEventListener(type, () => {
      outcome.resolve(type);
    });
  }

  late.port1.start();

  const listener = await ctx.link.open(buildMockGameCalls({ createAvatar: () => slow.promise }));

  const calling = ctx.client.createAvatar({ name: 'Heron' });

  await sendPortMessage(ctx.pagePort, { kind: 'health' });

  const stopping = listener.stop();

  ctx.pagePort.postMessage({ kind: 'features-port' }, [late.port2]);

  const first = await outcome.promise;

  slow.resolve('done');

  await Promise.all([stopping, calling]);

  expect(first).toBe('close');
});

test('it tells the page the account of the save as it opens', async () => {
  const ctx = setupTest();
  const account = readPortAccount(ctx.pagePort);

  await ctx.link.open(buildMockGameCalls());

  await expect(account).resolves.toBe('saved-account');
});

test('it answers a health message with the game service and its release', async () => {
  const ctx = setupTest();

  await ctx.link.open(buildMockGameCalls());

  await readPortAccount(ctx.pagePort);

  const health = await sendPortMessage(ctx.pagePort, { kind: 'health' });

  expect(health).toStrictEqual({
    service: 'game',
    release: 'build-1',
    startedAtMs: expect.any(Number),
  });
});
