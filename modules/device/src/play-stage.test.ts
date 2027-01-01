import { expect, test } from 'bun:test';
import * as rules from '@vers/rules';
import { buildGoldContent } from '@vers/rules/fixtures';
import { createMemoryPlayStore } from './create-memory-play-store';
import { playStage } from './play-stage';
import { createFrameFeed } from './play/create-frame-feed';
import { createStoreScenario } from './test-utils/create-store-scenario';
import type { PlayStore, SignInWrite } from './types';

async function setupTest() {
  const store = createMemoryPlayStore();
  const scenario = createStoreScenario(store);
  const from = { avatarID: 'a', historyID: 'a' };

  const version = {
    number: 1,
    contentVersion: 'one',
    fileHash: 'file',
    lowestAppNumber: 1,
    goodForMs: 1000,
  };

  const news = {
    settledID: null,
    isHeld: false,
    askAgainMs: null,
    marks: [],
    versions: [version],
    timeLeftMs: null,
  };

  const bases = scenario.signIn.bases.map((base): SignInWrite['bases'][number] => {
    const sent = { ...base.sent, news };

    return Object.assign(base, { sent });
  });

  await store.writeSignIn({ ...scenario.signIn, bases });
  await store.writePlaying('owner', 'a');
  await store.writeContent('one', buildGoldContent());
  await store.writeRight(from, { kind: 'ask', itemID: 'sword' });

  const [asked] = await store.readRights('a');

  const rightID = asked?.rightID ?? '';

  await store.writeRight(from, {
    kind: 'answer',
    fact: { kind: 'wear', id: 'sword', class: 'sword', lines: [], rightID },
  });

  return {
    store,

    // puts the sword on, with the store as the play sees it
    wear: async (seen: PlayStore) =>
      playStage({
        avatar: await scenario.read(),
        ports: {
          store: seen,
          rulesFiles: {
            prepare: () => Promise.resolve({ kind: 'ready' }),
            load: () => Promise.resolve({ kind: 'loaded', rules }),
          },
          screens: {
            publishFrame: () => {},
            publishFight: () => {},
            publishChange: () => {},
            publishStatus: () => {},
          },
          faults: { recordFault: () => {} },
        },
        frames: createFrameFeed({ publishFrame: () => {} }),
        stopped: new Promise(() => {}),
        clockSeenMs: 10,
        deviceID: 'one',
        signInNumber: 1,
        nowMs: 11,
        action: { avatarID: 'a', kind: 'wear', body: { slot: 'weapon', itemID: 'sword' } },
        current: () => true,
        onStage: () => {},
      }),

    // gives the sword back, as the news of an earlier change does
    giveBack: async () => {
      await store.writeRight(from, { kind: 'retire', rightID });
      await store.writeRight(from, { kind: 'return', rightID });
      await store.writeRight(from, { kind: 'finish', rightID });
    },
  };
}

test('it puts on an item that is ready', async () => {
  const ctx = await setupTest();
  const answer = await ctx.wear(ctx.store);
  const links = await ctx.store.readUnsent('a');

  expect(answer).toStrictEqual({ kind: 'written' });

  expect(links).toMatchObject([
    { kind: 'entry', entry: { kind: 'wear', body: { slot: 'weapon', itemID: 'sword' } } },
  ]);
});

test('it writes nothing when the item goes back to the game during the tap', async () => {
  const ctx = await setupTest();

  const answer = await ctx.wear({
    ...ctx.store,
    readFacts: async (avatarID, keys) => {
      const facts = await ctx.store.readFacts(avatarID, keys);

      await ctx.giveBack();

      return facts;
    },
  });

  const links = await ctx.store.readUnsent('a');

  expect(answer).toStrictEqual({ kind: 'moved' });
  expect(links).toStrictEqual([]);
});

test('it asks for a connection when the item went back before the tap', async () => {
  const ctx = await setupTest();

  await ctx.giveBack();

  const answer = await ctx.wear(ctx.store);

  expect(answer).toStrictEqual({ kind: 'refused', reason: 'needs-connection' });
});
