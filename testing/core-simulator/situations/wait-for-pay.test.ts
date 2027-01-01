import { expect, test } from 'bun:test';
import { until, withDevice } from '../with-device';
import { createWatchedReply } from './create-watched-reply';
import { deliverLinks } from './links/deliver-links';
import { pickEntry } from './links/pick-entry';
import { playOffline } from './play-offline';
import { readUntilPaid } from './read-until-paid';
import { waitForPay } from './wait-for-pay';
import { waitTurns } from './wait-turns';

test('it pays no later fight while the check of the first one is blocked', async () => {
  const gate = Promise.withResolvers<void>();
  const blocked = Promise.withResolvers<void>();
  const checked: Array<string> = [];
  let firstCloseID: string | undefined;

  await withDevice(
    {
      async replay(fight, run) {
        checked.push(fight.entry.id);

        if (fight.entry.id === firstCloseID) {
          blocked.resolve();

          await gate.promise;
        }

        return run();
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight', 'leave', 'fight'], {
        nodeIDs: ['0_0', '1_0', '0_1'],
      });

      const entries = links.flatMap((link) => (link.kind === 'entry' ? [link.entry.id] : []));

      firstCloseID = pickEntry(links, 3).id;

      const before = await world.goods();
      const reply = await deliverLinks(world, links);

      await Promise.race([blocked.promise, waitForPay(world, 1)]);

      await waitTurns();

      const early = [...checked];

      const unpaid = await world.scan();
      const during = await world.goods();

      gate.resolve();

      const paid = await waitForPay(world, 3);

      expect(reply.outcome).toStrictEqual({ kind: 'landed' });
      expect(early).toStrictEqual(entries.slice(0, 2));
      expect(unpaid).toStrictEqual([]);
      expect(during).toStrictEqual(before);
      expect(checked).toStrictEqual(entries);
      expect(world.settlements.map((row) => row.entryID)).toStrictEqual(entries);

      // leaving at once gains nothing, and its empty mint still takes its place in the order
      expect(paid).toStrictEqual([
        {
          entryID: pickEntry(links, 3).id,
          xp: 45,
          items: expect.any(Array),
          counts: expect.any(Array),
        },
        { entryID: pickEntry(links, 5).id, xp: 0, items: [], counts: [] },
        {
          entryID: pickEntry(links, 9).id,
          xp: 45,
          items: expect.any(Array),
          counts: expect.any(Array),
        },
      ]);
    },
  );
});

test('it checks a fight that paid nothing once, even after the game restarts', async () => {
  const checked: Array<string> = [];

  await withDevice(
    {
      replay(fight, run) {
        checked.push(fight.entry.id);

        return run();
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight', 'leave']);

      const entries = links.flatMap((link) => (link.kind === 'entry' ? [link.entry.id] : []));

      await deliverLinks(world, links);

      const paid = await waitForPay(world, 2);
      const goods = await world.goods();

      await world.killService('game', 0);

      const after = await world.goods();

      await waitTurns();

      const again = await world.scan();

      expect(checked).toStrictEqual(entries);
      expect(paid.map((row) => row.xp)).toStrictEqual([45, 0]);
      expect(again).toStrictEqual(paid);
      expect(after).toStrictEqual(goods);
      expect(world.restarts).toStrictEqual(['game']);
    },
  );
});

test('it pays a fight once when its proof comes back after later play has landed', async () => {
  const proofs = new Map<string, Response>();

  const checked: Array<string> = [];
  const first = Promise.withResolvers<void>();
  const later = Promise.withResolvers<void>();
  let isHeldRead = false;
  let unread = 0;

  const watch = (reply: Response, onRead = () => {}) => {
    unread += 1;

    return createWatchedReply(reply, () => {
      unread -= 1;

      onRead();
    });
  };

  await withDevice(
    {
      fightsAtOnce: 2,
      async replay(fight, run) {
        checked.push(fight.entry.id);

        const known = proofs.get(fight.entry.id);

        // a second check of the same fight overtakes the first one
        if (known) {
          return watch(known.clone());
        }

        if (proofs.size === 2) {
          await later.promise;
        }

        const proof = await run();

        proofs.set(fight.entry.id, proof.clone());

        if (proofs.size === 2) {
          await first.promise;

          return watch(proof, () => {
            isHeldRead = true;
          });
        }

        return watch(proof);
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight', 'fight']);

      const entries = [0, 3, 4, 7].map((place) => pickEntry(links, place).id);

      await deliverLinks(world, links.slice(0, 4));
      await until(() => proofs.size === 2);
      await deliverLinks(world, links.slice(4), pickEntry(links, 3).id);
      await waitTurns();

      first.resolve();

      // the game acts on a proof only once it has read it, and a busy host reads it late
      await until(() => isHeldRead && unread === 0 && checked.includes(pickEntry(links, 4).id));
      await waitTurns();

      const early = world.settlements.map((row) => row.entryID);

      later.resolve();

      expect(early).toStrictEqual(entries.slice(0, 2));

      const paid = await waitForPay(world, 2);

      expect(checked).toStrictEqual(entries);
      expect(world.settlements.map((row) => row.entryID)).toStrictEqual(entries);
      expect(paid.map((row) => row.xp)).toStrictEqual([45, 45]);
    },
  );
});

test('it shows a fight as all paid or not paid at all while it settles', async () => {
  const gate = Promise.withResolvers<void>();
  let heldID = '';
  let proved = false;

  await withDevice(
    {
      async replay(fight, run) {
        const proof = await run();

        if (fight.entry.id === heldID) {
          proved = true;

          await gate.promise;
        }

        return proof;
      },
    },
    async (world, device) => {
      // the first fight drops nothing, and the second one drops two claws
      const links = await playOffline(world, device, ['fight', 'fight']);

      const firstID = pickEntry(links, 3).id;
      const tip = pickEntry(links, 7).id;

      heldID = tip;

      await deliverLinks(world, links.slice(0, 4));

      const paidBefore = await waitForPay(world, 1);
      const before = await world.goods();

      await deliverLinks(world, links.slice(4), firstID);
      await until(() => proved);

      const pending = await world.read();
      const answers = await readUntilPaid(world, tip, gate.resolve);
      const after = await world.goods();
      const settled = await world.read();

      const second = {
        entryID: tip,
        xp: 45,
        items: [],
        counts: [{ name: 'wolf-claw', amount: 2 }],
      };

      expect(pending.lastStoredID).toBe(tip);
      expect(pending.news.settledID).toBe(pickEntry(links, 4).id);

      expect(answers).toStrictEqual({
        goods: [before, after],
        rewards: [paidBefore, [...paidBefore, second]],
        rewardsAfterGoods: answers.rewards.at(-1),
        goodsAfterRewards: after,
      });

      expect(settled.news.settledID).toBe(tip);
      expect(settled.core).toStrictEqual(pending.core);
    },
  );
});
