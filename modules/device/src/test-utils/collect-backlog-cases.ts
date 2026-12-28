import type { SavedAvatar } from '../types';
import { createStoreScenario } from './create-store-scenario';
import type { PlayStoreCase } from './types';

export function collectBacklogCases(): ReadonlyArray<PlayStoreCase> {
  return [
    {
      name: 'it counts and orders unsent play across full pages and a second avatar',
      run: async (host) => {
        const opened = await host.open();

        const ctx = createStoreScenario(opened);

        await ctx.store.writeSignIn(ctx.signIn);

        const first = await ctx.read('a');
        const second = await ctx.read('b');

        const long = buildCloses(first, { count: 1010, playedMs: 1, nowMs: 1020 });
        const short = buildCloses(second, { count: 30, playedMs: 2, nowMs: 1020 });

        const saved = [
          await ctx.store.writeLinks(ctx.point(first), long),
          await ctx.store.writeLinks(ctx.point(second), short),
          await ctx.reply('a-9', 1021),
        ];

        const lost = await ctx.store.readUnsentSummary('owner');
        const links = await ctx.store.readUnsent('a');

        host.expect(saved.map((answer) => answer.kind)).toStrictEqual(['saved', 'saved', 'saved']);
        host.expect(lost).toStrictEqual({ fights: 1030, playedMs: 1060 });
        host.expect(links).toStrictEqual(long.links.slice(10, 510));
      },
    },
  ];
}

interface Backlog {
  readonly count: number;
  readonly playedMs: number;
  readonly nowMs: number;
}

function buildCloses(avatar: SavedAvatar, backlog: Backlog) {
  const avatarID = avatar.identity.avatarID;
  const lastLinkID = `${avatarID}-${backlog.count - 1}`;

  return {
    nowMs: backlog.nowMs,
    puts: [],
    play: {
      ...avatar.play,
      core: { xp: 1 },
      lastLinkID,
      tipEntryID: lastLinkID,
      playedUntilMs: avatar.play.playedUntilMs + backlog.count * backlog.playedMs,
    },
    links: Array.from({ length: backlog.count }, (_, index) => ({
      kind: 'entry' as const,
      entry: {
        id: `${avatarID}-${index}`,
        avatarID,
        historyID: avatar.identity.historyID,
        previousID: index === 0 ? '' : `${avatarID}-${index - 1}`,
        version: 1,
        kind: 'close-stage',
        role: 'closes' as const,
        body: null,
        facts: [],
        playedMs: backlog.playedMs,
        result: 'ok',
        deviceAtMs: backlog.nowMs,
        stated: { core: { xp: 1 }, puts: [], pay: { figures: [] } },
      },
    })),
  };
}
