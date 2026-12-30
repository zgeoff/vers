import type { PlayStore, SignInWrite } from '../types';
import type { PlayStoreCase } from './types';

export function collectAtomicCases(): ReadonlyArray<PlayStoreCase> {
  return [
    ...[0, 1, 2, 3, 4, 5].map((index): PlayStoreCase => ({
      name: `it keeps none of a saved close when put ${index} fails, also after reopening`,
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);
        const before = await readAll(ctx.store);

        host.failPut(index);

        const failed = await ctx.close('close');
        const after = await readAll(ctx.store);
        const reopened = await host.reopen();
        const kept = await readAll(reopened);

        host.expect(failed).toStrictEqual({ kind: 'cannot-save' });
        host.expect(after).toStrictEqual(before);
        host.expect(kept).toStrictEqual(before);
      },
    })),
    {
      name: 'it saves the same close whole on a retry after a failed put',
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);

        host.failPut(1);

        await ctx.close('close');

        const retried = await ctx.close('close');
        const reopened = await host.reopen();
        const saved = await readAll(reopened);

        host.expect(retried).toStrictEqual({ kind: 'saved' });
        host.expect(saved.links.map((link) => link.kind)).toStrictEqual(['entry']);
        host.expect(saved.avatar?.play.lastLinkID).toBe('close');
        host.expect(saved.avatar?.summary.closes.length).toBe(1);
        host.expect(saved.account?.undeliveredMs).toBe(3);
        host.expect(saved.account?.clockSeenMs).toBe(13);
        host.expect(saved.record).toStrictEqual({ starts: 1 });
      },
    },
  ];
}

async function setupTest(store: PlayStore) {
  const identity = {
    accountID: 'owner',
    avatarID: 'a',
    historyID: 'h',
    historyAfterID: null,
    name: 'one',
    mapSeed: 1,
    way: 'trade',
  } as const;

  const play = {
    core: null,
    lastLinkID: null,
    tipEntryID: null,
    openStage: null,
    playedUntilMs: 10,
    plan: null,
  };

  const signIn: SignInWrite = {
    accountID: 'owner',
    signInNumber: 1,
    nowMs: 10,
    timeLeftMs: null,
    bases: [
      {
        identity,
        play,
        sent: { lastStoredID: null, planNumber: 0, newsAtMs: 10, news: null, endedBy: null },
        steps: [],
        records: [],
        notices: [],
      },
    ],
    kept: [],
    notices: [],
  };

  await store.writeSignIn(signIn);

  const close = (id: string) =>
    store.writeLinks(
      { avatarID: 'a', historyID: 'h', lastLinkID: null },
      {
        nowMs: 13,
        play: { ...play, core: { xp: 3 }, lastLinkID: id, tipEntryID: id, playedUntilMs: 13 },
        puts: [{ key: { kind: 'node', id: '0_0' }, value: { starts: 1 } }],
        links: [
          {
            kind: 'entry',
            entry: {
              id,
              avatarID: 'a',
              historyID: 'h',
              previousID: '',
              version: 1,
              kind: 'close-stage',
              role: 'closes',
              body: null,
              facts: [],
              playedMs: 3,
              result: 'ok',
              deviceAtMs: 13,
              stated: { core: { xp: 3 }, puts: [], pay: { figures: [] } },
            },
          },
        ],
      },
    );

  return { store, close };
}

async function readAll(store: PlayStore) {
  const key = { kind: 'node', id: '0_0' } as const;

  const account = await store.readAccount('owner');
  const avatar = await store.readAvatar('a');
  const links = await store.readUnsent('a');
  const lost = await store.readUnsentSummary('owner');
  const records = await store.readRecords('a', [key]);

  return { account, avatar, links, lost, record: records.read(key) };
}
