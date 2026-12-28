import { createWriter } from '../create-memory-play-store';
import type { PlayStore, SignInWrite } from '../types';
import type { PlayStoreCase } from './types';

export function collectCleanupCases(): ReadonlyArray<PlayStoreCase> {
  return [
    {
      name: 'it removes sent links across pages and keeps unsent links, steps and the prefix',
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);
        const cleaned = await ctx.store.removeSent(100);
        const reopened = await host.reopen();
        const unsent = await reopened.readUnsent('a');
        const steps = await reopened.readSteps('a', 'open');
        const avatar = await readSaved(reopened);
        const isPrefixStored = await reopened.hasStored(ctx.stored);
        const account = await reopened.readAccount('owner');

        await writeStored(reopened, 'step-10', 'resend');

        const rewound = await readSaved(reopened);

        host.expect(cleaned).toStrictEqual({ kind: 'saved' });
        host.expect(unsent).toStrictEqual([ctx.unsentLink]);
        host.expect(steps.length).toBe(1200);
        host.expect(steps.at(0)?.id).toBe('step-0');
        host.expect(steps.at(-1)?.id).toBe('step-1199');
        host.expect(avatar).toStrictEqual(ctx.before);
        host.expect(isPrefixStored).toBe(true);
        host.expect(account?.clockSeenMs).toBe(50);
        host.expect(rewound.sent.endedBy).toBe('missing-link');
      },
    },
    ...[0, 1, 2, 3].map((index): PlayStoreCase => ({
      name: `it undoes every page of a cleanup when put ${index} fails`,
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);

        host.failPut(index);

        const failed = await ctx.store.removeSent(100);
        const reopened = await host.reopen();

        await writeStored(reopened, 'open', 'resend');

        const rewound = await readSaved(reopened);
        const links = await reopened.readUnsent('a');

        host.expect(failed).toStrictEqual({ kind: 'cannot-save' });
        host.expect(rewound.sent.endedBy).toBeNull();
        host.expect(links.length).toBe(500);
        host.expect(links[0]).toMatchObject({ kind: 'step', step: { id: 'step-0' } });
      },
    })),
    ...[
      { beforeMs: 0, endedBy: null },
      { beforeMs: 20, endedBy: 'missing-link' },
    ].map((row): PlayStoreCase => ({
      name: `it ages sent links by the clock after it moved back, before ${row.beforeMs}`,
      run: async (host) => {
        const opened = await host.open();
        const ctx = await setupTest(opened);

        await ctx.store.writeClock('owner', 20);
        await ctx.store.removeSent(row.beforeMs);

        await writeStored(ctx.store, 'open', 'resend');

        const rewound = await readSaved(ctx.store);

        host.expect(rewound.sent.endedBy).toBe(row.endedBy);
      },
    })),
    {
      name: 'it refuses a writer that another connection replaced',
      run: async (host) => {
        const root = await host.open();

        const first = createWriter(root, 'owner');

        const ctx = await setupTest(first);
        const reopened = await host.reopen();

        const second = createWriter(reopened, 'owner');

        const taken = await readSaved(second);
        const refused = await first.writePlaying('owner', 'a');
        const isStored = await first.hasStored(ctx.stored);
        const accepted = await second.writePlaying('owner', 'a');

        host.expect(refused).toStrictEqual({ kind: 'moved' });
        host.expect(isStored).toBe(false);
        host.expect(accepted).toStrictEqual({ kind: 'saved' });
        host.expect(taken.summary.generation).not.toBe(ctx.before.summary.generation);
      },
    },
  ];
}

async function setupTest(store: PlayStore) {
  const play = {
    core: null,
    lastLinkID: 'open',
    tipEntryID: 'open',
    openStage: {
      entryID: 'open',
      version: {
        number: 1,
        fileHash: 'file',
        contentVersion: 'one',
        lowestAppNumber: 1,
        goodForMs: 100,
      },
    },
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
        identity: {
          accountID: 'owner',
          avatarID: 'a',
          historyID: 'h',
          historyAfterID: null,
          name: 'one',
          mapSeed: 1,
          way: 'trade',
        },
        play,
        sent: { lastStoredID: 'open', planNumber: 0, newsAtMs: 10, news: null, endedBy: null },
        steps: [],
        records: [],
        notices: [],
      },
    ],
    kept: [],
    notices: [],
  };

  await store.writeSignIn(signIn);

  const links = Array.from({ length: 1200 }, (_, index) => ({
    kind: 'step' as const,
    step: {
      id: `step-${index}`,
      openEntryID: 'open',
      previousID: index === 0 ? 'open' : `step-${index - 1}`,
      atMs: index,
      result: 'ok',
    },
  }));

  for (const from of [0, 400, 800]) {
    const page = links.slice(from, from + 400);

    const saved = await readSaved(store);

    await store.writeLinks(
      { avatarID: 'a', historyID: 'h', lastLinkID: saved.play.lastLinkID },
      {
        links: page,
        nowMs: 30,
        play: { ...play, lastLinkID: page.at(-1)?.step.id ?? null },
        puts: [],
      },
    );
  }

  await writeStored(store, 'step-1198', 'landed');

  const before = await readSaved(store);

  return {
    store,
    before,
    stored: { ...before, play: { ...before.play, lastLinkID: 'step-1198' } },
    unsentLink: links.at(-1),
  };
}

async function readSaved(store: PlayStore) {
  const avatar = await store.readAvatar('a');

  if (!avatar) {
    throw new Error('missing avatar');
  }

  return avatar;
}

function writeStored(store: PlayStore, lastStoredID: string, kind: 'landed' | 'resend') {
  return store.writeReply({
    avatarID: 'a',
    historyID: 'h',
    nowMs: 50,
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
      outcome: { kind },
    },
  });
}
