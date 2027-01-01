import { expect, test } from 'bun:test';
import { waitForPay } from './situations/wait-for-pay';
import { fight, start, withDevice } from './with-device';

test('it starts a stopped service once when two steps meet it', async () => {
  await withDevice({}, async (world, device) => {
    await world.killService('game', 1);

    // the first save of this fight stops the game
    await device.startStage({ ...start, avatarID: world.id });
    await device.askForNews();

    const recovered = await Promise.all([world.recover(), world.recover()]);
    const goods = await world.goods();

    expect(recovered).toStrictEqual([true, true]);
    expect(world.restarts).toStrictEqual(['game']);
    expect(goods.gear).toStrictEqual([]);
  });
});

test('it goes on when the answer about the map comes too late, and asks again', async () => {
  const gate = Promise.withResolvers<void>();
  const held = Promise.withResolvers<void>();
  let reveals = 0;
  let isArmed = false;

  await withDevice(
    {
      async beforeCall(call) {
        if (call === 'revealNodes') {
          reveals++;

          if (isArmed) {
            isArmed = false;

            held.resolve();

            await gate.promise;
          }
        }
      },
    },
    async (world, device) => {
      await fight(world, device);
      await waitForPay(world, 1);

      isArmed = true;

      // the pay can reveal more of the map, so the device asks
      const asked = device.askForNews();

      await held.promise;

      const before = reveals;

      // a device waits 15 seconds for an answer
      world.advance(15_000);
      gate.resolve();

      await asked;

      await world.flush(device);

      expect(reveals).toBeGreaterThan(before);
    },
  );
});
