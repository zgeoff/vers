import { expect, test } from 'bun:test';
import { waitForPay } from './situations/wait-for-pay';
import { fight, withDevice } from './with-device';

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
