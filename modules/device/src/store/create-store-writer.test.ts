import { expect, test } from 'bun:test';
import { createDeviceWriter } from '../create-device-writer';
import { createWriter } from '../create-memory-play-store';
import { createStoreScenario } from '../test-utils/create-store-scenario';
import type { PlayStorage } from '../types';
import { createMemoryStorage } from './create-memory-storage';
import { createPlayStore } from './create-play-store';

test('it drops a claim that is still saving when its device writer stops', async () => {
  const storage = createMemoryStorage();
  const ctx = createStoreScenario(createPlayStore(storage));

  await ctx.store.writeSignIn(ctx.signIn);

  const held = Promise.withResolvers<void>();

  const slow: PlayStorage = {
    read: storage.read,
    change: async (step, canCommit) => {
      await held.promise;

      return storage.change(step, canCommit);
    },
  };

  const session = { accountID: 'owner', deviceID: 'one', isCurrent: () => true };
  const stopped = createDeviceWriter(createPlayStore(slow), session, () => 11);

  stopped.stop();

  const newer = createWriter(createPlayStore(storage), 'owner');

  await newer.writePlaying('owner', 'a');

  held.resolve();

  const late = await stopped.store.writePlaying('owner', 'b');
  const next = await newer.writePlaying('owner', 'a');

  expect([late.kind, next.kind]).toStrictEqual(['moved', 'saved']);
});

test('it saves nothing when a newer writer binds during the last ownership check', async () => {
  const ctx = createStoreScenario(createPlayStore(createMemoryStorage()));

  await ctx.store.writeSignIn(ctx.signIn);

  const checks = { replaces: false };

  const old = createWriter(ctx.store, 'owner', () => {
    if (checks.replaces) {
      createWriter(ctx.store, 'owner');
    }

    return true;
  });

  await old.writePlaying('owner', 'a');

  checks.replaces = true;

  const late = await old.writePlaying('owner', 'b');
  const account = await ctx.store.readAccount('owner');

  expect([late.kind, account?.playingAvatarID]).toStrictEqual(['moved', 'a']);
});
