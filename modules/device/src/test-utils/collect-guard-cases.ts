import { buildContent } from '@vers/rules/fixtures';
import { createWriter } from '../store/create-writer';
import { createStoreScenario } from './create-store-scenario';
import type { PlayStoreCase } from './types';

export function collectGuardCases(): ReadonlyArray<PlayStoreCase> {
  return [
    {
      name: 'it invalidates a pending scan on sign-in even for an unchanged avatar',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const before = await ctx.read();

        await ctx.close(before, 'z', 13);
        await ctx.reply('z', 14);

        const stale = await ctx.scan();

        await ctx.store.writeSignIn({ ...ctx.signIn, bases: [], signInNumber: 2, nowMs: 15 });

        const answer = await ctx.store.writePaid(stale);

        host.expect(answer.kind).toBe('moved');

        const saved = await ctx.read();

        host.expect(saved.summary.closes[0]?.state).toBe('stored');
      },
    },
    {
      name: 'it marks a stored fight of a previous history as paid',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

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

        host.expect(saved.summary.closes[0]).toMatchObject({ historyID: 'a', state: 'paid' });
      },
    },
    {
      name: 'it rolls back a restore before commit and reconciles both close kinds on retry',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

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

        host.failPut(1);

        const failed = await ctx.store.writeSignIn(restore);
        const unchanged = await ctx.read();

        const writer = createWriter(ctx.store, 'owner');

        await writer.writeSignIn(restore);

        const reopened = await ctx.read();

        host.expect(failed.kind).toBe('cannot-save');
        host.expect(unchanged).toStrictEqual(before);
        host.expect(reopened.sent.endedBy).toBe('missing-link');

        host
          .expect(reopened.summary.closes.map((close) => [close.position, close.seen]))
          .toStrictEqual([
            [1, true],
            [2, false],
          ]);

        host.expect(reopened.summary.generation).not.toBe(before.summary.generation);
      },
    },
    ...['leaving', 'ended'].map((mode): PlayStoreCase => ({
      name: `it gates avatar writes while ${mode}`,
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        if (mode === 'leaving') {
          await ctx.store.writeLeaving('owner');
        } else {
          await ctx.store.writeReply({
            avatarID: 'a',
            historyID: 'a',
            nowMs: 10,
            reply: {
              outcome: { kind: 'history-ended', historyID: 'a', reason: 'avatar-deleted' },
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
          ctx.store.writePlan('a', 'a', {
            number: 1,
            repeats: null,
            atBreak: 'go-on',
            afterDefeat: 'stop',
          }),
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

        host
          .expect(answers.map((answer) => answer.kind))
          .toStrictEqual(Array.from({ length: 9 }, () => 'ended' as const));

        host.expect(saved).toStrictEqual(before);
        host.expect(after).toStrictEqual(account);

        const expected = mode === 'leaving' ? 'ended' : 'saved';

        host.expect(base.kind).toBe(expected);
      },
    })),
    ...[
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
      [
        'base',
        'identity',
        'play',
        'sent',
        'timeLeftMs',
        'repliedAtMs',
        'undeliveredMs',
        'clockSeenMs',
      ],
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
    ].map(([operation = '', ...owned]): PlayStoreCase => ({
      name: `it preserves every unowned field during ${operation}`,
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn({ ...ctx.signIn, timeLeftMs: 90 });
        await ctx.store.writePlaying('owner', 'b');

        const initial = await ctx.read();

        await ctx.store.writeAbsence(ctx.point(initial), 10);
        await ctx.close(initial, 'z', 13);
        await ctx.reply('z', 14);

        const stored = await ctx.read();

        await ctx.close(stored, 'later', 16);

        await ctx.store.writePlan('a', 'a', {
          number: 3,
          repeats: null,
          atBreak: 'go-on',
          afterDefeat: 'retry',
        });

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
            () =>
              ctx.store.writePlan('a', 'a', {
                number: 4,
                repeats: null,
                atBreak: 'go-on',
                afterDefeat: 'stop',
              }),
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

        host.expect(result.kind).toBe('saved');
        host.expect(after).toStrictEqual(before);
      },
    })),
    {
      name: 'it preserves the stored prefix across a base refresh and a second restore',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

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

        host
          .expect(saved.summary.closes.map((close) => [close.entryID, close.position, close.state]))
          .toStrictEqual([
            ['z', 1, 'stored'],
            ['a', 2, 'lost'],
          ]);
      },
    },
    {
      name: 'it rejects all stale points without advancing the clock or hiding another summary',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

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
          ctx.store.writePlan('a', 'previous', {
            number: 1,
            repeats: null,
            atBreak: 'go-on',
            afterDefeat: 'retry',
          }),
          ctx.store.writePlaying('guest', 'a'),
          ctx.store.removeHistory('previous', null),
        ]);

        const after = await ctx.read();
        const account = await ctx.store.readAccount('owner');

        host
          .expect([...answers])
          .toStrictEqual(Array.from({ length: 7 }, () => ({ kind: 'moved' as const })));

        host.expect(after).toStrictEqual(before);
        host.expect(account?.clockSeenMs).toBe(13);
      },
    },
    {
      name: 'it takes the unsent time of a removed history off the account',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const removed = await ctx.read('a');
        const kept = await ctx.read('b');

        await ctx.close(removed, 'z', 13);
        await ctx.close(kept, 'y', 14);

        const both = await ctx.store.readAccount('owner');

        await ctx.store.removeHistory('a', null);

        const left = await ctx.store.readAccount('owner');

        host.expect([both?.undeliveredMs, left?.undeliveredMs]).toStrictEqual([6, 3]);
      },
    },
    {
      name: 'it keeps an unseen paid close when the server repeats the same prefix',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const before = await ctx.read();

        await ctx.store.writeAbsence(ctx.point(before), 10);
        await ctx.close(before, 'z', 14);
        await ctx.reply('z', 15);

        const scan = await ctx.scan();

        await ctx.store.writePaid(scan);
        await ctx.reply('z', 16, true);

        const saved = await ctx.read();

        host.expect(saved.summary.closes[0]?.state).toBe('paid');
      },
    },
    {
      name: 'it prunes positions once their closes are seen and paid and the prefix advances',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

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

        host.expect(earlier).toBe(false);
        host.expect(boundary).toBe(true);
      },
    },
    {
      name: 'it forwards a cold return only on a new absence through a bound writer',
      run: async (host) => {
        const root = await host.open();

        const ctx = createStoreScenario(createWriter(root, 'owner'));

        await ctx.store.writeSignIn(ctx.signIn);

        const before = await ctx.read();

        await ctx.store.writeReturn(ctx.point(before), 13, { cold: true });
        await ctx.store.writeReturn(ctx.point(before), 14, { cold: true });

        const pending = await ctx.read();

        host.expect(pending.summary.absence?.cutoffMs).toBe(13);

        await ctx.close(before, 'z', 14);

        const first = await ctx.read();

        await ctx.store.writeReturn(ctx.point(first), 20, { cold: true });

        const next = await ctx.read();

        host.expect(next.summary.absence?.id).not.toBe(first.summary.absence?.id);
        host.expect(next.summary.absence?.cutoffMs).toBe(20);
      },
    },
    {
      name: 'it checks the target and writer before confirming a later prefix',
      run: async (host) => {
        const root = await host.open();

        let current = true;
        const ctx = createStoreScenario(createWriter(root, 'owner', () => current));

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

        host.expect(after).toStrictEqual(latest);
        host.expect(rejected.kind).toBe('moved');
        host.expect(confirmed).toBe(true);

        host
          .expect([generation, history, account, avatar, revoked])
          .toStrictEqual([false, false, false, false, false]);
      },
    },
  ];
}
