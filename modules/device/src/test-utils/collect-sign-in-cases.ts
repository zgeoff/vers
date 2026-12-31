import { createStoreScenario } from './create-store-scenario';
import type { PlayStoreCase } from './types';

export function collectSignInCases(): ReadonlyArray<PlayStoreCase> {
  return [
    {
      name: "it lists one avatar's unsent fights in order, the open one last",
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        for (const id of ['x', 'y', 'z']) {
          const before = await ctx.read();

          await ctx.close(before, id, 20);
        }

        await ctx.reply('x', 21);

        const saved = await ctx.read();

        await ctx.store.writeLinks(ctx.point(saved), {
          nowMs: 22,
          puts: [],
          play: {
            ...saved.play,
            lastLinkID: 'opening',
            tipEntryID: 'opening',
            openStage: {
              entryID: 'opening',
              version: {
                number: 1,
                fileHash: 'file',
                contentVersion: 'one',
                lowestAppNumber: 1,
                goodForMs: 1,
              },
            },
          },
          links: [
            {
              kind: 'entry',
              entry: {
                id: 'opening',
                avatarID: 'a',
                historyID: 'a',
                previousID: 'z',
                version: 1,
                kind: 'open-stage',
                role: 'opens',
                body: null,
                facts: [],
                playedMs: 0,
                result: 'ok',
                deviceAtMs: 22,
                stated: { core: null, puts: [], pay: null },
              },
            },
          ],
        });

        const first = await ctx.store.readUnsentFights('a');
        const second = await ctx.store.readUnsentFights('b');
        const missing = await ctx.store.readUnsentFights('missing');

        host.expect(first).toStrictEqual([
          { entryID: 'y', playedMs: 3 },
          { entryID: 'z', playedMs: 3 },
          { entryID: 'opening', playedMs: 0 },
        ]);

        host.expect([second, missing]).toStrictEqual([[], []]);
      },
    },
    {
      name: 'it marks each unsent close of an ended history as stored or lost at a sign-in',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const away = await ctx.read();

        await ctx.store.writeAbsence(ctx.point(away), 11);

        for (const id of ['x', 'y']) {
          const before = await ctx.read();

          await ctx.close(before, id, 20);
        }

        await ctx.store.writeSignIn({
          ...ctx.signIn,
          signInNumber: 2,
          nowMs: 30,
          bases: [
            {
              identity: { ...away.identity, historyID: 'next' },
              play: { ...away.play, lastLinkID: 'by-another-device' },
              sent: { ...away.sent, lastStoredID: 'by-another-device' },
              storedIDs: ['x'],
              records: [],
              steps: [],
              notices: [],
            },
          ],
          kept: [{ avatarID: 'b', historyID: 'b', lastStoredID: null }],
        });

        const saved = await ctx.read();
        const unsent = await ctx.store.readUnsentFights('a');

        host
          .expect(saved.summary.closes.map((close) => [close.entryID, close.state]))
          .toStrictEqual([
            ['x', 'stored'],
            ['y', 'lost'],
          ]);

        host.expect(unsent).toStrictEqual([]);
      },
    },
    {
      name: 'it removes the avatars that a sign-in names, and the choice of one of them',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);
        await ctx.store.writePlaying('owner', 'a');

        const before = await ctx.read();

        await ctx.close(before, 'x', 20);

        await ctx.store.writeSignIn({
          ...ctx.signIn,
          signInNumber: 2,
          nowMs: 30,
          bases: [],
          kept: [{ avatarID: 'b', historyID: 'b', lastStoredID: null }],
          removed: ['a'],
        });

        const account = await ctx.store.readAccount('owner');
        const avatars = await ctx.store.readAvatars('owner');

        host.expect(avatars.map((avatar) => avatar.identity.avatarID)).toStrictEqual(['b']);
        host.expect(account?.playingAvatarID).toBeNull();
        host.expect(account?.undeliveredMs).toBe(0);
      },
    },
  ];
}
