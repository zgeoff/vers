import { expect, mock, test } from 'bun:test';
import type { GameClient } from '@vers/device';
import invariant from 'tiny-invariant';
import { createLocalPlay } from './create-local-play';

type LocalPlayParts = Parameters<typeof createLocalPlay>[0];

type Features = ReturnType<LocalPlayParts['workers']['findFeatures']>;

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
    renameAvatar: refuse,
    deleteAvatar: refuse,
    createSignInNumber: refuse,
    takeDevice: refuse,
    leaveDevice: refuse,
  };

  const asked: Array<string> = [];
  const worker: { features: Features } = { features: null };

  const play = createLocalPlay({
    clock: { now: () => 1000, schedule: () => () => {} },
    random: (size) => new Uint8Array(size).fill(7),
    workers: {
      accountID: 'saved-account',
      game,
      findFeatures: () => worker.features,
      save: {
        readFeatures: () => {
          asked.push('features');

          return Promise.resolve(new Uint8Array([1]));
        },
        makeCopy: (features) => {
          asked.push('game');

          return Promise.resolve(new Blob([`game with features ${features.join(',')}`]));
        },
        loadSave: () => Promise.resolve({ kind: 'loaded' }),
      },
    },
    openPage: () => ({
      calls: {
        sendAll: () => {
          asked.push('send');

          return Promise.resolve({ kind: 'sent' });
        },
      },
    }),
  });

  return { play, asked, worker };
}

test('it answers the calls of the screens for the account of the save', async () => {
  const ctx = setupTest();

  const listed = await ctx.play.server.listAvatars({ accountID: 'saved-account' });

  expect(listed).toStrictEqual({ kind: 'answered', value: [] });
});

test('it gives no answer for a feature while no worker of the features is open', async () => {
  const ctx = setupTest();

  const called = await ctx.play.server.callFeature({
    accountID: 'saved-account',
    input: { avatarID: 'heron', feature: 'shop', name: 'listOffers', input: null },
  });

  expect(called).toStrictEqual({ kind: 'no-answer' });
});

test('it asks the worker of the features that is open at the time of the call', async () => {
  const ctx = setupTest();

  ctx.worker.features = {
    call: (sent) =>
      Promise.resolve({ kind: 'answered', value: { kind: 'answered', answer: sent.name } }),
  };

  const called = await ctx.play.server.callFeature({
    accountID: 'saved-account',
    input: { avatarID: 'heron', feature: 'shop', name: 'listOffers', input: null },
  });

  expect(called).toStrictEqual({
    kind: 'answered',
    value: { kind: 'answered', answer: 'listOffers' },
  });
});

test('it sends the fights of the device before it copies the save', async () => {
  const ctx = setupTest();

  const answer = await ctx.play.save.download();

  invariant(answer.kind === 'ready');

  // two blobs count as equal in Bun whatever they hold
  const text = await answer.file.text();

  expect(text).toBe('game with features 1');
  expect(ctx.asked).toStrictEqual(['send', 'features', 'game']);
});
