import { expect, test } from 'bun:test';
import { buildGoldContent } from '@vers/rules/fixtures';
import { fight, readSaved, required, start, until, withDevice } from '../../with-device';
import { deliverLinks } from '../links/deliver-links';
import { pickEntry } from '../links/pick-entry';
import { playOffline } from '../play-offline';
import { goOnline } from '../sign-in/go-online';
import { signInAs } from '../sign-in/sign-in-as';
import { signOutAgreed } from '../sign-in/sign-out-agreed';
import { waitForPay } from '../wait-for-pay';
import { burnItem } from './burn-item';
import { collectItemLines } from './collect-item-lines';
import { readFights } from './read-fights';
import { winGear } from './win-gear';

test('it fights with a worn sword and vest, and gets paid for that fight', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    const tap = { avatarID: world.id, kind: 'wear' } as const;

    const answers = [
      await device.writeChoice({ ...tap, body: { slot: 'weapon', itemID: gear.sword.id } }),
      await device.writeChoice({ ...tap, body: { slot: 'body-armour', itemID: gear.vest.id } }),
    ];

    await world.flush(device);

    await fight(world, device);

    const paid = await waitForPay(world, 2);

    const links = world.deliveries.flatMap((delivery) => delivery.input.links);

    const avatar = await world.read();

    expect(answers).toStrictEqual([{ kind: 'written' }, { kind: 'written' }]);

    expect(readFights(links)).toStrictEqual([
      {
        gearLines: [{ stat: 'fight/damage', amount: 1000 }],
        skillID: 'weapon',
        playedMs: 2501,
      },
      {
        gearLines: collectItemLines(gear.sword, gear.vest),
        skillID: 'weapon',
        playedMs: 1251,
      },
    ]);

    expect(paid).toHaveLength(2);
    expect(avatar.news.isHeld).toBe(false);
  });
});

test('it changes gear and skill during a fight with no connection, and the next fight uses them', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    const avatarID = world.id;

    await device.prepareGear({ avatarID, itemID: gear.sword.id });
    await device.prepareGear({ avatarID, itemID: gear.vest.id });

    await playOffline(world, device, ['fight']);

    await device.startStage({ ...start, avatarID });

    const answers = [
      await device.writeChoice({
        avatarID,
        kind: 'wear',
        body: { slot: 'weapon', itemID: gear.sword.id },
      }),
      await device.writeChoice({
        avatarID,
        kind: 'wear',
        body: { slot: 'body-armour', itemID: gear.vest.id },
      }),
      await device.writeChoice({
        avatarID,
        kind: 'choose-skill',
        body: { skillID: 'heavy-swing' },
      }),
    ];

    await world.close();

    const reopened = await world.open();

    world.advance(8000);

    await until(async () => {
      const saved = await readSaved(world);

      return saved.play.openStage === null;
    });

    const links = await playOffline(world, reopened, ['fight']);

    await goOnline(world, reopened);

    const paid = await waitForPay(world, 4);

    expect(answers).toStrictEqual([{ kind: 'written' }, { kind: 'written' }, { kind: 'written' }]);

    expect(readFights(links)).toStrictEqual([
      {
        gearLines: [{ stat: 'fight/damage', amount: 1000 }],
        skillID: 'weapon',
        playedMs: 2501,
      },
      {
        gearLines: [{ stat: 'fight/damage', amount: 1000 }],
        skillID: 'weapon',
        playedMs: 2501,
      },
      {
        gearLines: collectItemLines(gear.sword, gear.vest),
        skillID: 'heavy-swing',
        playedMs: 2501,
      },
    ]);

    expect(new Set(paid.map((row) => row.entryID)).size).toBe(4);
    expect(world.told).toStrictEqual([]);
  });
});

test('it goes back to the starting weapon and the first skill once every choice is removed', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    const tap = { avatarID: world.id, kind: 'wear' } as const;
    const skill = { avatarID: world.id, kind: 'choose-skill' } as const;

    await device.writeChoice({ ...tap, body: { slot: 'weapon', itemID: gear.sword.id } });
    await device.writeChoice({ ...skill, body: { skillID: 'heavy-swing' } });
    await device.writeChoice({ ...tap, body: { slot: 'weapon', itemID: null } });
    await device.writeChoice({ ...skill, body: { skillID: 'weapon' } });

    const links = await playOffline(world, device, ['fight']);

    expect(readFights(links)).toStrictEqual([
      {
        gearLines: [{ stat: 'fight/damage', amount: 1000 }],
        skillID: 'weapon',
        playedMs: 2501,
      },
    ]);
  });
});

test('it writes nothing for an item in the wrong slot, and gives the item back', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);
    const before = await readSaved(world);

    const answer = await device.writeChoice({
      avatarID: world.id,
      kind: 'wear',
      body: { slot: 'body-armour', itemID: gear.sword.id },
    });

    await goOnline(world, device);

    const after = await readSaved(world);
    const burnt = await burnItem(world, gear.sword.id);

    expect(answer).toStrictEqual({ kind: 'refused', reason: 'malformed' });
    expect(after.play).toStrictEqual(before.play);
    expect(burnt).toBe('done');
  });
});

test('it writes nothing for an item that the avatar has given up', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    await burnItem(world, gear.sword.id);

    const answer = await device.writeChoice({
      avatarID: world.id,
      kind: 'wear',
      body: { slot: 'weapon', itemID: gear.sword.id },
    });

    const unsent = await world.store.readUnsent(world.id);
    const rights = await world.store.readRights(world.id);

    expect(answer).toStrictEqual({ kind: 'refused', reason: 'not-revealed' });
    expect(unsent).toStrictEqual([]);
    expect(rights).toStrictEqual([]);
  });
});

test('it puts on an item that it never readied only with a connection', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    const tap = {
      avatarID: world.id,
      kind: 'wear',
      body: { slot: 'weapon', itemID: gear.sword.id },
    } as const;

    world.connect(false);

    const offline = await device.writeChoice(tap);

    world.connect(true);

    const online = await device.writeChoice(tap);

    expect(offline).toStrictEqual({ kind: 'refused', reason: 'needs-connection' });
    expect(online).toStrictEqual({ kind: 'written' });
  });
});

test('it wears an item on a second try after the first answer was lost', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    const tap = {
      avatarID: world.id,
      kind: 'wear',
      body: { slot: 'weapon', itemID: gear.sword.id },
    } as const;

    world.armReply('lose-reply');

    const lost = await device.writeChoice(tap);
    const asked = await world.store.readRights(world.id);
    const again = await device.writeChoice(tap);
    const ready = await world.store.readRights(world.id);

    expect([lost, again]).toStrictEqual([
      { kind: 'refused', reason: 'needs-connection' },
      { kind: 'written' },
    ]);

    expect(asked.map((right) => right.state)).toStrictEqual(['asked']);

    expect(ready.map((right) => [right.rightID, right.state])).toStrictEqual(
      asked.map((right) => [right.rightID, 'ready']),
    );
  });
});

test('it frees an item whose answer was lost and that the player never wore', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    world.armReply('lose-reply');

    await device.prepareGear({ avatarID: world.id, itemID: gear.sword.id });

    const kept = await burnItem(world, gear.sword.id);

    await goOnline(world, device);

    const free = await burnItem(world, gear.sword.id);

    expect([kept, free]).toStrictEqual(['in-use', 'done']);
  });
});

test('it gives back an item that was readied and never worn', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    const tap = { avatarID: world.id, itemID: gear.sword.id };

    await device.prepareGear(tap);

    const kept = await burnItem(world, gear.sword.id);

    await device.releaseGear(tap);

    await goOnline(world, device);

    const free = await burnItem(world, gear.sword.id);

    expect([kept, free]).toStrictEqual(['in-use', 'done']);
  });
});

test('it keeps a sword from leaving until the device takes it off and sends its last use', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    const tap = { avatarID: world.id, kind: 'wear' } as const;

    await device.writeChoice({ ...tap, body: { slot: 'weapon', itemID: gear.sword.id } });

    await playOffline(world, device, ['fight']);

    world.connect(true);

    const worn = await burnItem(world, gear.sword.id);

    world.connect(false);

    await device.writeChoice({ ...tap, body: { slot: 'weapon', itemID: null } });

    world.connect(true);

    const unsent = await burnItem(world, gear.sword.id);

    await goOnline(world, device);

    // the game frees it once it has proved the entry that takes it off
    await until(async () => {
      const burnt = await burnItem(world, gear.sword.id);

      return burnt === 'done';
    });

    expect([worn, unsent]).toStrictEqual(['in-use', 'in-use']);
  });
});

test('it frees a readied item at sign-out, and goes on with the worn one after the next sign-in', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    const avatarID = world.id;

    await device.prepareGear({ avatarID, itemID: gear.vest.id });

    await device.writeChoice({
      avatarID,
      kind: 'wear',
      body: { slot: 'weapon', itemID: gear.sword.id },
    });

    await world.flush(device);

    await fight(world, device);
    await waitForPay(world, 2);

    const signedOut = await signOutAgreed(world, device);

    const burns = [await burnItem(world, gear.vest.id), await burnItem(world, gear.sword.id)];

    await world.close();

    const reopened = await world.open();

    await reopened.chooseAvatar(avatarID);

    const links = await playOffline(world, reopened, ['fight']);

    expect(signedOut).toStrictEqual({ kind: 'signed-out' });
    expect(burns).toStrictEqual(['done', 'in-use']);
    expect(readFights(links)[0]?.gearLines).toStrictEqual(collectItemLines(gear.sword));
  });
});

test('it proves a fight with an affix that the content dropped since, and keeps the lines of the item', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    await device.writeChoice({
      avatarID: world.id,
      kind: 'wear',
      body: { slot: 'body-armour', itemID: gear.vest.id },
    });

    const waiting = await playOffline(world, device, ['fight']);

    const content = buildGoldContent();

    await world.releaseContent({ ...content, items: { ...content.items, affixes: [] } });

    await goOnline(world, device);
    await waitForPay(world, 2);

    const later = await playOffline(world, device, ['fight']);

    await goOnline(world, device);

    const paid = await waitForPay(world, 3);

    const worn = [{ stat: 'fight/damage', amount: 1000 }, ...collectItemLines(gear.vest)];

    expect(gear.vest.affixes).toHaveLength(1);
    expect(readFights(waiting)[0]?.gearLines).toStrictEqual(worn);
    expect(readFights(later)[0]?.gearLines).toStrictEqual(worn);
    expect(paid).toHaveLength(3);
  });
});

test('it lands a choice and the end of its fight after the version expired', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    const avatarID = world.id;

    await device.startStage({ ...start, avatarID });
    await world.flush(device);

    const before = await world.read();

    // a check that is still running would lose its token when the days go by
    await until(async () => {
      const latest = await world.read();

      return latest.news.settledID === before.tipEntryID;
    });

    await device.prepareGear({ avatarID, itemID: gear.sword.id });

    world.connect(false);

    await device.writeChoice({
      avatarID,
      kind: 'wear',
      body: { slot: 'weapon', itemID: gear.sword.id },
    });

    const during = await readSaved(world);

    // the player stops, so nothing repeats on the version that runs out
    await device.leaveStage({
      avatarID,
      stageID: required(required(during.play.openStage).stageID),
    });

    const links = await world.store.readUnsent(avatarID);

    await world.close();
    await world.releaseContent(buildGoldContent());

    world.advance(259_200_000);

    const landed = await deliverLinks(world, links, before.lastStoredID);
    const paid = await waitForPay(world, 2);

    world.connect(true);

    const reopened = await world.open();

    await goOnline(world, reopened);

    const next = await playOffline(world, reopened, ['fight']);

    expect(links.map((link) => (link.kind === 'entry' ? link.entry.kind : 'step'))).toStrictEqual([
      'wear',
      'close-stage',
    ]);

    expect(landed.outcome).toStrictEqual({ kind: 'landed' });
    expect(paid).toHaveLength(2);
    expect(pickEntry(next, 0).version).toBe(3);
    expect(readFights(next)[0]?.gearLines).toStrictEqual(collectItemLines(gear.sword));
  });
});

test('it takes over during a fight after a choice, and goes on with both', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    const avatarID = world.id;

    await device.startStage({ ...start, avatarID });

    await device.writeChoice({
      avatarID,
      kind: 'wear',
      body: { slot: 'weapon', itemID: gear.sword.id },
    });

    await world.flush(device);

    const opened = await readSaved(world);
    const phone = await signInAs(world, 'phone');
    const answer = await device.signIn();
    const taken = await readSaved(world);
    const rights = await world.store.readRights(avatarID);
    const links = await playOffline(world, device, []);

    await until(async () => {
      world.advance(1000);

      const saved = await readSaved(world);

      return saved.play.openStage === null;
    });

    const next = await playOffline(world, device, ['fight']);

    await goOnline(world, device);

    const paid = await waitForPay(world, 3);

    expect(answer).toStrictEqual({ kind: 'signed-in' });
    expect(taken.play.openStage?.entryID).toBe(opened.play.openStage?.entryID);
    expect(taken.identity.historyID).not.toBe(opened.identity.historyID);

    expect(rights.map((right) => [right.itemID, right.state])).toStrictEqual([
      [gear.sword.id, 'ready'],
    ]);

    expect(phone.gear.map((fact) => fact.id)).toStrictEqual([gear.sword.id]);
    expect(links).toStrictEqual([]);
    expect(readFights(next)[0]?.gearLines).toStrictEqual(collectItemLines(gear.sword));
    expect(paid).toHaveLength(3);
    expect(world.told).toStrictEqual([]);
  });
});
