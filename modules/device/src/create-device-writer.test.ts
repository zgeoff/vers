import { expect, test } from 'bun:test';
import { createDeviceWriter } from './create-device-writer';
import { createMemoryPlayStore } from './create-memory-play-store';
import { buildDelivery } from './delivery/build-delivery';
import { readPayments } from './delivery/read-payments';
import { sendAll } from './delivery/send-all';
import { buildPlay, hasMatchingSteps } from './play/build-play';
import { buildOfflineGame } from './test-utils/build-offline-game';
import type { Run } from './types';

interface Numbered {
  readonly signInNumber: number;
}

function setupTest() {
  const store = createMemoryPlayStore();
  const session = { accountID: 'owner', deviceID: 'local', isCurrent: () => true };
  const writer = createDeviceWriter(store, session, () => 5);

  const news = {
    settledID: null,
    isHeld: false,
    marks: [],
    versions: [],
    timeLeftMs: null,
    askAgainMs: null,
  };

  const reply = { news, planNumber: 0, lastStoredID: null, outcome: { kind: 'landed' } } as const;

  const readSaved = async () => {
    const avatar = await store.readAvatar('a');

    if (!avatar) {
      throw new Error('missing avatar');
    }

    return avatar;
  };

  const writePlay = async () => {
    const identity = {
      accountID: 'owner',
      avatarID: 'a',
      historyID: 'h',
      name: 'one',
      way: 'trade',
      mapSeed: 1,
      historyAfterID: null,
    } as const;

    const play = {
      lastLinkID: null,
      tipEntryID: null,
      openStage: null,
      core: null,
      plan: null,
      playedUntilMs: 2,
    };

    const sent = { lastStoredID: null, news, newsAtMs: 2, endedBy: null, planNumber: 0 };
    const base = { identity, play, sent, records: [], steps: [], notices: [] };

    await writer.store.writeSignIn({
      accountID: 'owner',
      nowMs: 2,
      signInNumber: 1,
      bases: [base],
      kept: [],
      timeLeftMs: null,
      notices: [],
    });

    const point = { avatarID: 'a', historyID: 'h', lastLinkID: null };

    await writer.store.writeAbsence(point, 2);

    const avatar = await readSaved();

    const write = buildPlay(
      avatar,
      {
        kind: 'close-stage',
        role: 'closes',
        body: null,
        facts: [],
        playedMs: 3,
        stated: { core: { xp: 4 }, puts: [], pay: null },
      },
      { number: 1, fileHash: 'test', contentVersion: 'one', lowestAppNumber: 1, goodForMs: 1000 },
      5,
    );

    await writer.store.writeLinks(point, write);

    const id = write.play.lastLinkID;

    if (id === null) {
      throw new Error('missing close');
    }

    return id;
  };

  const saves = {
    readServerAvatar: () => Promise.resolve({ kind: 'no-answer' } as const),
    holdPlay: <T>(task: () => Promise<T>) => task(),
  };

  return { store, writer, session, writePlay, readSaved, reply, saves };
}

test('it retries a lost attachment with the original number and keeps the store on reopen', async () => {
  const ctx = setupTest();
  const numbers: Array<number> = [];
  let issued = 0;

  const calls = {
    ...ctx.saves,
    createSignInNumber: () => Promise.resolve({ signInNumber: ++issued }),
    takeDevice: (request: Numbered) => {
      numbers.push(request.signInNumber);

      if (numbers.length === 1) {
        return Promise.resolve(null);
      }

      return Promise.resolve({ kind: 'taken', timeLeftMs: null, restoredToMs: null } as const);
    },
  };

  const first = await ctx.writer.attach(calls);

  expect(first).toBe('no-answer');

  const retry = await ctx.writer.attach(calls);

  expect(retry).toBe('signed-in');

  const reopened = createDeviceWriter(ctx.store, ctx.session, () => 8);

  const answer = await reopened.attach(calls);

  expect(answer).toBe('signed-in');
  expect(numbers).toStrictEqual([1, 1]);
  expect(issued).toBe(1);
});

test('it rejects an attachment completed by a previous writer', async () => {
  const ctx = setupTest();
  const pending = Promise.withResolvers<{ kind: 'taken'; timeLeftMs: null; restoredToMs: null }>();
  const started = Promise.withResolvers<void>();

  const result = ctx.writer.attach({
    ...ctx.saves,
    createSignInNumber: () => Promise.resolve({ signInNumber: 1 }),
    takeDevice: () => {
      started.resolve();

      return pending.promise;
    },
  });

  await started.promise;

  createDeviceWriter(ctx.store, ctx.session, () => 9);

  pending.resolve({ kind: 'taken', timeLeftMs: null, restoredToMs: null });

  const answer = await result;

  expect(answer).toBe('moved');

  const account = await ctx.store.readAccount('owner');

  expect(account).toBeUndefined();
});

test('it names every saved history in a new sign-in, and keeps the account when an avatar gets no answer', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const before = await ctx.store.readAccount('owner');

  const taken: Array<unknown> = [];

  const answer = await ctx.writer.attach(
    {
      ...ctx.saves,
      createSignInNumber: () => Promise.resolve({ signInNumber: 2 }),
      takeDevice: (request) => {
        taken.push(request);

        return Promise.resolve({ kind: 'taken', timeLeftMs: null, restoredToMs: null });
      },
    },
    true,
  );

  const after = await ctx.store.readAccount('owner');

  expect(answer).toBe('no-answer');

  expect(taken).toStrictEqual([
    {
      deviceID: 'local',
      signInNumber: 2,
      histories: [{ avatarID: 'a', historyID: 'h', afterID: null }],
    },
  ]);

  expect(after).toStrictEqual(before);
});

test('it takes the state of the game in one sign-in when it no longer has the links to send again', async () => {
  const ctx = setupTest();

  const id = await ctx.writePlay();

  await ctx.writer.send('a', () => Promise.resolve({ ...ctx.reply, lastStoredID: id }));
  await ctx.writer.store.removeSent(6);

  const saved = await ctx.readSaved();

  const answer = await ctx.writer.attach(
    {
      ...ctx.saves,
      createSignInNumber: () => Promise.resolve({ signInNumber: 2 }),
      takeDevice: () => Promise.resolve({ kind: 'taken', timeLeftMs: null, restoredToMs: 1 }),
      readServerAvatar: () =>
        Promise.resolve({
          kind: 'opened',
          clears: [],
          base: {
            identity: saved.identity,
            play: { ...saved.play, lastLinkID: null, tipEntryID: null, core: null },
            sent: { ...saved.sent, lastStoredID: null },
            storedIDs: [],
            records: [],
            steps: [],
            nowMs: 5,
            timeLeftMs: null,
          },
        }),
    },
    true,
  );

  const after = await ctx.store.readAvatar('a');
  const notices = await ctx.store.readNotices('owner');

  expect(answer).toBe('signed-in');
  expect(after?.sent.endedBy).toBeNull();
  expect(after?.play.lastLinkID).toBeNull();

  expect(notices.map((notice) => notice.reason).toSorted()).toStrictEqual([
    'missing-link',
    'restored',
  ]);
});

test('it keeps the reason that the game gives for an end, though it no longer has the last link', async () => {
  const ctx = setupTest();

  const id = await ctx.writePlay();

  await ctx.writer.send('a', () => Promise.resolve({ ...ctx.reply, lastStoredID: id }));
  await ctx.writer.store.removeSent(6);

  const outcome = { kind: 'history-ended', historyID: 'h', reason: 'avatar-deleted' } as const;

  await ctx.writer.send('a', () => Promise.resolve({ ...ctx.reply, outcome }));

  const saved = await ctx.readSaved();

  expect(saved.sent.endedBy).toBe('avatar-deleted');
});

test.each(['restart', 'interrupted'])('it discards every partial reward on $0', async (mode) => {
  const rewards = [{ entryID: 'first', items: [], counts: [], xp: 5 }];

  const result = await readPayments(
    (cursor) => {
      if (cursor === null) {
        return Promise.resolve({ kind: 'page', rewards, nextCursor: 'continue' });
      }

      if (mode === 'restart') {
        return Promise.resolve({ kind: 'restart' });
      }

      return Promise.resolve(null);
    },
    ['first'],
  );

  expect(result).toBeNull();
});

test('it counts each matched payment once across the complete scan', async () => {
  const first = { entryID: 'first', items: [], counts: [], xp: -5 };
  const last = { ...first, entryID: 'last', xp: 7 };

  const result = await readPayments(
    (cursor) =>
      Promise.resolve({
        kind: 'page',
        rewards: cursor === null ? [first] : [first, last, { ...last, entryID: 'later' }],
        nextCursor: cursor === null ? 'continue' : null,
      }),
    ['first', 'last'],
  );

  expect(result).toStrictEqual([first, last]);
});

test('it stops on a changed middle step even with an identical endpoint', () => {
  const steps = [1, 2, 3].map((atMs) => ({ atMs, result: String(atMs) }));
  const changed = [...steps];

  changed[1] = { atMs: 2, result: 'changed' };

  expect(hasMatchingSteps(steps, changed)).toBe(false);
  expect(hasMatchingSteps(steps, steps.slice(1))).toBe(false);
  expect(hasMatchingSteps(steps, steps)).toBe(true);
});

test('it includes the delivery envelope in the byte limit and keeps the ordered prefix', () => {
  const links = Array.from({ length: 500 }, (_, atMs) => ({
    kind: 'step' as const,
    step: {
      atMs,
      id: String(atMs),
      previousID: String(atMs - 1),
      openEntryID: 'open',
      result: 'é'.repeat(256),
    },
  }));

  const input = {
    links,
    avatarID: 'a',
    deviceID: 'd',
    historyID: 'h',
    afterID: null,
    plan: null,
    rights: [],
  };

  const request = buildDelivery(input);

  const bytes = new TextEncoder().encode(JSON.stringify(request)).length;

  expect(bytes).toBeLessThanOrEqual(256 * 1024);
  expect(request.links).toStrictEqual(links.slice(0, request.links.length));

  const larger = { ...request, links: links.slice(0, request.links.length + 1) };

  expect(new TextEncoder().encode(JSON.stringify(larger)).length).toBeGreaterThan(256 * 1024);
});

test.each(['wait', 'history-unknown', 'no-answer'])(
  'it retries the same close after %s without confirming a later plan',
  async (mode) => {
    const ctx = setupTest();

    const id = await ctx.writePlay();

    const requests: Array<unknown> = [];

    const result = await ctx.writer.send('a', async (input) => {
      requests.push(input.links);

      await ctx.writer.store.writePlan('a', 'h', {
        number: 2,
        afterDefeat: 'retry',
        atBreak: 'go-on',
        repeats: null,
      });

      if (mode === 'wait') {
        return {
          ...ctx.reply,
          outcome: { kind: 'wait', reason: 'server-catching-up', retryAfterMs: 900 },
        };
      }

      if (mode === 'history-unknown') {
        return { ...ctx.reply, outcome: { kind: 'history-unknown' } };
      }

      return null;
    });

    const pending = await ctx.store.readAvatar('a');

    const retry = await ctx.writer.send('a', (input) => {
      requests.push(input.links);

      return Promise.resolve({
        ...ctx.reply,
        lastStoredID: id,
        planNumber: input.plan?.number ?? 0,
      });
    });

    const saved = await ctx.store.readAvatar('a');

    const outcome = typeof result === 'string' ? result : result.kind;

    expect(outcome).toBe(mode);
    expect(pending?.sent.planNumber).toBe(0);
    expect(pending?.summary.closes[0]?.state).toBe('unsent');
    expect(requests[1]).toStrictEqual(requests[0]);
    expect(retry).toMatchObject({ kind: 'landed', confirmed: [id] });
    expect(saved?.sent.planNumber).toBe(2);
    expect(saved?.summary.closes[0]?.state).toBe('stored');
  },
);

test('it discards a completed scan after resend and rereads from the beginning after redelivery', async () => {
  const ctx = setupTest();

  const entryID = await ctx.writePlay();

  const landed = () => Promise.resolve({ ...ctx.reply, lastStoredID: entryID });

  await ctx.writer.send('a', landed);

  const reward = { entryID, xp: 4, items: [], counts: [] };
  const cursors: Array<string | null> = [];

  const result = await ctx.writer.scan('a', async (cursor) => {
    cursors.push(cursor);

    if (cursor === null) {
      return { kind: 'page', rewards: [reward], nextCursor: 'last' };
    }

    await ctx.writer.send('a', () =>
      Promise.resolve({ ...ctx.reply, outcome: { kind: 'resend' } }),
    );

    await ctx.writer.send('a', landed);

    return { kind: 'page', rewards: [], nextCursor: null };
  });

  const before = await ctx.store.readAvatar('a');

  const paid = await ctx.writer.scan('a', (cursor) => {
    cursors.push(cursor);

    return Promise.resolve({ kind: 'page', rewards: [reward], nextCursor: null });
  });

  const after = await ctx.store.readAvatar('a');

  expect(result).toBeNull();
  expect(before?.summary.closes[0]?.state).toBe('stored');
  expect(cursors).toStrictEqual([null, 'last', null]);
  expect(paid).toStrictEqual([reward]);
  expect(after?.summary.closes[0]?.state).toBe('paid');
});

test('it rejects delivery and reward replies completed after writer replacement', async () => {
  const ctx = setupTest();

  const entryID = await ctx.writePlay();

  await ctx.writer.send('a', () => Promise.resolve({ ...ctx.reply, lastStoredID: entryID }));

  const waiting = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();

  const delivery = ctx.writer.send('a', async () => {
    waiting.resolve();

    await release.promise;

    return { ...ctx.reply, outcome: { kind: 'resend' } };
  });

  await waiting.promise;

  const scan = await ctx.writer.scan('a', () => {
    ctx.writer.stop();

    createDeviceWriter(ctx.store, ctx.session, () => 6);

    release.resolve();

    return Promise.resolve({
      kind: 'page',
      rewards: [{ entryID, items: [], counts: [], xp: 4 }],
      nextCursor: null,
    });
  });

  const result = await delivery;
  const saved = await ctx.store.readAvatar('a');

  expect(result).toBe('moved');
  expect(scan).toBeNull();
  expect(saved?.summary.closes[0]?.state).toBe('stored');
});

test('it times out after fifteen seconds including the queued save without sending after expiry', async () => {
  const ctx = setupTest();

  await ctx.writePlay();

  const deadline = Promise.withResolvers<() => void>();
  const resume = Promise.withResolvers<void>();

  const run: Run = {
    ...ctx.session,
    game: buildOfflineGame(),
    writer: ctx.writer,
    signal: new AbortController().signal,
    network: Promise.resolve(),
    gearNetwork: Promise.resolve(),
    catchUpFrom: null,
    reached: null,
    frames: { publish: () => {} },
    stopped: Promise.withResolvers<void>().promise,
    isSignInDue: false,
    isSessionOver: false,
    askToSignIn: () => {},
    askToUpdate: () => {},
    setOffline: () => {},
    playsUntilMs: null,
    stop: () => {},
    wake: () => {},
    notify: () => {},
  };

  const delays: Array<number> = [];
  let requests = 0;

  const pending = sendAll(
    run,
    {
      now: () => 5,
      sleep: () => Promise.resolve(),
      schedule: (fire, delayMs) => {
        delays.push(delayMs);
        deadline.resolve(fire);

        return () => {};
      },
    },
    async () => {
      await resume.promise;

      return { kind: 'idle' };
    },
    () => {
      requests++;

      return Promise.resolve('no-answer' as const);
    },
  );

  const expire = await deadline.promise;

  expire();

  const result = await pending;

  resume.resolve();

  const links = await ctx.store.readUnsent('a');

  expect(delays).toStrictEqual([15_000]);
  expect(result.kind).toBe('no-answer');
  expect(links).toHaveLength(1);
  expect(requests).toBe(0);
});

test('it rechecks a prefix confirmed by background delivery during a flush', async () => {
  const ctx = setupTest();

  const id = await ctx.writePlay();

  const run: Run = {
    ...ctx.session,
    game: buildOfflineGame(),
    writer: ctx.writer,
    signal: new AbortController().signal,
    network: Promise.resolve(),
    gearNetwork: Promise.resolve(),
    catchUpFrom: null,
    reached: null,
    frames: { publish: () => {} },
    stopped: Promise.withResolvers<void>().promise,
    isSignInDue: false,
    isSessionOver: false,
    askToSignIn: () => {},
    askToUpdate: () => {},
    setOffline: () => {},
    playsUntilMs: null,
    stop: () => {},
    wake: () => {},
    notify: () => {},
  };

  const result = await sendAll(
    run,
    { now: () => 5, sleep: () => Promise.resolve(), schedule: () => () => {} },
    () => Promise.resolve({ kind: 'idle' }),
    async () => {
      await ctx.writer.send('a', (input) =>
        Promise.resolve({ ...ctx.reply, lastStoredID: id, planNumber: input.plan?.number ?? 0 }),
      );

      return { kind: 'landed', confirmed: [], askAgainMs: null };
    },
  );

  expect(result.kind).toBe('sent');
});
