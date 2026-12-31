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

    expect(late).toStrictEqual({
      outcome: {
        kind: 'history-ended',
        historyID: pickEntry(links, 0).historyID,
        reason: 'avatar-deleted',
      },
      lastStoredID: null,
      planNumber: 0,
      news: {
        settledID: null,
        versions: expect.any(Array),
        timeLeftMs: 68_000,
        marks: [],
        isHeld: false,
        askAgainMs: null,
      },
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
  const checked = Promise.withResolvers<string>();
  const gate = Promise.withResolvers<void>();

  await withDevice(
    {
      // the proof is made by then, and only its way back waits
      async beforeCloseReply(service, _id, kind) {
        if (service === 'replay') {
          checked.resolve(kind);

          await gate.promise;
        }
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      await deliverLinks(world, links);

      const verdict = await checked.promise;

      const settled = [...world.settlements];

      await deleteAvatar(world);

      gate.resolve();

      await waitTurns();

      expect({
        verdict,
        settlements: world.settlements,
        batches: world.batches,
      }).toStrictEqual({ verdict: 'proved', settlements: settled, batches: [] });
    },
  );
});
