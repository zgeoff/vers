import { expect, test } from 'bun:test';
import { until, withDevice } from '../../with-device';
import { deliverLinks } from '../links/deliver-links';
import { pickEntry } from '../links/pick-entry';
import { rebuildLinks } from '../links/rebuild-links';
import { playOffline } from '../play-offline';
import { waitForPay } from '../wait-for-pay';
import { waitTurns } from '../wait-turns';
import { signInAs } from './sign-in-as';

test('it gives the account to the last of three sign-ins when the second claims after it', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight']);
    const phone = await world.callGame((client) => client.createSignInNumber());
    const tablet = await world.callGame((client) => client.createSignInNumber());

    const claim = (deviceID: string, signInNumber: number) =>
      world.callGame((client) => client.takeDevice({ deviceID, signInNumber, histories: [] }));

    const taken = await claim('tablet', tablet.signInNumber);
    const late = await claim('phone', phone.signInNumber);
    const repeated = await claim('tablet', tablet.signInNumber);
    const laptop = await deliverLinks(world, links);

    const open = (deviceID: string) =>
      world.callGame((client) =>
        client.openAvatar({ avatarID: world.id, deviceID, unsentIDs: [] }),
      );

    const opened = await open('tablet');
    const refused = await open('phone');

    expect(taken).toStrictEqual({ kind: 'taken', timeLeftMs: 68_000, restoredToMs: null });
    expect(late).toStrictEqual({ kind: 'later-sign-in-won' });
    expect(repeated).toStrictEqual(taken);

    expect(laptop.outcome).toStrictEqual({
      kind: 'history-ended',
      historyID: expect.any(String),
      reason: 'taken-over',
    });

    expect(opened.kind).toBe('opened');
    expect(refused).toStrictEqual({ kind: 'not-your-device', storedIDs: [] });
  });
});

test('it gives the account to the later of two sign-ins that claim at once, when both try again', async () => {
  await withDevice({}, async (world) => {
    const phone = await world.callGame((client) => client.createSignInNumber());
    const tablet = await world.callGame((client) => client.createSignInNumber());

    const claim = (deviceID: string, signInNumber: number) =>
      world.callGame((client) => client.takeDevice({ deviceID, signInNumber, histories: [] }));

    const raced = await Promise.allSettled([
      claim('phone', phone.signInNumber),
      claim('tablet', tablet.signInNumber),
    ]);

    const kept = await claim('tablet', tablet.signInNumber);
    const late = await claim('phone', phone.signInNumber);

    const taken = { kind: 'taken' as const, timeLeftMs: 60_000, restoredToMs: null };
    const through = { status: 'fulfilled' as const, value: taken };

    const refused = {
      status: 'rejected' as const,
      reason: new Error('the call got session-expired'),
    };

    const overtaken = {
      status: 'fulfilled' as const,
      value: { kind: 'later-sign-in-won' as const },
    };

    // each claim runs whole before the other, or one of them lands while the other asks accounts
    expect(raced).toBeOneOf([
      [through, refused],
      [refused, through],
      [through, through],
      [overtaken, through],
    ]);

    expect(kept).toStrictEqual(taken);
    expect(late).toStrictEqual({ kind: 'later-sign-in-won' });
  });
});

test('it stores a delivery whole or not at all when another device signs in meanwhile', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight', 'fight']);

    const firstID = pickEntry(links, 3).id;

    await deliverLinks(world, links.slice(0, 4));

    const [raced, phone] = await Promise.all([
      deliverLinks(world, links.slice(4), firstID),
      signInAs(world, 'phone'),
    ]);

    const paid = await waitForPay(world, 2);

    await waitTurns();

    const settled = await world.scan();

    expect([raced.outcome.kind, phone.lastStoredID, paid.length]).toBeOneOf([
      ['landed', pickEntry(links, 7).id, 2],
      ['history-ended', firstID, 1],
    ]);

    expect(settled).toStrictEqual(paid);
  });
});

// 20
test('it lets another device end the fight that the first one left open, and pays it', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight']);

    await deliverLinks(world, links.slice(0, 2));

    const phone = await signInAs(world, 'phone');

    const own = rebuildLinks(links, (entry) =>
      entry.role === 'closes' ? { ...entry, historyID: phone.historyID } : entry,
    );

    const landed = await world.deliver({
      avatarID: world.id,
      deviceID: 'phone',
      historyID: phone.historyID,
      afterID: phone.lastStoredID,
      links: own.slice(2),
      plan: null,
      rights: [],
    });

    const late = await deliverLinks(world, links.slice(2), phone.lastStoredID);
    const paid = await waitForPay(world, 1);

    const reopened = await world.callGame((client) =>
      client.openAvatar({ avatarID: world.id, deviceID: 'phone', unsentIDs: [] }),
    );

    expect(phone.openStage?.steps).toHaveLength(1);
    expect(landed.outcome).toStrictEqual({ kind: 'landed' });

    expect(late.outcome).toStrictEqual({
      kind: 'history-ended',
      historyID: pickEntry(links, 0).historyID,
      reason: 'taken-over',
    });

    expect(late.lastStoredID).toBe(pickEntry(links, 0).id);

    expect(reopened).toStrictEqual({
      ...phone,
      lastStoredID: pickEntry(own, 3).id,
      tipEntryID: pickEntry(own, 3).id,
      core: pickEntry(own, 3).stated.core,
      openStage: null,
      news: {
        ...phone.news,
        settledID: pickEntry(own, 3).id,
        timeLeftMs: 60_499,
        askAgainMs: null,
      },
    });

    expect(paid.map((row) => [row.entryID, row.xp])).toStrictEqual([[pickEntry(own, 3).id, 45]]);
  });
});

test('it pays a fight once when its proof comes back after another device signed in', async () => {
  const gate = Promise.withResolvers<void>();
  const proved: Array<string> = [];

  await withDevice(
    {
      async replay(fight, run) {
        const proof = await run();

        proved.push(fight.entry.role);

        if (fight.entry.role === 'closes') {
          await gate.promise;
        }

        return proof;
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      await deliverLinks(world, links);
      await until(() => proved.includes('closes'));

      const phone = await signInAs(world, 'phone');
      const early = await world.scan();

      gate.resolve();

      const paid = await waitForPay(world, 1);

      expect(phone.lastStoredID).toBe(pickEntry(links, 3).id);
      expect(early).toStrictEqual([]);
      expect(paid.map((row) => row.xp)).toStrictEqual([45]);

      expect(world.settlements.map((row) => row.entryID)).toStrictEqual([
        pickEntry(links, 0).id,
        pickEntry(links, 3).id,
      ]);
    },
  );
});
