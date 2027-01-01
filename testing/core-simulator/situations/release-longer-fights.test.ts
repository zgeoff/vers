import { expect, test } from 'bun:test';
import { buildGoldContent } from '@vers/rules/fixtures';
import { fight, readSaved, required, start, turn, until, withDevice } from '../with-device';
import { deliverLinks } from './links/deliver-links';
import { pickEntry } from './links/pick-entry';
import { playOffline } from './play-offline';
import { releaseLongerFights } from './release-longer-fights';
import { waitForPay } from './wait-for-pay';

test('it ends and pays an open fight on its own rules after an update, and starts the next on the new ones', async () => {
  await withDevice({}, async (world, device) => {
    await device.startStage({ ...start, avatarID: world.id });
    await world.flush(device);

    const opened = await readSaved(world);

    await releaseLongerFights(world);

    await world.flush(device);

    const during = await readSaved(world);

    world.advance(60_000);

    await turn();

    await world.flush(device);

    await waitForPay(world, 1);
    await fight(world, device);

    const paid = await waitForPay(world, 2);
    const held = await world.read();

    const batches = world.deliveries.flatMap((delivery) => delivery.input.links);

    const versions = new Map(
      batches.flatMap((link) =>
        link.kind === 'entry' ? [[link.entry.id, [link.entry.role, link.entry.version]]] : [],
      ),
    );

    expect(required(during.play.openStage).entryID).toBe(required(opened.play.openStage).entryID);

    expect([...versions.values()]).toStrictEqual([
      ['opens', 1],
      ['closes', 1],
      ['opens', 2],
      ['closes', 2],
    ]);

    expect(paid.map((row) => row.xp)).toStrictEqual([45, 55]);
    expect(held.news.isHeld).toBe(false);
    expect(held.news.versions.map((version) => version.number)).toStrictEqual([2]);
    expect(world.told).toStrictEqual([]);
  });
});

// 57
test('it gives an open fight the drops of its own version after an update, and the next one the new drops', async () => {
  await withDevice({}, async (world, device) => {
    const content = buildGoldContent();

    const drops = content.drops.map((enemy) => ({
      ...enemy,
      gives: enemy.gives.map((drop) =>
        drop.kind === 'item' ? { ...drop, chance: 1_000_000 } : drop,
      ),
    }));

    await device.startStage({ ...start, avatarID: world.id });
    await world.flush(device);
    await world.releaseContent({ ...content, drops });
    await world.flush(device);

    world.advance(60_000);

    await turn();

    await world.flush(device);

    await waitForPay(world, 1);
    await fight(world, device);

    const paid = await waitForPay(world, 2);
    const held = await world.read();

    expect(paid.map((row) => row.items.length)).toStrictEqual([0, 4]);
    expect(held.news.isHeld).toBe(false);
  });
});

test('it ends and pays an open fight after an update on a device that lost its rules files', async () => {
  await withDevice({}, async (world, device) => {
    await device.startStage({ ...start, avatarID: world.id });
    await world.flush(device);

    await until(() => world.settlements.length === 1);

    await world.close();

    await releaseLongerFights(world);

    world.files.clear();

    await world.open();

    await until(async () => {
      world.advance(1000);

      const saved = await world.scan();

      return saved.length > 0;
    });

    const [paid] = await world.scan();

    expect(paid?.xp).toBe(45);
    expect(world.told).toStrictEqual([]);
  });
});

test('it takes the end of an open fight after its rules expire, and no new fight on them', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight', 'fight']);

    await deliverLinks(world, links.slice(0, 1));
    await until(() => world.settlements.length === 1);

    await world.close();

    await releaseLongerFights(world);

    world.advance(259_200_000);

    const next = await deliverLinks(world, links);
    const paid = await waitForPay(world, 1);

    expect(next.outcome).toStrictEqual({
      kind: 'never',
      fromID: pickEntry(links, 4).id,
      reason: 'version-expired',
    });

    expect(paid.map((row) => [row.entryID, row.xp])).toStrictEqual([[pickEntry(links, 3).id, 45]]);
  });
});
