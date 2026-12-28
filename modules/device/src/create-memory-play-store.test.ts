import { expect, test } from 'bun:test';
import { buildContent } from '@vers/rules/fixtures';
import { createMemoryPlayStore, createWriter } from './create-memory-play-store';
import { createObservedPlayStore } from './examples/create-observed-play-store';
import type { PlayStore, SavedAvatar, SignInWrite } from './types';

function setupTest(store: PlayStore = createMemoryPlayStore()) {
  const signIn: SignInWrite = {
    accountID: 'owner',
    signInNumber: 1,
    timeLeftMs: null,
    nowMs: 10,
    notices: [],
    kept: [],
    bases: ['a', 'b'].map((avatarID) => ({
      identity: {
        accountID: 'owner',
        avatarID,
        historyID: avatarID,
        name: avatarID,
        way: 'trade',
        mapSeed: 1,
        historyAfterID: null,
      },
      play: {
        lastLinkID: null,
        tipEntryID: null,
        openStage: null,
        core: null,
        plan: null,
        playedUntilMs: 10,
      },
      sent: { lastStoredID: null, planNumber: 0, news: null, newsAtMs: 10, endedBy: null },
      records: [],
      steps: [],
      notices: [],
    })),
  };

  const read = async (avatarID = 'a'): Promise<SavedAvatar> => {
    const avatar = await store.readAvatar(avatarID);

    if (!avatar) {
      throw new Error('missing avatar');
    }

    return avatar;
  };

  const point = (avatar: SavedAvatar) => ({
    ...avatar.identity,
    accountID: signIn.accountID,
    lastLinkID: avatar.play.lastLinkID,
  });

  const close = (avatar: SavedAvatar, id: string, nowMs: number) => {
    const core = { xp: nowMs };

    return store.writeLinks(point(avatar), {
      nowMs,
      puts: [],
      play: {
        ...avatar.play,
        core,
        lastLinkID: id,
        tipEntryID: id,
        playedUntilMs: avatar.play.playedUntilMs + 3,
      },
      links: [
        {
          kind: 'entry',
          entry: {
            id,
            avatarID: avatar.identity.avatarID,
            historyID: avatar.identity.historyID,
            previousID: avatar.play.lastLinkID ?? '',
            version: 1,
            kind: 'close-stage',
            role: 'closes',
            body: null,
            facts: [],
            playedMs: 3,
            result: 'ok',
            deviceAtMs: nowMs,
            stated: {
              core,
              puts: [],
              pay: { figures: [{ name: 'fight/kills', subject: 'enemy', amount: 2 }] },
            },
          },
        },
      ],
    });
  };

  const reply = (lastStoredID: string | null, nowMs: number, resend = false) =>
    store.writeReply({
      avatarID: 'a',
      historyID: 'a',
      nowMs,
      reply: {
        lastStoredID,
        planNumber: 0,
        news: {
          settledID: null,
          marks: [],
          isHeld: false,
          versions: [],
          timeLeftMs: null,
          askAgainMs: null,
        },
        outcome: { kind: resend ? 'resend' : 'landed' },
      },
    });

  const scan = async () => {
    const avatar = await read();

    return {
      accountID: 'owner',
      avatarID: 'a',
      historyID: 'a',
      generation: avatar.summary.generation,
      paidEntryIDs: ['z'],
    };
  };

  return { store, signIn, read, point, close, reply, scan };
}

test('it reports only committed links and isolates a failing observer', async () => {
  const observed: Array<string> = [];

  const ctx = setupTest(
    createObservedPlayStore((from, write) => {
      observed.push(from.avatarID);
      Object.assign(write.play, { lastLinkID: 'changed' });
      Object.assign(from, { avatarID: 'changed' });
      throw new Error('observer failed');
    }),
  );

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();
  const result = await ctx.close(before, 'z', 13);

  expect(result).toStrictEqual({ kind: 'saved' });

  const after = await ctx.read();

  expect(after.play.lastLinkID).toBe('z');

  const stale = await ctx.close(before, 'next', 14);

  expect(stale).toStrictEqual({ kind: 'moved' });

  const aborted = await ctx.store.writeLinks(ctx.point(after), {
    nowMs: 15,
    play: after.play,
    puts: [],
    get links(): never {
      throw new Error('interrupted');
    },
  });

  expect(aborted).toStrictEqual({ kind: 'cannot-save' });
  expect(observed).toStrictEqual(['a']);
});

test('it rejects a close prepared before the clock moved back and accepts the recalculated close', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.store.writeClock('owner', 5);

  const stale = await ctx.close(before, 'old', 13);

  expect(stale.kind).toBe('moved');

  const shifted = await ctx.read();

  expect(shifted.play.playedUntilMs).toBe(5);

  const retry = await ctx.close(shifted, 'new', 8);

  expect(retry.kind).toBe('saved');

  const saved = await ctx.read();

  expect(saved.play.playedUntilMs).toBe(8);
});

test('it preserves a later plan and the other avatar’s unsent time through a rebase', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const plan = { number: 2, repeats: null, afterDefeat: 'retry' } as const;

  await ctx.store.writePlan('a', 'a', plan);
  await ctx.reply(null, 11);

  const first = await ctx.read();

  expect(first.play.plan).toStrictEqual(plan);
  expect(first.sent.planNumber).toBe(0);

  const other = await ctx.read('b');

  await ctx.close(other, 'b1', 12);

  const [base] = ctx.signIn.bases;

  if (!base) {
    throw new Error('missing base');
  }

  const result = await ctx.store.writeBase(ctx.point(first), {
    ...base,
    nowMs: 13,
    timeLeftMs: null,
  });

  expect(result.kind).toBe('saved');

  const account = await ctx.store.readAccount('owner');

  expect(account?.undeliveredMs).toBe(3);
});

test('it keeps a reply and another avatar’s time when saving from an older read', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const read1 = await ctx.read();

  await ctx.close(read1, 'z', 13);

  const old = await ctx.read();
  const other = await ctx.read('b');

  await ctx.reply('z', 14);
  await ctx.close(other, 'b1', 15);
  await ctx.close(old, 'a1', 16);

  const snapshot1 = await ctx.read();

  expect(snapshot1.sent.lastStoredID).toBe('z');

  const snapshot2 = await ctx.store.readAccount('owner');

  expect(snapshot2?.undeliveredMs).toBe(6);

  const result10 = await ctx.close(old, 'duplicate', 17);

  expect(result10).toStrictEqual({ kind: 'moved' });
});

test('it retains acknowledged unpaid closes across absences and rejects a scan after restore', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const read2 = await ctx.read();

  const first = ctx.point(read2);

  await ctx.store.writeAbsence(first, 10);
  await ctx.store.writeAbsence(first, 11);
  await ctx.store.writeReturn(first, 13);
  await ctx.store.writeReturn(first, 14);

  const snapshot3 = await ctx.read();

  expect(snapshot3.summary.absence?.cutoffMs).toBe(13);

  const read3 = await ctx.read();

  await ctx.close(read3, 'z', 14);
  await ctx.reply('z', 15);

  const scan = await ctx.scan();
  const read4 = await ctx.read();

  const displayed = ctx.point(read4);

  await ctx.store.writeAbsence(displayed, 16);

  const read5 = await ctx.read();

  await ctx.close(read5, 'a', 19);
  await ctx.store.acknowledgeCloses(displayed, ['z']);

  const snapshot4 = await ctx.read();

  const rows = snapshot4.summary.closes;

  expect(rows.map((row) => [row.entryID, row.seen, row.state])).toStrictEqual([
    ['z', true, 'stored'],
    ['a', false, 'unsent'],
  ]);

  expect(rows[0]?.absenceID).not.toBe(rows[1]?.absenceID);

  await ctx.store.writeSignIn({
    ...ctx.signIn,
    nowMs: 20,
    bases: [],
    kept: [{ avatarID: 'a', historyID: 'a', lastStoredID: null }],
  });

  const result11 = await ctx.store.writePaid(scan);

  expect(result11).toStrictEqual({ kind: 'moved' });

  const snapshot5 = await ctx.read();

  expect(snapshot5.summary.closes.map((row) => row.state)).toStrictEqual(['unsent', 'unsent']);

  await ctx.reply('a', 21);

  const read6 = await ctx.scan();

  await ctx.store.writePaid(read6);

  const snapshot6 = await ctx.read();

  expect(snapshot6.summary.closes.map((row) => row.entryID)).toStrictEqual(['a']);
});

test('it keeps later play through a scan and never reuses a removed generation', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const read7 = await ctx.read();

  await ctx.close(read7, 'z', 13);
  await ctx.reply('z', 14);

  const scan = await ctx.scan();

  await ctx.store.removeSent(15);

  const read8 = await ctx.read();

  await ctx.close(read8, 'a', 17);

  const result12 = await ctx.store.writePaid(scan);

  expect(result12).toStrictEqual({ kind: 'saved' });

  const snapshot7 = await ctx.read();

  expect(snapshot7.summary.closes.map((row) => [row.entryID, row.position])).toStrictEqual([
    ['a', 2],
  ]);

  await ctx.store.removeAccount(ctx.signIn, []);
  await ctx.store.writeSignIn(ctx.signIn);

  const result13 = await ctx.store.writePaid(scan);

  expect(result13).toStrictEqual({ kind: 'moved' });
});

test('it rolls back an unreadable second base and preserves notices', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.store.readAvatars('owner');

  const bases = ctx.signIn.bases.map((base, index) => ({
    ...base,
    get records() {
      if (index === 1) {
        throw new Error('disk');
      }

      return base.records;
    },
  }));

  const result14 = await ctx.store.writeSignIn({ ...ctx.signIn, bases, signInNumber: 2 });

  expect(result14).toStrictEqual({
    kind: 'cannot-save',
  });

  const result15 = await ctx.store.readAvatars('owner');

  expect(result15).toStrictEqual(before);

  const snapshot8 = await ctx.store.readAccount('owner');

  expect(snapshot8?.signInNumber).toBe(1);
});

test('it rejects the old writer even when the same IDs return', async () => {
  const ctx = setupTest();
  const old = createWriter(ctx.store, 'owner');

  await old.writeSignIn(ctx.signIn);

  const read9 = await ctx.read();

  const point = ctx.point(read9);
  const current = createWriter(ctx.store, 'owner');

  await current.removeAccount(ctx.signIn, []);

  const replacement = createWriter(ctx.store, 'owner');

  await replacement.writeSignIn(ctx.signIn);

  const stale = await current.writeAbsence(point, 14);

  expect(stale).toStrictEqual({ kind: 'moved' });

  const result16 = await old.writeAbsence(point, 15);

  expect(result16).toStrictEqual({ kind: 'moved' });

  const saved = await ctx.read();

  expect(saved.summary.absence).toBeNull();
});

test('it checks the writer again after reading a pending input', async () => {
  const ctx = setupTest();
  const old = createWriter(ctx.store, 'owner');

  await old.writeSignIn(ctx.signIn);

  const input = {
    ...ctx.signIn,
    signInNumber: 2,
    get notices() {
      createWriter(ctx.store, 'owner');

      return [];
    },
  };

  const result17 = await old.writeSignIn(input);

  expect(result17).toStrictEqual({ kind: 'moved' });

  const saved = await ctx.store.readAccount('owner');

  expect(saved?.signInNumber).toBe(1);
});

test('it blocks delivery across a compacted gap and keeps the loss notice separate', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.store.writeAbsence(ctx.point(before), 10);
  await ctx.close(before, 'z', 13);
  await ctx.reply('z', 14);
  await ctx.store.removeSent(15);

  const stored = await ctx.read();

  await ctx.close(stored, 'a', 17);
  await ctx.reply(null, 18, true);

  const ended = await ctx.read();

  expect(ended.sent.endedBy).toBe('missing-link');

  const links = await ctx.store.readUnsent('a');

  expect(links).toStrictEqual([]);

  const [base] = ctx.signIn.bases;

  if (!base) {
    throw new Error('missing base');
  }

  const notice = {
    id: 'z',
    accountID: 'owner',
    avatarID: 'a',
    reason: 'missing-link',
    lost: { fights: 2, playedMs: 6 },
  };

  await ctx.store.writeBase(ctx.point(ended), {
    ...base,
    notices: [notice],
    nowMs: 19,
    timeLeftMs: null,
  });

  const reset = await ctx.read();

  expect(reset.summary.closes.map((row) => row.state)).toStrictEqual(['lost', 'lost']);

  await ctx.store.acknowledgeCloses(ctx.point(ended), ['z']);

  const notices = await ctx.store.readNotices('owner');

  expect(notices).toStrictEqual([notice]);

  await ctx.store.removeNotice('z');

  const dismissed = await ctx.read();

  expect(dismissed.summary.closes.map((row) => row.entryID)).toStrictEqual(['a']);
});

test('it keeps both avatars on the same clock and rejects stale saves while leaving', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.close(before, 'z', 13);
  await ctx.reply('z', 15);
  await ctx.store.writeClock('owner', 5);

  const avatars = await ctx.store.readAvatars('owner');

  expect(avatars.map((row) => [row.play.playedUntilMs, row.sent.newsAtMs])).toStrictEqual([
    [3, 5],
    [0, 0],
  ]);

  await ctx.store.writeLeaving('owner');

  const answer = await ctx.store.writePlaying('owner', 'a');

  expect(answer).toStrictEqual({ kind: 'ended' });

  const removal = await ctx.store.removeAccount({ accountID: 'owner', signInNumber: 0 }, []);

  expect(removal).toStrictEqual({ kind: 'moved' });

  const retained = await ctx.store.readAvatars('owner');

  expect(retained).toStrictEqual(avatars);
});

test('it does not infer loss from an empty scan or accept payment for unsent play', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.close(before, 'z', 13);

  const scan = await ctx.scan();

  await ctx.store.writePaid(scan);
  await ctx.reply('z', 14);
  await ctx.store.writePaid({ ...scan, paidEntryIDs: [] });

  const foreign = await ctx.store.writePaid({ ...scan, accountID: 'guest' });

  expect(foreign).toStrictEqual({ kind: 'moved' });

  const saved = await ctx.read();

  expect(saved.summary.closes.map((row) => [row.state, row.xp, row.kills])).toStrictEqual([
    ['stored', 13, 2],
  ]);
});

test('it keeps both cutoffs when another absence starts before catch-up finishes', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  const point = ctx.point(before);

  await ctx.store.writeAbsence(point, 10);

  const first = await ctx.read();

  await ctx.store.writeAbsence(point, 11);
  await ctx.store.writeReturn(point, 13);
  await ctx.store.writeReturn(point, 14);
  await ctx.store.writeAbsence(point, 15);

  const second = await ctx.read();

  await ctx.store.writeReturn(point, 16);
  await ctx.close(before, 'z', 20);

  const afterFirst = await ctx.read();

  await ctx.close(afterFirst, 'a', 20);

  const afterSecond = await ctx.read();

  await ctx.close(afterSecond, 'b', 20);

  const saved = await ctx.read();

  expect(first.summary.absence?.id).not.toBe(second.summary.absence?.id);

  expect(saved.summary.closes.map((close) => close.absenceID)).toStrictEqual([
    first.summary.absence?.id ?? null,
    second.summary.absence?.id ?? null,
    null,
  ]);
});

test('it invalidates a pending scan on sign-in even for an unchanged avatar', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.close(before, 'z', 13);
  await ctx.reply('z', 14);

  const stale = await ctx.scan();

  await ctx.store.writeSignIn({ ...ctx.signIn, bases: [], signInNumber: 2, nowMs: 15 });

  const answer = await ctx.store.writePaid(stale);

  expect(answer.kind).toBe('moved');

  const saved = await ctx.read();

  expect(saved.summary.closes[0]?.state).toBe('stored');
});

test('it isolates a previous history from payment even when a close ID is reused', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.store.writeAbsence(ctx.point(before), 10);
  await ctx.close(before, 'z', 13);
  await ctx.reply('z', 14);

  const stored = await ctx.read();

  await ctx.store.writeBase(ctx.point(stored), {
    identity: { ...before.identity, historyID: 'new', historyAfterID: 'z' },
    play: stored.play,
    sent: stored.sent,
    records: [],
    steps: [],
    notices: [],
    nowMs: 15,
    timeLeftMs: null,
  });

  await ctx.store.writePaid({ ...(await ctx.scan()), historyID: 'new' });

  const saved = await ctx.read();

  expect(saved.summary.closes[0]).toMatchObject({ historyID: 'a', state: 'stored' });
});

test('it rolls back a restore before commit and reconciles both close kinds on retry', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const initial = await ctx.read();

  await ctx.close(initial, 'z', 13);

  const watched = await ctx.read();

  const point = ctx.point(watched);

  await ctx.store.writeAbsence(point, 13);

  const hidden = await ctx.read();

  await ctx.close(hidden, 'a', 16);
  await ctx.reply('a', 17);
  await ctx.store.removeSent(18);

  const before = await ctx.read();

  const restore = {
    ...ctx.signIn,
    signInNumber: 2,
    bases: [],
    nowMs: 18,
    kept: [{ avatarID: 'a', historyID: 'a', lastStoredID: 'z' }],
  };

  const failed = await ctx.store.writeSignIn({
    ...restore,
    get notices(): never {
      throw new Error('full');
    },
  });

  const unchanged = await ctx.read();

  const writer = createWriter(ctx.store, 'owner');

  await writer.writeSignIn(restore);

  const reopened = await ctx.read();

  expect(failed.kind).toBe('cannot-save');
  expect(unchanged).toStrictEqual(before);
  expect(reopened.sent.endedBy).toBe('missing-link');

  expect(reopened.summary.closes.map((close) => [close.position, close.seen])).toStrictEqual([
    [1, true],
    [2, false],
  ]);

  expect(reopened.summary.generation).not.toBe(before.summary.generation);
});

test.each(['leaving', 'ended'])('it gates avatar writes while %s', async (mode) => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  if (mode === 'leaving') {
    await ctx.store.writeLeaving('owner');
  } else {
    await ctx.store.writeReply({
      avatarID: 'a',
      historyID: 'a',
      nowMs: 10,
      reply: {
        outcome: { kind: 'history-ended', historyID: 'a', reason: 'reset' },
        lastStoredID: null,
        planNumber: 0,
        news: {
          settledID: null,
          versions: [],
          marks: [],
          isHeld: false,
          timeLeftMs: null,
          askAgainMs: null,
        },
      },
    });
  }

  const before = await ctx.read();
  const account = await ctx.store.readAccount('owner');

  const point = ctx.point(before);

  const scan = await ctx.scan();

  const answers = await Promise.all([
    ctx.close(before, 'z', 13),
    ctx.reply(null, 14),
    ctx.store.writePlaying('owner', 'a'),
    ctx.store.writeFacts('a', []),
    ctx.store.writePlan('a', 'a', { number: 1, repeats: null, afterDefeat: 'stop' }),
    ctx.store.writeAbsence(point, 15),
    ctx.store.writeReturn(point, 16),
    ctx.store.acknowledgeCloses(point, ['z']),
    ctx.store.writePaid(scan),
  ]);

  const saved = await ctx.read();
  const after = await ctx.store.readAccount('owner');

  const base = await ctx.store.writeBase(point, {
    identity: before.identity,
    play: before.play,
    sent: { ...before.sent, endedBy: null },
    steps: [],
    records: [],
    notices: [],
    nowMs: 17,
    timeLeftMs: null,
  });

  expect(answers.map((answer) => answer.kind)).toStrictEqual(
    Array.from({ length: 9 }, () => 'ended' as const),
  );

  expect(saved).toStrictEqual(before);
  expect(after).toStrictEqual(account);

  const expected = mode === 'leaving' ? 'ended' : 'saved';

  expect(base.kind).toBe(expected);
});

test.each([
  ['links', 'play', 'undeliveredMs', 'clockSeenMs'],
  ['reply', 'sent', 'undeliveredMs', 'timeLeftMs', 'repliedAtMs', 'clockSeenMs'],
  ['plan', 'plan'],
  ['playing', 'playingAvatarID'],
  ['clock', 'playedUntilMs', 'newsAtMs', 'repliedAtMs', 'clockSeenMs'],
  ['absence', 'clockSeenMs'],
  ['return', 'clockSeenMs'],
  ['acknowledge'],
  ['paid'],
  ['facts'],
  ['content'],
  ['notice'],
  ['history'],
  ['compact'],
  ['leaving', 'isLeaving'],
  ['base', 'identity', 'play', 'sent', 'timeLeftMs', 'repliedAtMs', 'undeliveredMs', 'clockSeenMs'],
  [
    'signIn',
    'identity',
    'play',
    'sent',
    'timeLeftMs',
    'repliedAtMs',
    'undeliveredMs',
    'clockSeenMs',
    'signInNumber',
    'isLeaving',
  ],
])('it preserves every unowned field during %s', async (operation, ...owned) => {
  const ctx = setupTest();

  await ctx.store.writeSignIn({ ...ctx.signIn, timeLeftMs: 90 });
  await ctx.store.writePlaying('owner', 'b');

  const initial = await ctx.read();

  await ctx.store.writeAbsence(ctx.point(initial), 10);
  await ctx.close(initial, 'z', 13);
  await ctx.reply('z', 14);

  const stored = await ctx.read();

  await ctx.close(stored, 'later', 16);
  await ctx.store.writePlan('a', 'a', { number: 3, repeats: null, afterDefeat: 'retry' });

  const avatar = await ctx.read();

  const point = ctx.point(avatar);

  const scan = await ctx.scan();

  const snapshot = async () => {
    const account = await ctx.store.readAccount('owner');
    const row = await ctx.read();

    const { plan, playedUntilMs, ...play } = row.play;
    const { newsAtMs, ...sent } = row.sent;

    const fields = {
      ...account,
      identity: row.identity,
      play,
      plan,
      playedUntilMs,
      sent,
      newsAtMs,
    };

    return Object.fromEntries(
      Object.entries(fields).filter(
        ([field]) =>
          !owned.includes(field) &&
          !(owned.includes('play') && ['plan', 'playedUntilMs'].includes(field)) &&
          !(owned.includes('sent') && field === 'newsAtMs'),
      ),
    );
  };

  const [base] = ctx.signIn.bases;

  if (!base) {
    throw new Error('missing base');
  }

  const writes = new Map([
    ['links', () => ctx.close(avatar, 'next', 19)],
    ['reply', () => ctx.reply('later', 19)],
    [
      'plan',
      () => ctx.store.writePlan('a', 'a', { number: 4, repeats: null, afterDefeat: 'stop' }),
    ],
    ['playing', () => ctx.store.writePlaying('owner', 'a')],
    ['clock', () => ctx.store.writeClock('owner', 9)],
    ['absence', () => ctx.store.writeAbsence(point, 19)],
    ['return', () => ctx.store.writeReturn(point, 19)],
    ['acknowledge', () => ctx.store.acknowledgeCloses(point, ['z'])],
    ['paid', () => ctx.store.writePaid(scan)],
    [
      'facts',
      () =>
        ctx.store.writeFacts('a', [
          {
            kind: 'revealed-node',
            id: '0_0',
            seed: '000102030405060708090a0b0c0d0e0f',
            contentsRoll: 7,
          },
        ]),
    ],
    ['content', () => ctx.store.writeContent('one', buildContent())],
    ['notice', () => ctx.store.removeNotice('gone')],
    ['history', () => ctx.store.removeHistory('b', null)],
    ['compact', () => ctx.store.removeSent(19)],
    ['leaving', () => ctx.store.writeLeaving('owner')],
    ['base', () => ctx.store.writeBase(point, { ...base, timeLeftMs: 42, nowMs: 19 })],
    ['signIn', () => ctx.store.writeSignIn({ ...ctx.signIn, signInNumber: 2, nowMs: 19 })],
  ]);

  const write = writes.get(operation);

  if (!write) {
    throw new Error('missing operation');
  }

  const before = await snapshot();
  const result = await write();
  const after = await snapshot();

  expect(result.kind).toBe('saved');
  expect(after).toStrictEqual(before);
});

test('it preserves the stored prefix across a base refresh and a second restore', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const initial = await ctx.read();

  await ctx.store.writeAbsence(ctx.point(initial), 10);
  await ctx.close(initial, 'z', 13);
  await ctx.reply('z', 14);

  const first = await ctx.read();

  await ctx.close(first, 'a', 16);
  await ctx.reply('a', 17);
  await ctx.store.removeSent(18);

  const latest = await ctx.read();

  await ctx.store.writeBase(ctx.point(latest), {
    identity: latest.identity,
    play: latest.play,
    sent: latest.sent,
    records: [],
    steps: [],
    notices: [],
    nowMs: 18,
    timeLeftMs: null,
  });

  await ctx.reply('z', 19, true);

  const ended = await ctx.read();

  await ctx.store.writeBase(ctx.point(ended), {
    identity: first.identity,
    play: first.play,
    sent: first.sent,
    records: [],
    steps: [],
    notices: [],
    nowMs: 20,
    timeLeftMs: null,
  });

  const saved = await ctx.read();

  expect(
    saved.summary.closes.map((close) => [close.entryID, close.position, close.state]),
  ).toStrictEqual([
    ['z', 1, 'stored'],
    ['a', 2, 'lost'],
  ]);
});

test('it rejects all stale points without advancing the clock or hiding another summary', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const initial = await ctx.read();

  const point = ctx.point(initial);

  await ctx.close(initial, 'z', 13);

  const before = await ctx.read();

  const stale = { ...point, historyID: 'previous' };

  const answers = await Promise.all([
    ctx.store.writeAbsence(point, 20),
    ctx.store.writeReturn(point, 20),
    ctx.store.writeBase(point, {
      identity: initial.identity,
      play: initial.play,
      sent: initial.sent,
      records: [],
      steps: [],
      notices: [],
      nowMs: 20,
      timeLeftMs: null,
    }),
    ctx.store.acknowledgeCloses(stale, ['z']),
    ctx.store.writePlan('a', 'previous', { number: 1, repeats: null, afterDefeat: 'retry' }),
    ctx.store.writePlaying('guest', 'a'),
    ctx.store.removeHistory('previous', null),
  ]);

  const after = await ctx.read();
  const account = await ctx.store.readAccount('owner');

  expect([...answers]).toStrictEqual(Array.from({ length: 7 }, () => ({ kind: 'moved' as const })));
  expect(after).toStrictEqual(before);
  expect(account?.clockSeenMs).toBe(13);
});

test('it keeps an unseen paid close when the server repeats the same prefix', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.store.writeAbsence(ctx.point(before), 10);
  await ctx.close(before, 'z', 14);
  await ctx.reply('z', 15);

  const scan = await ctx.scan();

  await ctx.store.writePaid(scan);
  await ctx.reply('z', 16, true);

  const saved = await ctx.read();

  expect(saved.summary.closes[0]?.state).toBe('paid');
});

test.each(['ordinary', 'observed'])(
  'it forwards a cold return only on a new absence through the %s writer',
  async (kind) => {
    const root = kind === 'ordinary' ? createMemoryPlayStore() : createObservedPlayStore(() => {});
    const ctx = setupTest(createWriter(root, 'owner'));

    await ctx.store.writeSignIn(ctx.signIn);

    const before = await ctx.read();

    await ctx.store.writeReturn(ctx.point(before), 13, { cold: true });
    await ctx.store.writeReturn(ctx.point(before), 14, { cold: true });

    const pending = await ctx.read();

    expect(pending.summary.absence?.cutoffMs).toBe(13);

    await ctx.close(before, 'z', 14);

    const first = await ctx.read();

    await ctx.store.writeReturn(ctx.point(first), 20, { cold: true });

    const next = await ctx.read();

    expect(next.summary.absence?.id).not.toBe(first.summary.absence?.id);
    expect(next.summary.absence?.cutoffMs).toBe(20);
  },
);

test.each(['ordinary', 'observed'])(
  'it checks the target and writer before confirming a later prefix through the %s store',
  async (kind) => {
    const observed: Array<string> = [];

    const root =
      kind === 'ordinary'
        ? createMemoryPlayStore()
        : createObservedPlayStore((from) => {
            observed.push(from.avatarID);
          });

    let current = true;
    const ctx = setupTest(createWriter(root, 'owner', () => current));

    await ctx.store.writeSignIn(ctx.signIn);

    const before = await ctx.read();

    await ctx.close(before, 'z', 14);

    const first = await ctx.read();

    await ctx.close(first, 'later', 18);
    await ctx.reply('later', 19);

    const confirmed = await ctx.store.hasStored(first);

    const generation = await ctx.store.hasStored({
      ...first,
      summary: { ...first.summary, generation: first.summary.generation + 1 },
    });

    const history = await ctx.store.hasStored({
      ...first,
      identity: { ...first.identity, historyID: 'other' },
    });

    const account = await ctx.store.hasStored({
      ...first,
      identity: { ...first.identity, accountID: 'other' },
    });

    const avatar = await ctx.store.hasStored({
      ...first,
      identity: { ...first.identity, avatarID: 'b' },
    });

    const latest = await ctx.read();

    current = false;

    const revoked = await ctx.store.hasStored(first);
    const rejected = await ctx.close(latest, 'blocked', 22);
    const after = await ctx.read();

    const expected = kind === 'ordinary' ? [] : ['a', 'a'];

    expect(observed).toStrictEqual(expected);
    expect(after).toStrictEqual(latest);
    expect(rejected.kind).toBe('moved');
    expect(confirmed).toBe(true);

    expect([generation, history, account, avatar, revoked]).toStrictEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
  },
);

test('it prunes positions once their closes are seen and paid and the prefix advances', async () => {
  const ctx = setupTest();

  await ctx.store.writeSignIn(ctx.signIn);

  const before = await ctx.read();

  await ctx.close(before, 'z', 14);
  await ctx.reply('z', 15);

  const scan = await ctx.scan();

  await ctx.store.writePaid(scan);

  const first = await ctx.read();

  await ctx.close(first, 'later', 18);
  await ctx.reply('later', 19);
  await ctx.store.removeSent(20);

  const earlier = await ctx.store.hasStored(first);
  const latest = await ctx.read();
  const boundary = await ctx.store.hasStored(latest);

  expect(earlier).toBe(false);
  expect(boundary).toBe(true);
});
