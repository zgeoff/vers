import { expect, onTestFinished, test } from 'bun:test';
import { startWorld } from '@vers/core-simulator';
import { fight } from '@vers/core-simulator/with-device';
import { buildGoldContent, withWaves } from '@vers/rules/fixtures';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';

async function setupTest() {
  const world = await startWorld(1);

  onTestFinished(() => world.stop());

  const gold = buildGoldContent();

  // every enemy drops all that it can, so each fight gives a sword and its price
  const content = {
    ...withWaves(gold, { waveCountMin: 1, waveCountMax: 1 }),
    drops: gold.drops.map((enemy) => ({
      enemy: enemy.enemy,
      gives: enemy.gives.map((drop) =>
        drop.chance < 1_000_000 ? { ...drop, chance: 1_000_000 } : drop,
      ),
    })),
  };

  const device = await world.open();

  await device.chooseAvatar(world.id);
  await world.releaseContent(content);
  await world.flush(device);

  for (const count of [1, 2, 3, 4]) {
    await fight(world, device);

    await waitFor(async () => {
      const paid = await world.scan();

      expect(paid).toHaveLength(count);
    });
  }

  const readGoods = async () => {
    const goods = await world.goods();

    return {
      items: goods.gear.map((row) => row.item),
      claws: goods.account.counts.find((count) => count.name === 'wolf-claw')?.amount ?? 0,
    };
  };

  const sharpen = (itemID: string) =>
    world.callFeature('crafting', 'craft', { itemID, craft: 'crafting/sharpen' });

  return { world, content, sharpen, readGoods };
}

test('it takes the new price after a release, and older gear keeps its stats', async () => {
  const ctx = await setupTest();
  const before = await ctx.readGoods();

  const [first, second] = before.items.filter(
    (item) => item.class === 'sword' && item.affixes.length === 0,
  );

  invariant(first && second);

  await ctx.sharpen(first.id);

  const sharpened = await ctx.readGoods();

  const items = ctx.content.items;

  await ctx.world.releaseContent({
    ...ctx.content,
    items: {
      ...items,
      bases: items.bases.map((base) =>
        base.class === 'sword'
          ? { ...base, lines: [{ stat: 'fight/damage', amount: 7000 }] }
          : base,
      ),
      affixes: items.affixes.map((affix) =>
        affix.name === 'keen'
          ? { ...affix, line: { stat: 'fight/damage', least: 9000, most: 9000 } }
          : affix,
      ),
      crafts: items.crafts.map((craft) => ({
        name: craft.name,
        title: craft.title,
        fits: craft.fits,
        price: [{ name: 'wolf-claw', amount: 2 }],
        change: { kind: 'add', affixes: ['keen'] },
      })),
    },
  });

  const released = await ctx.readGoods();

  await ctx.sharpen(second.id);

  const after = await ctx.readGoods();

  const made = after.items.find((item) => item.madeFrom.includes(second.id));

  expect(sharpened.claws).toBe(before.claws - 1);
  expect(released).toStrictEqual(sharpened);
  expect(after.claws).toBe(sharpened.claws - 2);

  expect(made).toStrictEqual({
    ...second,
    id: expect.any(String),
    affixes: [expect.objectContaining({ line: { stat: 'fight/damage', amount: 9000 } })],
    madeFrom: [second.id],
  });
});
