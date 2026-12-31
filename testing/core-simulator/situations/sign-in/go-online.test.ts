import { expect, test } from 'bun:test';
import { fight, readSaved, start, withDevice } from '../../with-device';
import { deliverLinks } from '../links/deliver-links';
import { pickEntry } from '../links/pick-entry';
import { playOffline } from '../play-offline';
import { waitForPay } from '../wait-for-pay';
import { waitTurns } from '../wait-turns';
import { goOnline } from './go-online';
import { signInAs } from './sign-in-as';

test('it tells an old device what it lost to a takeover, and sends none of its later play', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight', 'fight']);

    const lost = pickEntry(links, 9);

    await deliverLinks(world, links.slice(0, 5));

    const phone = await signInAs(world, 'phone');

    await goOnline(world, device);

    const account = await world.store.readAccount('simulator');
    const again = await device.startStage({ ...start, avatarID: world.id });
    const paid = await waitForPay(world, 1);
    const opened = await signInAs(world, 'phone');

    expect(world.told).toStrictEqual([
      {
        id: lost.historyID,
        accountID: 'simulator',
        avatarID: world.id,
        reason: 'taken-over',
        lost: { fights: 1, playedMs: lost.playedMs },
      },
    ]);

    expect(account).toBeUndefined();
    expect(device.readStatus()).toStrictEqual({ doing: { kind: 'signed-out' }, mustSignIn: false });
    expect(again).toStrictEqual({ kind: 'refused', reason: 'signed-out' });
    expect(paid.map((row) => row.entryID)).toStrictEqual([pickEntry(links, 4).id]);
    expect(opened.lastStoredID).toBe(phone.lastStoredID);
  });
});

test('it counts no fight as lost when another device ended the one that landed unheard', async () => {
  await withDevice({}, async (world, device) => {
    world.connect(false);

    await device.startStage({ ...start, avatarID: world.id });

    world.advance(6500);

    await waitTurns();

    const links = await world.store.readUnsent(world.id);
    const saved = await readSaved(world);

    await deliverLinks(world, links);
    await signInAs(world, 'phone');
    await goOnline(world, device);

    expect(links.map((link) => link.kind)).toStrictEqual(['entry', 'step']);

    expect(world.told).toStrictEqual([
      {
        id: saved.identity.historyID,
        accountID: 'simulator',
        avatarID: world.id,
        reason: 'taken-over',
        lost: null,
      },
    ]);
  });
});

test('it takes the account back with a new sign-in, tells what was lost, and plays on', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight', 'fight']);

    const lost = pickEntry(links, 9);

    await deliverLinks(world, links.slice(0, 5));

    const phone = await signInAs(world, 'phone');

    world.connect(true);

    const answer = await device.signIn();
    const saved = await readSaved(world);

    await device.askForNews();

    await fight(world, device);

    const paid = await waitForPay(world, 2);

    expect(answer).toStrictEqual({ kind: 'signed-in' });

    expect(world.told).toStrictEqual([
      {
        id: lost.historyID,
        accountID: 'simulator',
        avatarID: world.id,
        reason: 'taken-over',
        lost: { fights: 1, playedMs: lost.playedMs },
      },
    ]);

    expect(saved.identity.historyID).not.toBeOneOf([lost.historyID, phone.historyID]);
    expect(saved.identity.historyAfterID).toBe(pickEntry(links, 4).id);
    expect(paid.map((row) => row.xp)).toStrictEqual([45, 45]);
  });
});

test('it keeps all its play through a sign-in on the same device', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight', 'fight']);

    world.connect(true);

    await device.signIn();

    await goOnline(world, device);

    const paid = await waitForPay(world, 2);

    expect(paid.map((row) => row.entryID)).toStrictEqual([
      pickEntry(links, 4).id,
      pickEntry(links, 9).id,
    ]);

    expect(world.told).toStrictEqual([]);
  });
});

test('it shows a loss to the next tab when the first one closed', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight']);

    await signInAs(world, 'phone');
    await goOnline(world, device);

    await world.close();
    await world.open();

    expect(world.visible().map((notice) => notice.id)).toStrictEqual([
      pickEntry(links, 0).historyID,
    ]);
  });
});

test('it signs in again when the game no longer has its history, and then sends its play', async () => {
  let isUnknown = false;

  await withDevice(
    {
      deliver(_input, send) {
        if (!isUnknown) {
          return send();
        }

        isUnknown = false;

        return Promise.resolve({
          kind: 'answered',
          value: {
            outcome: { kind: 'history-unknown' },
            lastStoredID: null,
            planNumber: 0,
            news: {
              versions: [],
              marks: [],
              askAgainMs: null,
              timeLeftMs: null,
              settledID: null,
              isHeld: false,
            },
          },
        });
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      isUnknown = true;

      await goOnline(world, device);

      const paid = await waitForPay(world, 1);
      const account = await world.store.readAccount('simulator');

      expect(paid.map((row) => row.entryID)).toStrictEqual([pickEntry(links, 4).id]);
      expect(account?.signInNumber).toBe(2);
      expect(world.told).toStrictEqual([]);
    },
  );
});

test('it tells the player once of a restore when the first reply to the sign-in is lost', async () => {
  let takes = 0;

  await withDevice(
    {
      async takeDevice(_input, send) {
        const answer = await send();

        takes++;

        if (takes === 2) {
          return { kind: 'no-answer' };
        }

        return takes === 3 && answer.kind === 'answered' && answer.value.kind === 'taken'
          ? { kind: 'answered', value: { ...answer.value, restoredToMs: 1000 } }
          : answer;
      },
    },
    async (world, device) => {
      const first = await device.signIn();

      await device.askForNews();

      const repeated = await device.signIn();
      const later = await device.signIn();

      expect(first).toStrictEqual({ kind: 'stopped', reason: 'needs-connection' });
      expect([repeated, later]).toStrictEqual([{ kind: 'signed-in' }, { kind: 'signed-in' }]);

      expect(world.told).toStrictEqual([
        { id: '1000', accountID: 'simulator', avatarID: null, reason: 'restored', lost: null },
      ]);
    },
  );
});
