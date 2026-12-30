import { expect, test } from 'bun:test';
import { until, withDevice } from '../with-device';
import { deliverLinks } from './deliver-links';
import { pickEntry } from './pick-entry';
import { playOffline } from './play-offline';
import { waitForPay } from './wait-for-pay';
import { waitForRetry } from './wait-for-retry';
import { waitTurns } from './wait-turns';

test.each(['keys', 'replay'])(
  'it tries %s again after ten lost answers, and pays the fight once',
  async (service) => {
    let lost = 0;

    await withDevice(
      {
        async beforeCloseReply(peer) {
          if (peer === service && lost < 10) {
            lost++;

            await Promise.reject(new Error('the connection broke'));
          }
        },
      },
      async (world, device) => {
        const links = await playOffline(world, device, ['fight']);

        await deliverLinks(world, links);

        const waits: Array<number | null> = [];

        while (waits.length < 10 && !waits.includes(null)) {
          const wait = await waitForRetry(world);

          waits.push(wait);
        }

        expect(waits).toStrictEqual([
          10_000, 20_000, 40_000, 80_000, 160_000, 300_000, 300_000, 300_000, 300_000, 300_000,
        ]);

        const paid = await waitForPay(world, 1);
        const opened = await world.read();

        expect(paid.map((row) => row.entryID)).toStrictEqual([pickEntry(links, 4).id]);
        expect(opened.news.isHeld).toBe(false);
        expect(lost).toBe(10);
      },
    );
  },
);

test("it pays one avatar while another's check crashes, and tries the crashed one again", async () => {
  const checked: Array<string> = [];

  await withDevice(
    {
      replay(fight, run) {
        checked.push(fight.entry.id);

        return checked.length === 1 ? { kind: 'stopped', reason: 'crashed' } : run();
      },
    },
    async (world, device) => {
      const secondID = await world.createSecondAvatar();

      await device.chooseAvatar(secondID);

      const crashing = await playOffline(world, device, ['leave'], secondID);

      world.connect(true);

      await deliverLinks(world, crashing, null, secondID);

      await device.chooseAvatar(world.id);

      await until(() => checked.length === 1);

      const crashedAtMs = world.now();

      const links = await playOffline(world, device, ['fight']);

      await deliverLinks(world, links);

      const paid = await waitForPay(world, 1);

      expect(paid).toHaveLength(1);

      expect(checked).toStrictEqual([
        pickEntry(crashing, 0).id,
        pickEntry(links, 0).id,
        pickEntry(links, 4).id,
      ]);

      await waitForRetry(world);
      await until(() => checked.length === 5);

      expect(world.now()).toBe(crashedAtMs + 60_000);

      expect(checked.slice(3)).toStrictEqual([
        pickEntry(crashing, 0).id,
        pickEntry(crashing, 1).id,
      ]);
    },
  );
});

test('it pays one avatar while the check of another hangs, and gives up on it at 35 seconds', async () => {
  const hung = Promise.withResolvers<Response>();
  const checked: Array<string> = [];

  await withDevice(
    {
      fightsAtOnce: 2,
      hasDeadlines: true,
      replay(fight, run) {
        checked.push(fight.entry.id);

        return checked.length === 1 ? hung.promise : run();
      },
    },
    async (world, device) => {
      const secondID = await world.createSecondAvatar();

      await device.chooseAvatar(secondID);

      const hanging = await playOffline(world, device, ['leave'], secondID);

      await deliverLinks(world, hanging, null, secondID);
      await until(() => checked.length === 1);

      const sentAtMs = world.now();

      world.connect(true);

      await device.chooseAvatar(world.id);

      const links = await playOffline(world, device, ['fight']);

      await deliverLinks(world, links);

      const paid = await waitForPay(world, 1);

      expect(paid).toHaveLength(1);

      await world.passTime(sentAtMs + 34_999 - world.now());

      await waitTurns();

      expect(checked).toHaveLength(3);

      await world.passTime(1);

      await waitTurns();

      await world.passTime(9999);

      await waitTurns();

      expect(checked).toHaveLength(3);

      await world.passTime(1);

      await until(() => checked.length === 5);

      expect(checked.slice(3)).toStrictEqual([pickEntry(hanging, 0).id, pickEntry(hanging, 1).id]);
    },
  );
});

test('it takes a proof that comes back just before 35 seconds, and checks the fight once', async () => {
  const gate = Promise.withResolvers<void>();
  const checked: Array<string> = [];

  await withDevice(
    {
      hasDeadlines: true,
      async replay(fight, run) {
        checked.push(fight.entry.id);

        const proof = await run();

        if (fight.entry.role === 'closes') {
          await gate.promise;
        }

        return proof;
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      await deliverLinks(world, links);
      await until(() => checked.length === 2);

      await world.passTime(34_999);

      gate.resolve();

      const paid = await waitForPay(world, 1);

      expect(paid).toHaveLength(1);
      expect(checked).toStrictEqual([pickEntry(links, 0).id, pickEntry(links, 4).id]);
    },
  );
});

test('it pays a stored fight after the game restarts, with no more play sent', async () => {
  const lost = Promise.withResolvers<Response>();
  const checked: Array<string> = [];

  await withDevice(
    {
      replay(fight, run) {
        checked.push(fight.entry.id);

        return checked.length === 1 ? lost.promise : run();
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      await deliverLinks(world, links);
      await until(() => checked.length === 1);

      const sent = world.deliveries.length;

      await world.killService('game', 0);

      const paid = await waitForPay(world, 1);

      expect(paid.map((row) => row.entryID)).toStrictEqual([pickEntry(links, 4).id]);
      expect(world.restarts).toStrictEqual(['game']);
      expect(world.deliveries).toHaveLength(sent);

      expect(world.settlements.map((row) => row.entryID)).toStrictEqual([
        pickEntry(links, 0).id,
        pickEntry(links, 4).id,
      ]);
    },
  );
});
