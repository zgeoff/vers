import { expect, test } from 'bun:test';
import type { Entry } from '@vers/chain';
import type { World } from '../../start-world';
import { fight, readSaved, until, withDevice } from '../../with-device';
import { deliverLinks } from '../links/deliver-links';
import { pickEntry } from '../links/pick-entry';
import { pickFirstID } from '../links/pick-first-id';
import { rebuildLinks } from '../links/rebuild-links';
import { playOffline } from '../play-offline';
import { waitForPay } from '../wait-for-pay';
import { waitTurns } from '../wait-turns';
import { goOnline } from './go-online';
import { signInAs } from './sign-in-as';
import { signOutAgreed } from './sign-out-agreed';

test('it asks again when a fight ended after the warning, and signs out once the player agrees', async () => {
  await withDevice({}, async (world, device) => {
    const paid = await playOffline(world, device, ['fight']);

    await goOnline(world, device);
    await waitForPay(world, 1);

    const links = await playOffline(world, device, ['fight']);
    const asked = await device.signOut({ accountID: 'simulator', unsentFights: 0 });

    // the player cancels here, and plays on
    await playOffline(world, device, ['fight']);

    const askedAgain = await device.signOut({ accountID: 'simulator', unsentFights: 1 });
    const offline = await signOutAgreed(world, device);

    world.connect(true);

    const signedOut = await signOutAgreed(world, device);
    const account = await world.store.readAccount('simulator');
    const phone = await signInAs(world, 'phone');
    const settled = await world.scan();

    const playedMs = pickEntry(links, 3).playedMs;

    expect(asked).toStrictEqual({ kind: 'more-unsent', unsent: { fights: 1, playedMs } });

    expect(askedAgain).toStrictEqual({
      kind: 'more-unsent',
      unsent: { fights: 2, playedMs: expect.any(Number) },
    });

    expect(offline).toStrictEqual({ kind: 'no-answer' });
    expect(signedOut).toStrictEqual({ kind: 'signed-out' });
    expect(account).toBeUndefined();

    expect(device.readStatus()).toStrictEqual({
      doing: { kind: 'signed-out' },
      mustSignIn: false,
      mustUpdate: false,
      isOffline: false,
      playsUntilMs: null,
    });

    expect(world.told).toStrictEqual([]);
    expect(phone.lastStoredID).toBe(pickEntry(paid, 3).id);
    expect(settled.map((row) => row.entryID)).toStrictEqual([pickEntry(paid, 3).id]);
  });
});

test('it pays nothing for a fight that a sign-out made void while it was checked', async () => {
  const checked = Promise.withResolvers<void>();
  const gate = Promise.withResolvers<void>();

  await withDevice(
    {
      async replay(_fight, run) {
        checked.resolve();

        await gate.promise;

        return run();
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);
      const before = await world.goods();

      // the fight lands, and the device never hears of it
      await deliverLinks(world, links);
      await checked.promise;

      world.connect(true);

      const signedOut = await signOutAgreed(world, device);

      gate.resolve();

      await waitTurns();

      const phone = await signInAs(world, 'phone');
      const paid = await world.scan();
      const goods = await world.goods();

      expect(signedOut).toStrictEqual({ kind: 'signed-out' });
      expect(phone.lastStoredID).toBeNull();
      expect(phone.core).toBeNull();
      expect(paid).toStrictEqual([]);
      expect(goods).toStrictEqual(before);
    },
  );
});

test('it keeps a fight that was paid before the sign-out, though the device never heard of it', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight', 'fight']);

    await deliverLinks(world, links.slice(0, 4));

    const paid = await waitForPay(world, 1);

    world.connect(true);

    const signedOut = await signOutAgreed(world, device);
    const phone = await signInAs(world, 'phone');
    const later = await world.scan();

    expect(signedOut).toStrictEqual({ kind: 'signed-out' });
    expect(phone.lastStoredID).toBe(pickEntry(links, 3).id);
    expect(paid.map((row) => row.entryID)).toStrictEqual([pickEntry(links, 3).id]);
    expect(later).toStrictEqual(paid);
  });
});

test('it ends a hold when the sign-out makes the held fight void, and pays the next one', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight']);

    const wrong = rebuildLinks(links, (entry): Entry =>
      entry.role === 'opens' ? { ...entry, stated: { ...entry.stated, core: { xp: 7 } } } : entry,
    );

    await deliverLinks(world, wrong);

    await until(async () => {
      const latest = await world.read();

      return latest.news.isHeld;
    });

    world.connect(true);

    await signOutAgreed(world, device);

    await world.close();

    const next = await world.open();

    await next.chooseAvatar(world.id);

    await fight(world, next);

    const paid = await waitForPay(world, 1);
    const opened = await world.read();

    expect(paid.map((row) => row.xp)).toStrictEqual([45]);
    expect(opened.news.isHeld).toBe(false);
  });
});

test('it plays on with the state of the game when the answer is lost and the player stays', async () => {
  let isLost = true;

  await withDevice(
    {
      async leaveDevice(_input, send) {
        const answer = await send();

        return isLost ? { kind: 'no-answer' } : answer;
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      world.connect(true);

      const signedOut = await signOutAgreed(world, device);
      const tap = await playOffline(world, device, []);

      world.connect(true);

      isLost = false;

      const signedIn = await device.signIn();

      await device.askForNews();

      await fight(world, device);

      const paid = await waitForPay(world, 1);

      expect(signedOut).toStrictEqual({ kind: 'no-answer' });
      expect(tap).toStrictEqual(links);
      expect(signedIn).toStrictEqual({ kind: 'signed-in' });
      expect(paid.map((row) => row.xp)).toStrictEqual([45]);

      expect(world.told).toStrictEqual([
        {
          id: pickEntry(links, 0).historyID,
          accountID: 'simulator',
          avatarID: world.id,
          reason: 'signed-out',
          lost: { fights: 1, playedMs: pickEntry(links, 3).playedMs },
        },
      ]);
    },
  );
});

test('it keeps all its play when the sign-out never reached the game and the player stays', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight']);
    const signedOut = await signOutAgreed(world, device);

    world.connect(true);

    const signedIn = await device.signIn();

    await goOnline(world, device);

    const paid = await waitForPay(world, 1);

    expect(signedOut).toStrictEqual({ kind: 'no-answer' });
    expect(signedIn).toStrictEqual({ kind: 'signed-in' });
    expect(paid.map((row) => row.entryID)).toStrictEqual([pickEntry(links, 3).id]);
    expect(world.told).toStrictEqual([]);
  });
});

test('it brings back no play of an ended history when the tab closed before the answer', async () => {
  await withDevice(
    {
      async leaveDevice(_input, send) {
        await send();

        return { kind: 'no-answer' };
      },
    },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      world.connect(true);

      await signOutAgreed(world, device);

      await world.close();

      const next = await world.open();

      await next.askForNews();

      const saved = await readSaved(world);
      const account = await world.store.readAccount('simulator');
      const paid = await world.scan();

      expect(account?.isLeaving).toBeFalse();
      expect(saved.identity.historyID).not.toBe(pickEntry(links, 0).historyID);
      expect(saved.play.lastLinkID).toBeNull();
      expect(paid).toStrictEqual([]);
    },
  );
});

test('it signs in by itself and sends its play when a restart after a sign-out had no connection', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight']);

    await signOutAgreed(world, device);

    await world.close();

    const next = await world.open();

    const offline = next.readStatus();

    world.connect(true);
    world.advance(1000);

    await until(() => next.readStatus().doing.kind === 'idle');

    await next.askForNews();

    const paid = await waitForPay(world, 1);

    expect(offline.doing).toStrictEqual({ kind: 'stopped', reason: 'needs-connection' });
    expect(paid.map((row) => row.entryID)).toStrictEqual([pickEntry(links, 3).id]);
    expect(world.told).toStrictEqual([]);
  });
});

test('it signs out of an account that another device took, and tells what never landed', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight', 'fight']);

    const lost = pickEntry(links, 7);

    await deliverLinks(world, links.slice(0, 4));
    await signInAs(world, 'phone');

    world.connect(true);

    const signedOut = await signOutAgreed(world, device);
    const phone = await signInAs(world, 'phone');

    expect(signedOut).toStrictEqual({ kind: 'signed-out' });
    expect(phone.lastStoredID).toBe(pickEntry(links, 3).id);

    expect(world.visible()).toStrictEqual([
      {
        id: lost.historyID,
        accountID: 'simulator',
        avatarID: world.id,
        reason: 'taken-over',
        lost: { fights: 1, playedMs: lost.playedMs },
      },
    ]);
  });
});

test('it signs out without asking again when the last fight settled and the device never heard', async () => {
  let isCut = false;
  let game: World | undefined;

  await withDevice(
    {
      async deliver(input, send) {
        // the first request lands without the close, so the device's last stored link is a step
        if (!isCut && game?.connected() === true) {
          isCut = true;

          const reply = await game.deliver({ ...input, links: input.links.slice(0, 3) });

          return { kind: 'answered', value: reply };
        }

        const answer = await send();

        return isCut ? { kind: 'no-answer' } : answer;
      },
    },
    async (world, device) => {
      game = world;

      const links = await playOffline(world, device, ['fight']);

      // the first request lands the steps, and the second one the close
      await goOnline(world, device);
      await goOnline(world, device);

      const paid = await waitForPay(world, 1);
      const saved = await readSaved(world);
      const signedOut = await signOutAgreed(world, device);
      const account = await world.store.readAccount('simulator');

      expect(paid.map((row) => row.entryID)).toStrictEqual([pickEntry(links, 3).id]);
      expect(saved.sent.lastStoredID).toBe(pickFirstID(links.slice(2)));
      expect(signedOut).toStrictEqual({ kind: 'signed-out' });
      expect(account).toBeUndefined();
      expect(world.told).toStrictEqual([]);
    },
  );
});

test('it plays no more fights while a sign-out waits for a delivery on its way', async () => {
  const gate = Promise.withResolvers<void>();
  const asked = Promise.withResolvers<void>();

  await withDevice(
    {
      async deliver() {
        asked.resolve();

        await gate.promise;

        return { kind: 'no-answer' };
      },
    },
    async (world, device) => {
      await playOffline(world, device, ['fight']);

      world.connect(true);

      const news = device.askForNews();

      await asked.promise;

      const signingOut = signOutAgreed(world, device);

      await waitTurns();

      // long enough for the run to repeat
      world.advance(10_000);

      await waitTurns();

      gate.resolve();

      await news;

      const signedOut = await signingOut;

      expect(signedOut).toStrictEqual({ kind: 'signed-out' });
    },
  );
});

test('it stays signed out when a delivery before the sign-out asked for a new sign-in', async () => {
  const gate = Promise.withResolvers<void>();
  const asked = Promise.withResolvers<void>();

  await withDevice(
    {
      async deliver() {
        asked.resolve();

        await gate.promise;

        return {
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
        };
      },
      leaveDevice: () => Promise.resolve({ kind: 'no-answer' }),
    },
    async (world, device) => {
      await playOffline(world, device, ['fight']);

      world.connect(true);

      const news = device.askForNews();

      await asked.promise;

      const signingOut = signOutAgreed(world, device);

      await waitTurns();

      gate.resolve();

      const signedOut = await signingOut;

      await news;

      await device.askForNews();

      const left = await world.store.readAccount('simulator');
      const signedIn = await device.signIn();
      const stayed = await world.store.readAccount('simulator');

      expect(signedOut).toStrictEqual({ kind: 'no-answer' });
      expect(left).toMatchObject({ isLeaving: true, signInNumber: 1 });
      expect(signedIn).toStrictEqual({ kind: 'signed-in' });
      expect(stayed).toMatchObject({ isLeaving: false, signInNumber: 2 });
    },
  );
});

test.each([
  {
    refusal: 'links-missing' as const,

    // the sign-in lets the fight land before the second try, so there is nothing to ask again
    answer: { kind: 'no-answer' },
  },
  { refusal: 'later-sign-in-won' as const, answer: { kind: 'signed-in-since' } },
])('it signs in again and keeps its play after $refusal', async (row) => {
  await withDevice(
    { leaveDevice: () => Promise.resolve({ kind: 'answered', value: { kind: row.refusal } }) },
    async (world, device) => {
      const links = await playOffline(world, device, ['fight']);

      world.connect(true);

      const signedOut = await signOutAgreed(world, device);

      await goOnline(world, device);

      const paid = await waitForPay(world, 1);

      expect(signedOut).toStrictEqual(row.answer);
      expect(paid.map((reward) => reward.entryID)).toStrictEqual([pickEntry(links, 3).id]);
    },
  );
});
