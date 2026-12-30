import { expect, test } from 'bun:test';
import type { DeliverInput } from '@vers/play/contract';
import { readSaved, required, start, until, withDevice } from '../with-device';
import { deliverLinks } from './deliver-links';
import { pickEntry } from './pick-entry';
import { playOffline } from './play-offline';
import { waitForPay } from './wait-for-pay';

test('it sends a long time away in requests under the limits, and keeps what landed', async () => {
  const sent: Array<DeliverInput> = [];
  let isBroken = false;

  await withDevice(
    {
      deliver(input, send) {
        if (input.links.length === 0) {
          return send();
        }

        sent.push(input);

        const lost = isBroken && input.afterID !== null;

        return lost ? Promise.resolve({ kind: 'no-answer' }) : send();
      },
    },
    async (world, device) => {
      await playOffline(
        world,
        device,
        Array.from({ length: 80 }, () => 'fight' as const),
      );

      const played = await readSaved(world);

      sent.length = 0;
      isBroken = true;

      world.connect(true);

      const cut = await device.sendAll();
      const between = await world.read();
      const kept = await world.store.readUnsent(world.id);

      const [first, second] = sent;

      isBroken = false;

      const whole = await device.sendAll();
      const landed = await world.read();
      const unsent = await world.store.readUnsent(world.id);

      const sizes = sent.map((input) => new TextEncoder().encode(JSON.stringify(input)).length);

      expect(cut).toStrictEqual({ kind: 'no-answer' });
      expect(between.lastStoredID).toBe(required(second).afterID);
      expect(kept).toStrictEqual([...required(second).links]);
      expect(whole).toStrictEqual({ kind: 'sent' });
      expect(landed.lastStoredID).toBe(played.play.lastLinkID);
      expect(unsent).toStrictEqual([]);
      expect(required(first).links.length + required(second).links.length).toBe(400);
      expect(Math.max(...sizes)).toBeWithin(200_000, 262_145);
    },
  );
});

test('it drops the steps of a paid fight, and keeps its entries and the steps of an open one', async () => {
  const gate = Promise.withResolvers<void>();
  const checked: Array<string> = [];

  await withDevice(
    {
      async replay(fight, run) {
        checked.push(fight.entry.role);

        if (checked.length === 2) {
          await gate.promise;
        }

        return run();
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight', 'fight']);

      // the second fight is open, with two of its steps
      await deliverLinks(world, links.slice(0, 8));
      await until(() => checked.length === 2);

      const before = await world.read();

      gate.resolve();

      await until(async () => {
        const latest = await world.read();

        return latest.news.settledID === pickEntry(links, 5).id;
      });

      const after = await world.read();
      const step = await deliverLinks(world, links.slice(0, 2));
      const entry = await deliverLinks(world, links.slice(0, 5));
      const rest = await deliverLinks(world, links.slice(8), after.lastStoredID);
      const paid = await waitForPay(world, 2);

      expect(required(before.openStage).steps).toHaveLength(2);
      expect(after.openStage).toStrictEqual(before.openStage);
      expect(step.outcome).toStrictEqual({ kind: 'resend' });
      expect(entry.outcome).toStrictEqual({ kind: 'landed' });
      expect(rest.outcome).toStrictEqual({ kind: 'landed' });

      expect(paid.map((row) => row.entryID)).toStrictEqual(
        [4, 9].map((place) => pickEntry(links, place).id),
      );
    },
  );
});

test('it keeps what a player saw of a node after the key root is replaced', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight']);

    await deliverLinks(world, links);
    await waitForPay(world, 1);

    const seen = await world.reveal(['1_0']);

    await world.replaceKeyRoot();

    const again = await world.reveal(['1_0']);

    world.connect(true);

    await device.askForNews();

    const run = { ...start.run, nodeID: '1_0' };

    const started = await device.startStage({ ...start, run, avatarID: world.id });

    world.advance(8000);

    const sent = await device.sendAll();
    const paid = await waitForPay(world, 2);
    const opened = await world.read();

    expect(seen).toHaveLength(1);
    expect(again).toStrictEqual(seen);
    expect(started).toStrictEqual({ kind: 'written' });
    expect(sent).toStrictEqual({ kind: 'sent' });
    expect(paid).toHaveLength(2);
    expect(opened.news.isHeld).toBe(false);
  });
});

test('it answers every call when two avatars deliver, settle and read at once', async () => {
  await withDevice({ fightsAtOnce: 2 }, async (world, device) => {
    const secondID = await world.createSecondAvatar();

    await device.chooseAvatar(secondID);

    // leaving stops the repeat, so the device can change avatar
    const second = await playOffline(world, device, ['fight', 'leave'], secondID);

    await device.chooseAvatar(world.id);

    const links = await playOffline(world, device, ['fight', 'fight']);

    const deliveries = Promise.all([
      deliverLinks(world, links),
      deliverLinks(world, second, null, secondID),
      deliverLinks(world, links),
      deliverLinks(world, second.slice(0, 5), null, secondID),
    ]);

    const reads = Promise.all([world.scan(), world.goods(), world.reveal(['0_0']), world.read()]);

    const replies = await deliveries;

    await reads;
    await until(() => world.settlements.length === 8);

    expect(replies.map((reply) => reply.outcome.kind)).toStrictEqual(
      Array.from({ length: 4 }, () => 'landed'),
    );

    expect(world.settlements.map((row) => row.entryID)).toIncludeSameMembers(
      [...links, ...second].flatMap((link) => (link.kind === 'entry' ? [link.entry.id] : [])),
    );
  });
});
