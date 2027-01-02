import { expect, onTestFinished, test } from 'bun:test';
import { join } from 'node:path';
import { createWorld, runSchema } from '@vers/core-simulator/create-world';
import { contract } from '@vers/shop-contract';
import invariant from 'tiny-invariant';
import { z } from 'zod';

async function setupTest() {
  const world = await createWorld({ seed: 12 });

  onTestFinished(() => world.stop());

  const run = (step: unknown) => world.run(world.parse(step));

  const call = (name: string, sent: Readonly<Record<string, unknown>>) =>
    run({ kind: 'call', device: 'laptop', feature: 'shop', name, sent });

  // this seed's first fight drops a magic vest, which sells for twice the price of a common one
  const winDrop = async () => {
    await run({ kind: 'open-tab', device: 'laptop' });
    await run({ kind: 'start-fight', device: 'laptop', place: 0 });
    await run({ kind: 'pass-time', ms: 60_000 });
    await run({ kind: 'leave-fight', device: 'laptop' });
    await run({ kind: 'settle' });
  };

  return { world, run, call, winDrop };
}

test('it offers a won drop at its price, and buys it once', async () => {
  const ctx = await setupTest();

  await ctx.winDrop();

  const before = await ctx.world.read();
  const listed = await ctx.call('listOffers', { afterID: null });
  const sold = await ctx.call('sell', { itemID: 'drop-0' });
  const again = await ctx.call('sell', { itemID: 'drop-0' });
  const after = await ctx.world.read();
  const rules = await ctx.world.rest();

  const answered = z.object({ answer: z.unknown() });
  const schema = contract.listOffers['~orpc'].outputSchemas?.[0];
  const [won] = before.player.goods.gear;

  invariant(schema instanceof z.ZodType && won);

  expect(schema.parse(answered.parse(listed).answer)).toStrictEqual({
    offers: [{ itemID: won.item.id, base: won.item.base, price: 30 }],
    nextID: null,
  });

  expect(sold).toMatchObject({ kind: 'answered', answer: { kind: 'done' } });
  expect(again).toStrictEqual(sold);
  expect(after.player.goods.gear).toStrictEqual([]);

  expect(after.player.goods.account.counts).toContainEqual(
    expect.objectContaining({ name: 'gold', amount: 30 }),
  );

  expect(rules).toStrictEqual([]);
});

test('it loses and delays real replies, and buys the first drop once', async () => {
  const ctx = await setupTest();

  await ctx.winDrop();
  await ctx.run({ kind: 'lose-reply' });

  const lost = await ctx.call('sell', { itemID: 'drop-0' });
  const paid = await ctx.world.read();

  await ctx.run({ kind: 'delay-reply' });

  const delayed = await ctx.call('sell', { itemID: 'drop-0' });
  const waiting = await ctx.world.read();

  await ctx.run({ kind: 'pass-time', ms: 1 });

  const intervening = await ctx.world.read();

  await ctx.run({ kind: 'pass-time', ms: 1 });

  const released = await ctx.world.read();
  const rules = await ctx.world.rest();

  expect([lost, delayed]).toStrictEqual([null, null]);

  expect(paid.player.goods.account.counts).toContainEqual(
    expect.objectContaining({ name: 'gold', amount: 30 }),
  );

  expect([waiting.delayed, intervening.delayed, released.delayed]).toStrictEqual([
    true,
    true,
    false,
  ]);

  expect(intervening.atMs).toBe(waiting.atMs + 1);
  expect(released.player.goods).toStrictEqual(paid.player.goods);
  expect(ctx.world.batches.filter((batch) => batch.feature === 'shop')).toHaveLength(1);
  expect(rules).toStrictEqual([]);
});

test('it refuses a sale that names no item', async () => {
  const ctx = await setupTest();

  await ctx.run({ kind: 'open-tab', device: 'laptop' });

  const answer = await ctx.call('sell', { afterID: null });

  expect(answer).toStrictEqual({ kind: 'refused', reason: 'bad-input' });
});

test('it sells through a lost reply, a killed tab and a killed game', async () => {
  const saved: unknown = await Bun.file(
    join(import.meta.dir, 'saved/interrupted-sale.json'),
  ).json();

  const interrupted = runSchema.parse(saved);

  const world = await createWorld(interrupted);

  onTestFinished(() => world.stop());

  for (const step of interrupted.steps) {
    await world.run(step);
  }

  const rules = await world.rest();
  const state = await world.read();

  expect(state).toMatchObject({
    lostReplies: 1,
    restarts: ['game'],
    devices: { laptop: { unsent: { fights: 0, playedMs: 0 } } },
  });

  expect(state.player.rewards.length).toBeGreaterThanOrEqual(3);
  expect(world.duringPlay).toStrictEqual([]);
  expect(rules).toStrictEqual([]);
});
