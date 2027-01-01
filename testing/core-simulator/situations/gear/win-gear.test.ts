import { expect, test } from 'bun:test';
import { buildContent, buildGoldContent } from '@vers/rules/fixtures';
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
import { winDrops } from './win-drops';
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

// The device here lies: it tells the game that it gave the sword back, and fights with it all the same.
test('it takes no fight in a sword that the avatar gave back and then sold', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    const avatarID = world.id;
    const itemID = gear.sword.id;

    await device.prepareGear({ avatarID, itemID });

    const before = await world.read();
    const saved = await readSaved(world);
    const rights = await world.store.readRights(avatarID);

    world.connect(false);

    await device.writeChoice({ avatarID, kind: 'wear', body: { slot: 'weapon', itemID } });

    const links = await playOffline(world, device, ['fight']);

    const historyID = saved.identity.historyID;
    const rightID = required(rights[0]).rightID;
    const returned = { avatarID, deviceID: 'laptop', historyID, itemID, rightID };

    await world.callGame((game) => game.returnGear(returned));

    const sold = await burnItem(world, itemID);
    const reply = await deliverLinks(world, links, before.lastStoredID);

    expect(sold).toBe('done');

    expect(reply.outcome).toStrictEqual({
      kind: 'never',
      reason: 'fact-lost',
      fromID: pickEntry(links, 0).id,
    });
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

test('it fights in a helmet and two rings that only the content names, online and offline, and gets paid', async () => {
  await withDevice({}, async (world, device) => {
    const content = buildGoldContent();
    const ring = { slots: 1, lines: [{ stat: 'fight/damage' as const, amount: 500 }] };
    const finds = ['cap', 'copper-ring', 'silver-ring'];

    const won = await winDrops(world, device, {
      ...content,
      items: {
        ...content.items,
        rarities: content.items.rarities.filter((rarity) => rarity.most === 0),
        bases: [
          ...content.items.bases,
          {
            name: 'cap',
            title: 'Cap',
            class: 'helmet',
            slots: 1,
            lines: [{ stat: 'fight/life', amount: 3000 }],
          },
          { ...ring, name: 'copper-ring', title: 'Copper ring', class: 'ring' },
          { ...ring, name: 'silver-ring', title: 'Silver ring', class: 'ring' },
        ],
      },
      gear: {
        ...content.gear,
        slots: [
          ...content.gear.slots,
          { id: 'helmet', title: 'Helmet', takes: ['helmet'], emptyLines: [] },
          { id: 'ring-1', title: 'Left ring', takes: ['ring'], emptyLines: [] },
          { id: 'ring-2', title: 'Right ring', takes: ['ring'], emptyLines: [] },
        ],
      },
      drops: [
        {
          enemy: 'wolf',
          gives: finds.map((name) => ({ kind: 'item', name, chance: 1, needs: null })),
        },
      ],
    });

    const cap = required(won.find((item) => item.base === 'cap'));
    const copper = required(won.find((item) => item.base === 'copper-ring'));
    const silver = required(won.find((item) => item.base === 'silver-ring'));
    const tap = { avatarID: world.id, kind: 'wear' } as const;

    const answers = [
      await device.writeChoice({ ...tap, body: { slot: 'helmet', itemID: cap.id } }),
      await device.writeChoice({ ...tap, body: { slot: 'ring-1', itemID: copper.id } }),
      await device.writeChoice({ ...tap, body: { slot: 'ring-2', itemID: silver.id } }),
    ];

    await world.flush(device);

    await fight(world, device);
    await waitForPay(world, 2);

    const online = world.deliveries.flatMap((delivery) => delivery.input.links);

    const offline = await playOffline(world, device, ['fight']);

    await goOnline(world, device);

    const paid = await waitForPay(world, 3);

    const worn = [
      { itemID: cap.id, class: 'helmet' },
      { itemID: copper.id, class: 'ring' },
      { itemID: silver.id, class: 'ring' },
    ];

    // the two rings together save a hit of the starting weapon
    const ringed = {
      gearLines: [
        { stat: 'fight/damage', amount: 1000 },
        { stat: 'fight/life', amount: 3000 },
        { stat: 'fight/damage', amount: 500 },
        { stat: 'fight/damage', amount: 500 },
      ],
      skillID: 'weapon',
      playedMs: 1251,
    };

    expect(answers).toStrictEqual([{ kind: 'written' }, { kind: 'written' }, { kind: 'written' }]);
    expect(readFights(online)[1]).toStrictEqual(ringed);
    expect(readFights(offline)).toStrictEqual([ringed]);
    expect(paid).toHaveLength(3);
    expect(world.reports.slice(-2).map((report) => report.worn)).toStrictEqual([worn, worn]);
    expect(world.told).toStrictEqual([]);
  });
});

test('it lets the vest leave once a fight is proved on content that took its slot away', async () => {
  await withDevice({}, async (world, device) => {
    const gear = await winGear(world, device);

    const content = buildGoldContent();
    const tap = { avatarID: world.id, kind: 'wear' } as const;

    await device.writeChoice({ ...tap, body: { slot: 'weapon', itemID: gear.sword.id } });
    await device.writeChoice({ ...tap, body: { slot: 'body-armour', itemID: gear.vest.id } });
    await world.flush(device);

    // the release restarts the game, and a check that it cuts off waits for a retry on the world's clock
    await until(async () => {
      const latest = await world.read();

      return latest.news.settledID === latest.tipEntryID;
    });

    // content passes the check of a publish only when nothing in it drops a class that no slot takes
    await world.releaseContent(
      buildContent({
        ...content,
        items: {
          ...content.items,
          bases: content.items.bases.filter((base) => base.class !== 'body-armour'),
          affixes: content.items.affixes.filter((affix) => !affix.fits.includes('body-armour')),
        },
        gear: {
          ...content.gear,
          slots: content.gear.slots.filter((slot) => slot.id !== 'body-armour'),
        },
        drops: [],
      }),
    );

    const worn = await burnItem(world, gear.vest.id);

    await world.flush(device);

    const links = await playOffline(world, device, ['fight']);

    await goOnline(world, device);

    const paid = await waitForPay(world, 2);

    // the device gives the vest back with its next call after the fight landed
    await goOnline(world, device);

    await until(async () => {
      const burnt = await burnItem(world, gear.vest.id);

      return burnt === 'done';
    });

    const sword = await burnItem(world, gear.sword.id);

    expect([worn, sword]).toStrictEqual(['in-use', 'in-use']);
    expect(readFights(links)[0]?.gearLines).toStrictEqual(collectItemLines(gear.sword));
    expect(paid).toHaveLength(2);
    expect(world.told).toStrictEqual([]);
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
