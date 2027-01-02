import { expect, mock, test } from 'bun:test';
import type { GameClient } from '@vers/device';
import { createLocalServer } from './create-local-server';

function setupTest() {
  const refuse = mock(() => Promise.resolve({ kind: 'not-found' } as const));

  const game: GameClient = {
    deliver: refuse,
    openAvatar: refuse,
    readRecords: refuse,
    revealNodes: refuse,
    readContent: refuse,
    readRulesFile: refuse,
    readRewards: refuse,
    readGoods: refuse,
    readNames: refuse,
    prepareGear: refuse,
    returnGear: refuse,
    createAvatar: refuse,
    listAvatars: () => Promise.resolve({ kind: 'answered', value: [] }),
    renameAvatar: () => Promise.resolve({ kind: 'answered', value: { kind: 'renamed' } }),
    deleteAvatar: refuse,
    createSignInNumber: refuse,
    takeDevice: refuse,
    leaveDevice: refuse,
  };

  return {
    server: createLocalServer({
      accountID: 'saved-account',
      game,
      callFeature: (sent) =>
        Promise.resolve({ kind: 'answered', value: { kind: 'answered', answer: sent.name } }),
      clock: { now: () => 1000 },
      random: (size) => new Uint8Array(size).fill(7),
    }),
  };
}

test('it answers the screens from the game and the features on this device', async () => {
  const ctx = setupTest();

  const listed = await ctx.server.listAvatars({ accountID: 'saved-account' });

  const renamed = await ctx.server.renameAvatar({
    accountID: 'saved-account',
    input: { avatarID: 'heron', name: 'Egret' },
  });

  const called = await ctx.server.callFeature({
    accountID: 'saved-account',
    input: { avatarID: 'heron', feature: 'shop', name: 'listOffers', input: null },
  });

  expect({ listed, renamed, called }).toStrictEqual({
    listed: { kind: 'answered', value: [] },
    renamed: { kind: 'answered', value: { kind: 'renamed' } },
    called: { kind: 'answered', value: { kind: 'answered', answer: 'listOffers' } },
  });
});

test('it gives a yes of its own that lasts five minutes, with no signer', async () => {
  const ctx = setupTest();

  const yes = await ctx.server.signYes({
    accountID: 'saved-account',
    input: { by: 'heron', feature: 'shop', key: 'sale-1', moves: [] },
  });

  expect(yes).toStrictEqual({
    kind: 'answered',
    value: { by: 'heron', untilMs: 301_000, signature: '07'.repeat(16) },
  });
});

test('it refuses a screen that still shows another account', async () => {
  const ctx = setupTest();

  const listed = await ctx.server.listAvatars({ accountID: 'another-account' });

  expect(listed).toStrictEqual({ kind: 'session-expired' });
});
