import { expect, test } from 'bun:test';
import type { Proof } from '@vers/play/contract';
import { withDevice } from '../../with-device';
import { deliverLinks } from '../links/deliver-links';
import { pickEntry } from '../links/pick-entry';
import { playOffline } from '../play-offline';
import { waitForPay } from '../wait-for-pay';
import { waitForRetries } from '../wait-for-retries';
import { waitForFaults } from './wait-for-faults';

function setupTest() {
  const differences = [{ path: 'core.xp', proved: 45, sent: 46 }];
  const differs: Proof = { kind: 'differs', differences };

  return { differences, differs };
}

// 76
test('it tells an agent of a held avatar once, with its version and what differs', async () => {
  const ctx = setupTest();

  await withDevice(
    { replay: (fight, run) => (fight.entry.role === 'closes' ? ctx.differs : run()) },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight', 'fight']);

      await deliverLinks(world, links);
      await waitForFaults(world, 1);

      const since = new Date(world.now()).toISOString();

      // play that lands on a held avatar tells nobody again
      const later = await playOffline(world, device, ['fight']);

      await deliverLinks(world, later.slice(8), pickEntry(links, 7).id);

      const listed = await world.holds.list();

      expect(world.faults).toStrictEqual([
        `Avatar ${world.id} is held on rules version 1 since ${since}: core.xp proved 45, sent 46. Run bun holds list.`,
      ]);

      expect(listed.holds).toStrictEqual([
        {
          avatarID: world.id,
          entryID: pickEntry(links, 3).id,
          entryKind: 'close-stage',
          version: 1,
          othersOnVersion: 0,
          differences: ctx.differences,
          heldSinceMs: expect.any(Number),
          waitingEntries: 4,
        },
      ]);
    },
  );
});

// 53
test('it pays what waited on a hold in the order of play, once a retry matches', async () => {
  const ctx = setupTest();
  let broken = true;

  await withDevice(
    { replay: (fight, run) => (broken && fight.entry.role === 'closes' ? ctx.differs : run()) },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight', 'fight']);

      await deliverLinks(world, links);
      await waitForFaults(world, 1);

      const unpaid = await world.scan();

      broken = false;

      const answer = await world.holds.retry({ avatar: world.id });
      const paid = await waitForPay(world, 2);
      const listed = await world.holds.list();

      expect(unpaid).toStrictEqual([]);
      expect(answer).toStrictEqual({ kind: 'retried', retried: [world.id] });

      expect(paid.map((fight) => fight.entryID)).toStrictEqual([
        pickEntry(links, 3).id,
        pickEntry(links, 7).id,
      ]);

      expect(listed).toStrictEqual({ holds: [] });
    },
  );
});

// 55
test('it holds an avatar again, and tells an agent again, when a retry still differs', async () => {
  const ctx = setupTest();

  await withDevice(
    { replay: (fight, run) => (fight.entry.role === 'closes' ? ctx.differs : run()) },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      await deliverLinks(world, links);
      await waitForFaults(world, 1);

      // the error backend drops a second report with the same words
      world.advance(1000);

      await world.holds.retry({ avatar: world.id });

      await waitForFaults(world, 2);

      const listed = await world.holds.list();
      const paid = await world.scan();

      expect(listed.holds.map((hold) => hold.avatarID)).toStrictEqual([world.id]);
      expect(new Set(world.faults).size).toBe(2);
      expect(paid).toStrictEqual([]);
    },
  );
});

test('it tells an agent of a held avatar in the same words when the game starts again', async () => {
  const ctx = setupTest();

  await withDevice(
    { replay: (fight, run) => (fight.entry.role === 'closes' ? ctx.differs : run()) },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      await deliverLinks(world, links);
      await waitForFaults(world, 1);

      world.advance(1000);

      await world.killService('game', 0);

      await waitForFaults(world, 2);

      expect(new Set(world.faults).size).toBe(1);
    },
  );
});

test('it retries every avatar held on a version, and refuses a version with none', async () => {
  const ctx = setupTest();

  await withDevice({ replay: () => ctx.differs }, async (world, device) => {
    const secondID = await world.createSecondAvatar();

    await device.chooseAvatar(secondID);

    const second = await playOffline(world, device, ['leave'], { avatarID: secondID });

    await deliverLinks(world, second, null, secondID);
    await waitForFaults(world, 1);

    world.connect(true);

    await device.chooseAvatar(world.id);

    const first = await playOffline(world, device, ['fight']);

    await deliverLinks(world, first);
    await waitForFaults(world, 2);

    const none = await world.holds.retry({ version: 2 });
    const both = await world.holds.retry({ version: 1 });

    expect([none, both]).toStrictEqual([
      {
        kind: 'not-held',
        held: [
          { avatarID: secondID, version: 1 },
          { avatarID: world.id, version: 1 },
        ],
      },
      { kind: 'retried', retried: [secondID, world.id] },
    ]);
  });
});

test('it tells an agent of a fight that crashes the rules', async () => {
  await withDevice(
    { replay: () => ({ kind: 'stopped', reason: 'crashed' }) },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      await deliverLinks(world, links);
      await waitForFaults(world, 1);

      expect(world.faults).toStrictEqual([
        'The replay service stopped on a fight of rules version 1: crashed',
      ]);
    },
  );
});

test('it tells an agent of the fifth lost check in a row, and not of the ones after it', async () => {
  await withDevice(
    {
      async beforeCloseReply(service) {
        if (service === 'replay') {
          await Promise.reject(new Error('the connection broke'));
        }
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      await deliverLinks(world, links);
      await waitForRetries(world, 3);

      const early = [...world.faults];

      await waitForRetries(world, 4);

      expect(early).toStrictEqual([]);

      expect(world.faults).toStrictEqual([
        expect.stringMatching(
          new RegExp(
            String.raw`Avatar ${world.id} has failed to settle 5 times in a row at \S+Z: unknown$`,
            'u',
          ),
        ),
      ]);
    },
  );
});
