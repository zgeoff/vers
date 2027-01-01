import { expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import type { Entry } from '@vers/chain';
import { mergeDeep } from '@zgeoff/std';
import { until, withDevice } from '../../with-device';
import { playOffline } from '../play-offline';
import { waitForPay } from '../wait-for-pay';
import { deliverLinks } from './deliver-links';
import { pickEntry } from './pick-entry';
import { rebuildHashes } from './rebuild-hashes';
import { rebuildLinks } from './rebuild-links';

// 60
test.each([
  { name: 'at another moment', change: { atMs: 1250 } },
  { name: 'with another result', change: { result: 'a'.repeat(64) } },
])('it holds a fight with a first step $name, though its end is honest', async (row) => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight']);

    const [opens, first, ...rest] = links;

    assert.ok(opens && first?.kind === 'step');

    const step = { ...first.step, ...row.change };
    const changed = rebuildLinks([opens, { kind: 'step', step }, ...rest], (entry) => entry);

    const reply = await deliverLinks(world, changed);

    expect(reply.outcome).toStrictEqual({ kind: 'landed' });

    await until(async () => {
      const latest = await world.read();

      return latest.news.isHeld || latest.news.settledID === latest.tipEntryID;
    });

    const opened = await world.read();
    const paid = await world.scan();

    expect(opened.news.isHeld).toBe(true);
    expect(paid).toStrictEqual([]);
  });
});

// Every ID and hash in the changed play is right, so only playing the fight again can tell.
// 23
test.each([
  { name: 'an XP one higher', role: 'closes', change: { stated: { core: { xp: 46 } } } },
  { name: 'an XP of zero', role: 'closes', change: { stated: { core: { xp: 0 } } } },
  { name: 'an XP below zero', role: 'closes', change: { stated: { core: { xp: -1 } } } },
  { name: 'an XP of 10¹²', role: 'closes', change: { stated: { core: { xp: 10 ** 12 } } } },
  { name: 'an XP in words', role: 'closes', change: { stated: { core: { xp: '45' } } } },
  {
    name: 'a kill too many',
    role: 'closes',
    change: { stated: { pay: { figures: [{ name: 'fight/kills', subject: 'wolf', amount: 3 }] } } },
  },
  {
    name: 'a drop too many',
    role: 'closes',
    change: { stated: { pay: { drops: [{ count: 3, enemy: 'wolf' }] } } },
  },
  {
    name: 'another seed',
    role: 'opens',
    change: { stated: { core: { openStage: { input: { seed: 'a'.repeat(32) } } } } },
  },
  {
    name: 'an easier enemy',
    role: 'opens',
    change: { stated: { core: { openStage: { input: { encounter: { waves: [[]] } } } } } },
  },
  {
    name: 'a stronger build',
    role: 'opens',
    change: {
      body: {
        build: {
          skills: [{ id: 'weapon', leastMilli: 15_001, mostMilli: 15_001, attackMs: 1250 }],
        },
      },
    },
  },
])('it holds a fight that states $name, and pays nothing for it', async (row) => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight']);
    const before = await world.goods();

    const changed = rebuildLinks(links, (entry) =>
      entry.role === row.role ? mergeDeep<Entry>(entry, row.change) : entry,
    );

    const reply = await deliverLinks(world, changed);

    expect(reply.outcome).toStrictEqual({ kind: 'landed' });

    await until(async () => {
      const latest = await world.read();

      return latest.news.isHeld || latest.news.settledID === latest.tipEntryID;
    });

    const opened = await world.read();
    const paid = await world.scan();
    const goods = await world.goods();

    expect(opened.news.isHeld).toBe(true);
    expect(paid).toStrictEqual([]);
    expect(goods).toStrictEqual(before);
  });
});

test('it refuses an XP that is not a whole number, and still pays the honest close', async () => {
  await withDevice({}, async (world, device) => {
    const links = await playOffline(world, device, ['fight']);

    const close = pickEntry(links, 3);
    const entry = rebuildHashes(mergeDeep<Entry>(close, { stated: { core: { xp: 45.5 } } }));

    // the honest close keeps its ID, so only the fraction makes the other one malformed
    expect(rebuildHashes(close)).toStrictEqual(close);

    const refused = await deliverLinks(world, [...links.slice(0, 3), { kind: 'entry', entry }]);

    expect(refused.outcome).toStrictEqual({ kind: 'never', reason: 'malformed', fromID: entry.id });

    const rest = await deliverLinks(world, links.slice(3), refused.lastStoredID);
    const paid = await waitForPay(world, 1);

    expect(rest.outcome).toStrictEqual({ kind: 'landed' });
    expect(paid.map((fight) => fight.xp)).toStrictEqual([45]);
  });
});
