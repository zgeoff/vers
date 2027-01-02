import { expect, mock, test } from 'bun:test';
import type { DeliverInput } from '@vers/play/contract';
import { startWorld } from '../start-world';
import { loadEncounter, readSaved, required, start, until, withDevice } from '../with-device';
import { collectEntryIDs } from './links/collect-entry-ids';
import { deliverLinks } from './links/deliver-links';
import { pickEntry } from './links/pick-entry';
import { rebuildLinks } from './links/rebuild-links';
import { playOffline } from './play-offline';
import { waitForPay } from './wait-for-pay';

test('it goes on with the repeat once the server answers a device whose rules ran out in days away', async () => {
  await withDevice({}, async (world, first) => {
    await first.startStage({ ...start, avatarID: world.id });
    await world.flush(first);
    await world.close();

    world.connect(false);
    world.advance(4 * 86_400_000);

    const device = await world.open();

    await until(() => {
      world.advance(1000);

      const doing = device.readStatus().doing;

      return doing.kind === 'stopped' && doing.reason === 'update-needed';
    });

    const stopped = await readSaved(world);

    world.connect(true);

    await until(async () => {
      world.advance(1000);

      const saved = await readSaved(world);

      return saved.play.tipEntryID !== stopped.play.tipEntryID;
    });

    expect(device.readStatus().doing.kind).not.toBe('stopped');
  });
});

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
      expect(required(first).links.length + required(second).links.length).toBe(320);
      expect(Math.max(...sizes)).toBeWithin(200_000, 262_145);
    },
  );
});

// 19
test('it fills one request with a long time away, up to its limit', async () => {
  const sent: Array<DeliverInput> = [];

  await withDevice(
    {
      deliver(input, send) {
        if (input.links.length === 0) {
          return send();
        }

        sent.push(input);

        return Promise.resolve({ kind: 'no-answer' });
      },
    },
    async (world, device) => {
      await playOffline(
        world,
        device,
        Array.from({ length: 80 }, () => 'fight' as const),
      );

      sent.length = 0;

      world.connect(true);

      await device.sendAll();

      const size = new TextEncoder().encode(JSON.stringify(required(sent[0]))).length;

      // no link here is over 4,000 bytes, so one more would pass the limit
      expect(size).toBeWithin(258_145, 262_145);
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
      await deliverLinks(world, links.slice(0, 7));
      await until(() => checked.length === 2);

      const before = await world.read();

      gate.resolve();

      await until(async () => {
        const latest = await world.read();

        return latest.news.settledID === pickEntry(links, 4).id;
      });

      const after = await world.read();
      const step = await deliverLinks(world, links.slice(0, 2));
      const entry = await deliverLinks(world, links.slice(0, 4));
      const rest = await deliverLinks(world, links.slice(7), after.lastStoredID);
      const paid = await waitForPay(world, 2);

      expect(required(before.openStage).steps).toHaveLength(2);
      expect(after.openStage).toStrictEqual(before.openStage);
      expect(step.outcome).toStrictEqual({ kind: 'resend' });
      expect(entry.outcome).toStrictEqual({ kind: 'landed' });
      expect(rest.outcome).toStrictEqual({ kind: 'landed' });

      expect(paid.map((row) => row.entryID)).toStrictEqual(
        [3, 7].map((place) => pickEntry(links, place).id),
      );
    },
  );
});

test("it takes play from two avatars only up to their account's time, and the rest once it passes", async () => {
  await withDevice({}, async (world, device) => {
    const secondID = await world.createSecondAvatar();

    await device.chooseAvatar(secondID);

    const second = await playOffline(world, device, ['fight', 'leave'], { avatarID: secondID });

    await device.chooseAvatar(world.id);

    const links = await playOffline(world, device, ['fight']);

    // each opening claims 50 seconds, and the account has a minute and the 16 seconds played
    const long = rebuildLinks(links, (entry) =>
      entry.role === 'opens' ? { ...entry, playedMs: 50_000 } : entry,
    );

    const claimed = rebuildLinks(second.slice(0, 4), (entry) =>
      entry.role === 'opens' ? { ...entry, playedMs: 50_000 } : entry,
    );

    const deliverBoth = () =>
      Promise.all([deliverLinks(world, long), deliverLinks(world, claimed, null, secondID)]);

    const early = await deliverBoth();

    world.advance(30_000);

    const late = await deliverBoth();

    expect(early.map((reply) => reply.outcome)).toIncludeSameMembers([
      { kind: 'landed' },
      { kind: 'wait', reason: 'not-enough-time', retryAfterMs: expect.any(Number) },
    ]);

    expect(early.map((reply) => reply.lastStoredID)).toIncludeAllMembers([null]);

    expect(late.map((reply) => [reply.lastStoredID, reply.outcome])).toStrictEqual([
      [pickEntry(long, 3).id, { kind: 'landed' }],
      [pickEntry(claimed, 3).id, { kind: 'landed' }],
    ]);
  });
});

test('it plays one day of two days away, and the game takes all of it', async () => {
  await withDevice({ load: (load) => loadEncounter(load, true) }, async (world, device) => {
    world.connect(false);

    await device.setAfterDefeat('retry');
    await device.startStage({ ...start, avatarID: world.id });

    world.advance(2 * 86_400_000);

    await device.sendAll();

    const saved = await readSaved(world);
    const away = await world.store.readAccount(saved.identity.accountID);

    world.connect(true);

    const sent = await device.sendAll();
    const landed = await world.read();
    const again = await device.sendAll();
    const same = await world.read();

    const landedMs = world.deliveries
      .flatMap((delivery) => delivery.input.links)
      .reduce((sum, link) => sum + (link.kind === 'entry' ? link.entry.playedMs : 0), 0);

    // the last fight could run for 30 minutes after its cost of five seconds
    expect(away?.undeliveredMs).toBeWithin(84_595_000, 86_400_001);
    expect(saved.play.openStage).toBeNull();
    expect(saved.play.plan?.repeats).toStrictEqual(start.run);
    expect(sent).toStrictEqual({ kind: 'sent' });
    expect(world.replies.map((reply) => reply.outcome.kind)).not.toContain('wait');
    expect(landed.news.timeLeftMs).toBe(86_400_000 - landedMs);
    expect(again).toStrictEqual({ kind: 'sent' });
    expect(same.lastStoredID).toBe(landed.lastStoredID);
    expect(same.news.timeLeftMs).toBe(landed.news.timeLeftMs);
  });
});

test('it sends a long time away in one go when the first reply takes a second', async () => {
  const passTime = mock<() => void>();

  await withDevice(
    {
      load: (load) => loadEncounter(load, true),
      async deliver(_input, send) {
        const reply = await send();

        passTime();

        return reply;
      },
    },
    async (world, device) => {
      world.connect(false);

      await device.setAfterDefeat('retry');
      await device.startStage({ ...start, avatarID: world.id });

      world.advance(2 * 86_400_000);

      await device.sendAll();

      passTime.mockImplementationOnce(() => {
        world.advance(1000);
      });

      world.connect(true);

      const sent = await device.sendAll();
      const landed = await world.read();
      const again = await device.sendAll();
      const same = await world.read();

      expect(sent).toStrictEqual({ kind: 'sent' });
      expect(again).toStrictEqual({ kind: 'sent' });
      expect(same.lastStoredID).toBe(landed.lastStoredID);
      expect(same.news.timeLeftMs).toBe(landed.news.timeLeftMs);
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

// 30
test('it reveals one node to two calls at once, and pays a fight there', async () => {
  const world = await startWorld();

  try {
    // no device has opened the map, so neither call finds the node revealed
    const [first, second] = await Promise.all([world.reveal(['1_0']), world.reveal(['1_0'])]);
    const device = await world.open();

    await device.chooseAvatar(world.id);

    const links = await playOffline(world, device, ['fight', 'fight'], { nodeIDs: ['0_0', '1_0'] });

    await deliverLinks(world, links);

    const paid = await waitForPay(world, 2);
    const opened = await world.read();

    expect(first).toStrictEqual([
      {
        kind: 'revealed-node',
        id: '1_0',
        seed: expect.any(String),
        contentsRoll: expect.any(Number),
      },
    ]);

    expect(second).toStrictEqual(first);
    expect(paid.map((row) => row.xp)).toStrictEqual([45, 45]);
    expect(opened.news.isHeld).toBe(false);
  } finally {
    await world.stop();
  }
});

test('it answers every call when two avatars deliver, settle and read at once', async () => {
  const gate = Promise.withResolvers<void>();
  const checked: Array<string> = [];

  await withDevice(
    {
      fightsAtOnce: 2,
      async replay(fight, run) {
        checked.push(fight.entry.id);

        await gate.promise;

        return run();
      },
    },
    async (world, device) => {
      const secondID = await world.createSecondAvatar();

      await device.chooseAvatar(secondID);

      // leaving stops the repeat, so the device can change avatar
      const second = await playOffline(world, device, ['fight', 'leave'], { avatarID: secondID });

      await device.chooseAvatar(world.id);

      const links = await playOffline(world, device, ['fight', 'fight']);

      await deliverLinks(world, links.slice(0, 1));
      await deliverLinks(world, second.slice(0, 1), null, secondID);
      await until(() => checked.length === 2);

      // each call answers while both avatars have a check in flight
      const [first, other, again, part] = await Promise.all([
        deliverLinks(world, links),
        deliverLinks(world, second, null, secondID),
        deliverLinks(world, links),
        deliverLinks(world, second.slice(0, 4), null, secondID),
        world.scan(),
        world.goods(),
        world.reveal(['0_0']),
        world.read(),
      ]);

      const early = world.settlements.length;

      gate.resolve();

      await until(() => world.settlements.length === 8);

      const settledIDs = world.settlements.map((row) => row.entryID);
      const ids = collectEntryIDs(links);
      const secondIDs = collectEntryIDs(second);

      expect([first, other, again, part].map((reply) => reply.outcome.kind)).toStrictEqual([
        'landed',
        'landed',
        'landed',
        'landed',
      ]);

      expect(early).toBe(0);
      expect(checked.slice(0, 2)).toStrictEqual([pickEntry(links, 0).id, pickEntry(second, 0).id]);

      // each avatar's play settles in its own order
      expect(settledIDs.filter((id) => ids.includes(id))).toStrictEqual(ids);
      expect(settledIDs.filter((id) => secondIDs.includes(id))).toStrictEqual(secondIDs);
    },
  );
});
