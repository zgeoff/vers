import { createWriter } from '../store/create-writer';
import type { BaseWrite, PlayStore, SignInWrite } from '../types';
import type { PlayStoreCase } from './types';

export function collectSavedPlayCases(): ReadonlyArray<PlayStoreCase> {
  return [
    ...['base', 'attachment'].map((kind): PlayStoreCase => ({
      name: `it keeps a later plan when an old ${kind} returns in the same history`,
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);

        await ctx.store.writePlan('a', 'h', ctx.plan);

        const answer =
          kind === 'base'
            ? await ctx.store.writeBase(ctx.point, ctx.base)
            : await ctx.store.writeSignIn({ ...ctx.input, signInNumber: 2 });

        host.expect(answer.kind).toBe('saved');

        const row = await ctx.store.readAvatar('a');

        host.expect(row?.play.plan).toStrictEqual(ctx.plan);
        host.expect(row?.sent.planNumber).toBe(1);
      },
    })),
    {
      name: 'it retains sent and unsent steps across compaction and writer replacement',
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);

        const first = {
          id: 'first',
          openEntryID: 'open',
          previousID: 'open',
          atMs: 2,
          result: 'one',
        };

        const second = { ...first, id: 'second', previousID: 'first', atMs: 3, result: 'two' };

        await ctx.store.writeLinks(ctx.point, {
          links: [
            { kind: 'step', step: first },
            { kind: 'step', step: second },
          ],
          play: { ...ctx.base.play, lastLinkID: 'second' },
          puts: [],
          nowMs: 13,
        });

        await ctx.store.writePlan('a', 'h', ctx.plan);

        await ctx.store.writeReply({
          avatarID: 'a',
          historyID: 'h',
          nowMs: 14,
          reply: {
            lastStoredID: 'first',
            planNumber: 1,
            news: {
              settledID: null,
              isHeld: false,
              marks: [],
              versions: [],
              askAgainMs: null,
              timeLeftMs: null,
            },
            outcome: { kind: 'landed' },
          },
        });

        await ctx.store.removeSent(15);

        const reopened = createWriter(ctx.store, 'owner');

        const row = await reopened.readAvatar('a');

        host.expect(row?.sent.planNumber).toBe(1);
        host.expect(row?.play.plan).toStrictEqual(ctx.plan);

        const steps = await reopened.readSteps('a', 'open');

        host.expect(steps).toStrictEqual([first, second]);

        const other = await reopened.readSteps('a', 'other');

        host.expect(other).toStrictEqual([]);

        const unsent = await reopened.readUnsent('a');

        host.expect(unsent).toStrictEqual([{ kind: 'step', step: second }]);
      },
    },
    {
      name: 'it leaves the first record of a base invisible when a later put fails',
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);

        const key = { kind: 'node', id: '0_0' } as const;

        host.failPut(1);

        const answer = await ctx.store.writeBase(ctx.point, {
          ...ctx.base,
          nowMs: 20,
          records: [
            { key, value: { starts: 1 } },
            { key: { kind: 'node', id: '1_0' }, value: { starts: 2 } },
          ],
        });

        host.expect(answer.kind).toBe('cannot-save');

        const records = await ctx.store.readRecords('a', [key]);

        host.expect(records.read(key)).toBeUndefined();

        const account = await ctx.store.readAccount('owner');

        host.expect(account?.clockSeenMs).toBe(10);
      },
    },
    {
      name: 'it reads each revealed node of one avatar with the record saved for it',
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);

        const near = {
          kind: 'revealed-node',
          id: '0_0',
          seed: '000102030405060708090a0b0c0d0e0f',
          contentsRoll: 7,
        } as const;

        const far = { ...near, id: '1_0' };

        await ctx.store.writeBase(ctx.point, {
          ...ctx.base,
          records: [{ key: { kind: 'node', id: '0_0' }, value: { starts: 1 } }],
        });

        await ctx.store.writeFacts('a', [near, far]);

        const nodes = await ctx.store.readNodes('a');

        host.expect(nodes).toStrictEqual([
          { node: near, record: { starts: 1 } },
          { node: far, record: undefined },
        ]);

        const others = await ctx.store.readNodes('b');

        host.expect(others).toStrictEqual([]);
      },
    },
    {
      name: 'it starts a different history with its own plan',
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);

        await ctx.store.writePlan('a', 'h', ctx.plan);

        await ctx.store.writeBase(ctx.point, {
          ...ctx.base,
          identity: { ...ctx.base.identity, historyID: 'new' },
        });

        const saved = await ctx.store.readAvatar('a');

        host.expect(saved?.play.plan).toStrictEqual(ctx.base.play.plan);
      },
    },
    {
      name: 'it reconciles a stored close after a lost delivery answer and invalidates the old scan',
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);

        const store = ctx.store;

        await store.writeAbsence(ctx.point, 10);

        const core = { xp: 3 };

        const play = {
          ...ctx.base.play,
          core,
          lastLinkID: 'close',
          tipEntryID: 'close',
          playedUntilMs: 13,
          openStage: null,
        };

        const answer = await store.writeLinks(ctx.point, {
          play,
          nowMs: 13,
          puts: [],
          links: [
            {
              kind: 'entry',
              entry: {
                id: 'close',
                avatarID: 'a',
                historyID: 'h',
                previousID: 'open',
                version: 1,
                kind: 'close-stage',
                role: 'closes',
                body: null,
                facts: [],
                playedMs: 3,
                result: 'ok',
                deviceAtMs: 13,
                stated: { core, puts: [], pay: { figures: [] } },
              },
            },
          ],
        });

        host.expect(answer.kind).toBe('saved');

        const before = await store.readAvatar('a');

        const point = { ...ctx.point, lastLinkID: 'close' };

        await store.writeBase(point, {
          ...ctx.base,
          play,
          nowMs: 14,
          sent: { ...ctx.base.sent, lastStoredID: 'close', newsAtMs: 14 },
        });

        const saved = await store.readAvatar('a');

        host
          .expect(saved?.summary.closes.map((row) => [row.state, row.seen]))
          .toStrictEqual([['stored', false]]);

        const scan = {
          accountID: 'owner',
          avatarID: 'a',
          historyID: 'h',
          generation: before?.summary.generation ?? -1,
          paidEntryIDs: ['close'],
        };

        const stale = await store.writePaid(scan);

        host.expect(stale.kind).toBe('moved');

        await store.writePaid({ ...scan, generation: saved?.summary.generation ?? -1 });

        const paid = await store.readAvatar('a');

        host.expect(paid?.summary.closes.map((row) => row.state)).toStrictEqual(['paid']);

        await store.acknowledgeCloses(point, ['close']);

        const seen = await store.readAvatar('a');

        host.expect(seen?.summary.closes).toStrictEqual([]);
      },
    },
  ];
}

async function setupTest(store: PlayStore) {
  const version = {
    number: 1,
    fileHash: 'file',
    contentVersion: 'one',
    lowestAppNumber: 1,
    goodForMs: 100,
  };

  const base: BaseWrite = {
    identity: {
      accountID: 'owner',
      avatarID: 'a',
      historyID: 'h',
      historyAfterID: null,
      name: 'one',
      mapSeed: 1,
      way: 'trade',
    },
    play: {
      core: null,
      lastLinkID: 'open',
      tipEntryID: 'open',
      openStage: { entryID: 'open', version },
      playedUntilMs: 10,
      plan: { number: 1, afterDefeat: 'retry', atBreak: 'go-on', repeats: null },
    },
    sent: { lastStoredID: 'open', planNumber: 1, newsAtMs: 10, news: null, endedBy: null },
    steps: [],
    notices: [],
    records: [],
    timeLeftMs: null,
    nowMs: 10,
  };

  const input: SignInWrite = {
    accountID: 'owner',
    signInNumber: 1,
    nowMs: 10,
    timeLeftMs: null,
    bases: [base],
    kept: [],
    notices: [],
  };

  await store.writeSignIn(input);

  const point = { avatarID: 'a', historyID: 'h', lastLinkID: 'open' };
  const plan = { number: 2, afterDefeat: 'stop', atBreak: 'wait', repeats: null } as const;

  return { store, base, input, point, plan };
}
