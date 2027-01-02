import { expect, onTestFinished, test } from 'bun:test';
import { createWorld } from '@vers/core-simulator/create-world';
import { waitFor } from '@zgeoff/testing';

// a world whose only feature is the market
async function setupTest() {
  const registration: Parameters<typeof createWorld>[0]['registration'] = {
    names: ['trading'],
    removals: {},
  };

  const world = await createWorld({ seed: 21, registration });

  onTestFinished(() => world.stop());

  const run = (step: unknown) => world.run(world.parse(step));

  const call = (name: string, sent: Readonly<Record<string, unknown>>) =>
    run({ kind: 'call', device: 'laptop', feature: 'trading', name, sent });

  const readGear = async () => {
    const state = await world.read();

    return state.player.goods.gear;
  };

  // the first fight of this seed drops one vest
  const winDrop = async () => {
    await run({ kind: 'open-tab', device: 'laptop' });
    await run({ kind: 'start-fight', device: 'laptop', place: 0 });
    await run({ kind: 'pass-time', ms: 60_000 });
    await run({ kind: 'leave-fight', device: 'laptop' });
    await run({ kind: 'settle' });
  };

  return { world, registration, run, call, readGear, winDrop };
}

test('it shows a listing to another avatar with no other feature', async () => {
  const ctx = await setupTest();

  await ctx.winDrop();

  const buyerID = await ctx.world.createSecondAvatar();
  const listed = await ctx.call('putUp', { itemID: 'drop-0', price: 50 });
  const shown = await ctx.world.callFeature('trading', 'browse', { afterID: null }, buyerID);
  const rules = await ctx.world.rest();

  expect([listed, shown]).toMatchObject([
    { kind: 'answered', answer: { kind: 'done' } },
    { kind: 'answered', answer: { offers: [{ item: { base: 'leather-vest' }, price: 50 }] } },
  ]);

  expect(rules).toStrictEqual([]);
});

test('it gives a listed item back once the market is removed', async () => {
  const ctx = await setupTest();

  await ctx.winDrop();

  const before = await ctx.readGear();

  await ctx.call('putUp', { itemID: 'drop-0', price: 50 });

  const during = await ctx.readGear();

  ctx.registration.names = [];
  ctx.registration.removals = { trading: 1 };

  await ctx.run({ kind: 'kill-service', service: 'features', afterSaves: 0 });

  // the loop that releases the holds runs in real time
  await waitFor(async () => {
    const after = await ctx.readGear();

    expect(after).toStrictEqual(before);
  });

  const rules = await ctx.world.rest();

  expect([before, during]).toMatchObject([
    [{ kind: 'free' }],
    [{ kind: 'held', feature: 'trading' }],
  ]);

  expect(rules).toStrictEqual([]);
});
