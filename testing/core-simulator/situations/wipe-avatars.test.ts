import { expect, test } from 'bun:test';
import { fight, required, withDevice } from '../with-device';
import { waitForPay } from './wait-for-pay';
import { wipeAvatars } from './wipe-avatars';

test('it keeps the account and the avatar through a wipe, tells the player once, and pays a new fight', async () => {
  await withDevice({}, async (world, device) => {
    await fight(world, device);
    await waitForPay(world, 1);

    const before = await world.callGame((client) => client.listAvatars());

    await wipeAvatars(world);

    const after = await world.callGame((client) => client.listAvatars());
    const reopened = await world.open();
    const chosen = await reopened.chooseAvatar(world.id);

    await fight(world, reopened);

    const paid = await waitForPay(world, 1);

    const [played] = before;

    expect(after).toStrictEqual([{ ...required(played), level: 1, xp: 0 }]);
    expect(chosen).toStrictEqual({ kind: 'chosen' });
    expect(world.told.map((notice) => notice.reason)).toStrictEqual(['game-changed']);
    expect(paid.map((row) => row.xp)).toStrictEqual([45]);
  });
});
