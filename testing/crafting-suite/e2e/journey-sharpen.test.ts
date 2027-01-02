import { expect, onTestFinished, test } from 'bun:test';
import { createWorld } from '@vers/core-simulator/create-world';
import invariant from 'tiny-invariant';

async function setupTest() {
  // this seed's first fight drops a sword with no lines, and three claws
  const world = await createWorld({ seed: 24 });

  onTestFinished(() => world.stop());

  const run = (step: unknown) => world.run(world.parse(step));

  await run({ kind: 'open-tab', device: 'laptop' });
  await run({ kind: 'start-fight', device: 'laptop', place: 0 });
  await run({ kind: 'pass-time', ms: 60_000 });
  await run({ kind: 'leave-fight', device: 'laptop' });
  await run({ kind: 'settle' });

  const craft = () =>
    run({
      kind: 'call',
      device: 'laptop',
      feature: 'crafting',
      name: 'craft',
      sent: { itemID: 'drop-0', craft: 'crafting/sharpen' },
    });

  const readGoods = async () => {
    const state = await world.read();

    const goods = state.player.goods;

    return {
      items: goods.gear.map((row) => row.item),
      claws: goods.account.counts.find((count) => count.name === 'wolf-claw')?.amount ?? 0,
    };
  };

  return { world, run, craft, readGoods };
}

test('it adds one line for the price, and a craft sent twice happens once', async () => {
  const ctx = await setupTest();
  const before = await ctx.readGoods();
  const made = await ctx.craft();
  const again = await ctx.craft();
  const after = await ctx.readGoods();
  const rules = await ctx.world.rest();

  const [old] = before.items;

  invariant(old);

  expect(made).toMatchObject({ kind: 'answered', answer: { kind: 'done' } });
  expect(again).toStrictEqual(made);

  expect(after).toStrictEqual({
    items: [{ ...old, id: expect.any(String), affixes: [expect.anything()], madeFrom: [old.id] }],
    claws: before.claws - 1,
  });

  expect(ctx.world.batches.filter((batch) => batch.feature === 'crafting')).toHaveLength(1);
  expect(rules).toStrictEqual([]);
});

test('it loses a real reply, and takes the price once', async () => {
  const ctx = await setupTest();
  const before = await ctx.readGoods();

  await ctx.run({ kind: 'lose-reply' });

  const lost = await ctx.craft();
  const again = await ctx.craft();
  const after = await ctx.readGoods();
  const rules = await ctx.world.rest();

  expect(lost).toBeNull();
  expect(again).toMatchObject({ kind: 'answered', answer: { kind: 'done' } });
  expect(after.claws).toBe(before.claws - 1);
  expect(ctx.world.batches.filter((batch) => batch.feature === 'crafting')).toHaveLength(1);
  expect(rules).toStrictEqual([]);
});
