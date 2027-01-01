import { expect, test } from 'bun:test';
import type { World } from '../../start-world';
import { fight, readSaved, start, withDevice } from '../../with-device';
import { deliverLinks } from '../links/deliver-links';
import { pickEntry } from '../links/pick-entry';
import { playOffline } from '../play-offline';
import { waitForPay } from '../wait-for-pay';
import { waitTurns } from '../wait-turns';
import { goOnline } from './go-online';
import { refuseClose } from './refuse-close';
import { signInAs } from './sign-in-as';

// 18
test('it tells an old device what it lost to a takeover, and sends none of its later play', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight', 'fight']);

    const lost = pickEntry(links, 7);

    await deliverLinks(world, links.slice(0, 4));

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

    expect(device.readStatus()).toStrictEqual({
      doing: { kind: 'signed-out' },
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
    });

    expect(again).toStrictEqual({ kind: 'refused', reason: 'signed-out' });
    expect(paid.map((row) => row.entryID)).toStrictEqual([pickEntry(links, 3).id]);
    expect(opened.lastStoredID).toBe(phone.lastStoredID);
  });
});

test('it puts the notice of a takeover away while nothing plays on this device', async () => {
  await withDevice({}, async (world, device) => {
    await playOffline(world, device, ['fight']);
    await signInAs(world, 'phone');
    await goOnline(world, device);

    const notices = await world.store.readNotices('simulator');
    const answer = await device.dismissNotice(notices[0]?.id ?? '');
    const left = await world.store.readNotices('simulator');

    expect(notices).toBeArrayOfSize(1);
    expect(answer).toStrictEqual({ kind: 'saved' });
    expect(left).toStrictEqual([]);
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

    const lost = pickEntry(links, 7);

    await deliverLinks(world, links.slice(0, 4));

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
    expect(saved.identity.historyAfterID).toBe(pickEntry(links, 3).id);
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
      pickEntry(links, 3).id,
      pickEntry(links, 7).id,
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

      expect(paid.map((row) => row.entryID)).toStrictEqual([pickEntry(links, 3).id]);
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
        {
          id: 'simulator/1000',
          accountID: 'simulator',
          avatarID: null,
          reason: 'restored',
          lost: null,
        },
      ]);
    },
  );
});

test('it delivers nothing for any avatar while a sign-in waits for its answer', async () => {
  const delivered: Array<string> = [];
  let isLost = false;

  await withDevice(
    {
      takeDevice: (_input, send) => (isLost ? Promise.resolve({ kind: 'no-answer' }) : send()),
      deliver(input, send) {
        delivered.push(input.avatarID);

        return send();
      },
    },
    async (world, device) => {
      const secondID = await world.createSecondAvatar();

      await device.chooseAvatar(secondID);

      await playOffline(world, device, ['fight'], { avatarID: secondID });

      isLost = true;

      const signed = await device.signIn();

      delivered.length = 0;

      await goOnline(world, device);

      const sent = await device.sendAll();

      const whileLost = [...delivered];

      isLost = false;

      await goOnline(world, device);

      expect(signed).toStrictEqual({ kind: 'stopped', reason: 'needs-connection' });
      expect(sent).toStrictEqual({ kind: 'no-answer' });
      expect(whileLost).toStrictEqual([]);
      expect(delivered).toIncludeAllMembers([world.id, secondID]);
    },
  );
});

test('it stops at the second avatar when the first one starts a sign-in that gets no answer', async () => {
  const delivered: Array<string> = [];
  let isUnknown = false;

  await withDevice(
    {
      takeDevice: (_input, send) => (isUnknown ? Promise.resolve({ kind: 'no-answer' }) : send()),
      deliver(input, send) {
        delivered.push(input.avatarID);

        return isUnknown
          ? Promise.resolve({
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
            })
          : send();
      },
    },
    async (world, device) => {
      const secondID = await world.createSecondAvatar();

      await device.chooseAvatar(secondID);

      world.connect(false);

      await device.askForNews();

      delivered.length = 0;
      isUnknown = true;

      await goOnline(world, device);

      expect(delivered).toHaveLength(1);
    },
  );
});

test('it sends no delivery that was already waiting when the game asks for a sign-in', async () => {
  const delivered: Array<string> = [];
  const gate = Promise.withResolvers<void>();
  let isUnknown = false;

  await withDevice(
    {
      takeDevice: (_input, send) => (isUnknown ? Promise.resolve({ kind: 'no-answer' }) : send()),
      async deliver(input, send) {
        const answer = await send();

        delivered.push(input.avatarID);

        if (!isUnknown || answer.kind !== 'answered') {
          return answer;
        }

        await gate.promise;

        return {
          kind: 'answered',
          value: { ...answer.value, outcome: { kind: 'history-unknown' } },
        };
      },
    },
    async (_world, device) => {
      delivered.length = 0;
      isUnknown = true;

      const asked = [device.askForNews(), device.askForNews()];

      gate.resolve();

      await Promise.all(asked);

      expect(delivered).toHaveLength(1);
    },
  );
});

test('it asks for a sign-in when the session is over, and keeps all its play', async () => {
  let isOver = false;

  await withDevice(
    {
      takeDevice: (_input, send) =>
        isOver ? Promise.resolve({ kind: 'session-expired' }) : send(),
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      world.connect(true);

      isOver = true;

      const refused = await device.signIn();

      const status = device.readStatus();

      isOver = false;

      const signed = await device.signIn();

      const mustSignIn = device.readStatus().mustSignIn;

      await goOnline(world, device);

      const paid = await waitForPay(world, 1);

      expect(refused).toStrictEqual({ kind: 'stopped', reason: 'signed-out' });
      expect(status.mustSignIn).toBeTrue();
      expect(signed).toStrictEqual({ kind: 'signed-in' });
      expect(mustSignIn).toBeFalse();
      expect(paid.map((row) => row.entryID)).toStrictEqual([pickEntry(links, 3).id]);
    },
  );
});

test('it stops waiting for the pay of a fight from a history that a takeover ended', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight', 'fight']);

    await deliverLinks(world, links.slice(0, 4));
    await signInAs(world, 'phone');

    world.connect(true);

    await device.signIn();

    const before = await readSaved(world);

    await waitForPay(world, 1);
    await goOnline(world, device);

    const after = await readSaved(world);

    expect(before.summary.closes.map((close) => [close.entryID, close.state])).toStrictEqual([
      [pickEntry(links, 3).id, 'stored'],
    ]);

    expect(after.summary.closes).toStrictEqual([]);
  });
});

test('it signs in once for a player and the device who ask at the same time', async () => {
  const numbers: Array<number> = [];

  await withDevice(
    {
      takeDevice(input, send) {
        numbers.push(input.signInNumber);

        return send();
      },
    },
    async (_world, device) => {
      numbers.length = 0;

      const [first, second] = await Promise.all([device.signIn(), device.signIn()]);

      expect([first, second]).toStrictEqual([{ kind: 'signed-in' }, { kind: 'signed-in' }]);
      expect(numbers).toStrictEqual([2]);
    },
  );
});

test('it signs in again before it drops the play of an avatar that the game does not find', async () => {
  const refusing: Array<World> = [];
  const missing: Array<{ readonly kind: 'not-found' }> = [];

  await withDevice(
    {
      deliver(input, send) {
        const world = refusing.pop();

        return world ? refuseClose(world, input, send) : send();
      },
      openAvatar(_input, send) {
        const answer = missing.pop();

        return answer ? Promise.resolve(answer) : send();
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      refusing.push(world);
      missing.push({ kind: 'not-found' });

      await goOnline(world, device);

      const account = await world.store.readAccount('simulator');
      const saved = await readSaved(world);

      expect(account?.signInNumber).toBe(2);
      expect(saved.identity.historyID).toBe(pickEntry(links, 0).historyID);
      expect(world.told.map((notice) => notice.reason)).toStrictEqual(['malformed']);
    },
  );
});
