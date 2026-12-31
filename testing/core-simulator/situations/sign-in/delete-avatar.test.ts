import { expect, test } from 'bun:test';
import { until, withDevice } from '../../with-device';
import { deliverLinks } from '../links/deliver-links';
import { pickEntry } from '../links/pick-entry';
import { playOffline } from '../play-offline';
import { waitTurns } from '../wait-turns';
import { deleteAvatar } from './delete-avatar';
import { goOnline } from './go-online';

test('it takes no play for a deleted avatar from a device that still held it', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight']);

    await deleteAvatar(world);

    const late = await deliverLinks(world, links);
    const listed = await world.callGame((game) => game.listAvatars());

    expect(late.outcome).toStrictEqual({
      kind: 'history-ended',
      historyID: pickEntry(links, 0).historyID,
      reason: 'avatar-deleted',
    });

    expect(listed).toStrictEqual([]);
  });
});

test('it removes a deleted avatar from the device, and tells the player what was lost', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight']);

    await deleteAvatar(world);
    await goOnline(world, device);
    await until(() => world.told.length > 0);

    const saved = await world.store.readAvatar(world.id);

    expect(saved).toBeUndefined();

    expect(world.told).toStrictEqual([
      {
        id: pickEntry(links, 0).historyID,
        accountID: 'simulator',
        avatarID: world.id,
        reason: 'avatar-deleted',
        lost: { fights: 1, playedMs: pickEntry(links, 3).playedMs },
      },
    ]);
  });
});

test('it pays nothing for a fight whose avatar was deleted while it was checked', async () => {
  const checked = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();

  await withDevice(
    {
      async replay(_fight, run) {
        checked.resolve();

        await gate.promise;

        return run();
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      await deliverLinks(world, links);
      await checked.promise;
      await deleteAvatar(world);

      gate.resolve();

      await waitTurns();

      expect(world.settlements).toStrictEqual([]);
      expect(world.batches).toStrictEqual([]);
    },
  );
});
