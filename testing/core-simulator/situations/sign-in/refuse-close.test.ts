import { expect, test } from 'bun:test';
import type { World } from '../../start-world';
import { required, withDevice } from '../../with-device';
import { pickEntry } from '../links/pick-entry';
import { playOffline } from '../play-offline';
import { waitForPay } from '../wait-for-pay';
import { waitTurns } from '../wait-turns';
import { goOnline } from './go-online';
import { refuseClose } from './refuse-close';

test('it starts over a fight whose ending the game refused, tells what was lost, and pays it once', async () => {
  const refusing: Array<World> = [];

  await withDevice(
    {
      deliver(input, send) {
        const world = refusing.pop();

        return world ? refuseClose(world, input, send) : send();
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight', 'fight']);

      refusing.push(world);

      await goOnline(world, device);

      world.advance(8000);

      await waitTurns();
      await goOnline(world, device);

      const paid = await waitForPay(world, 1);

      await waitTurns();

      const settled = await world.scan();

      expect(world.told).toStrictEqual([
        {
          id: pickEntry(links, 4).id,
          accountID: 'simulator',
          avatarID: world.id,
          reason: 'malformed',
          lost: {
            fights: 2,
            playedMs: pickEntry(links, 4).playedMs + pickEntry(links, 9).playedMs,
          },
        },
      ]);

      expect(paid.map((row) => row.xp)).toStrictEqual([45]);
      expect(settled).toStrictEqual(paid);

      expect(world.settlements.map((row) => row.entryID)).toStrictEqual([
        pickEntry(links, 0).id,
        required(paid[0]).entryID,
      ]);
    },
  );
});
