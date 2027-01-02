import { expect, onTestFinished, test } from 'bun:test';
import { createWorld } from '@vers/core-simulator/create-world';
import { waitFor } from '@zgeoff/testing';

async function setupTest() {
  const world = await createWorld({ seed: 12 });

  onTestFinished(() => world.stop());

  const run = (step: unknown) => world.run(world.parse(step));

  const call = (name: string, sent: Readonly<Record<string, unknown>>) =>
    run({ kind: 'call', device: 'laptop', feature: 'trading', name, sent });

  // the first fight of this seed drops one vest
  const winDrop = async () => {
    await run({ kind: 'open-tab', device: 'laptop' });
    await run({ kind: 'start-fight', device: 'laptop', place: 0 });
    await run({ kind: 'pass-time', ms: 60_000 });
    await run({ kind: 'leave-fight', device: 'laptop' });
    await run({ kind: 'settle' });
  };

  return { world, run, call, winDrop };
}

test('it gives an unsold drop back after a day, through a restart, and can list it again', async () => {
  const ctx = await setupTest();

  await ctx.winDrop();

  const listed = await ctx.call('putUp', { itemID: 'drop-0', price: 50 });
  const open = await ctx.call('readMine', {});

  await ctx.run({ kind: 'kill-service', service: 'features', afterSaves: 0 });
  await ctx.run({ kind: 'pass-time', ms: 25 * 3_600_000 });

  // the loop that ends a listing follows the host's own clock
  await waitFor(async () => {
    const ended = await ctx.call('readMine', {});

    expect(ended).toMatchObject({ answer: { listings: [{ state: 'ran-out', price: 50 }] } });
  });

  const again = await ctx.call('putUp', { itemID: 'drop-0', price: 40 });
  const rules = await ctx.world.rest();

  expect([listed, open, again]).toMatchObject([
    { kind: 'answered', answer: { kind: 'done' } },
    { kind: 'answered', answer: { listings: [{ state: 'open', price: 50 }] } },
    { kind: 'answered', answer: { kind: 'done' } },
  ]);

  expect(rules).toStrictEqual([]);
});

test('it sets a drop aside once, though the answer to its seller is lost', async () => {
  const ctx = await setupTest();

  await ctx.winDrop();
  await ctx.run({ kind: 'lose-reply' });

  const lost = await ctx.call('putUp', { itemID: 'drop-0', price: 50 });
  const again = await ctx.call('putUp', { itemID: 'drop-0', price: 50 });
  const mine = await ctx.call('readMine', {});
  const rules = await ctx.world.rest();

  expect([lost, again, mine]).toMatchObject([
    null,
    { kind: 'answered', answer: { kind: 'done' } },
    { kind: 'answered', answer: { listings: [{ state: 'open', price: 50 }] } },
  ]);

  expect(ctx.world.batches.filter((batch) => batch.feature === 'trading')).toHaveLength(1);
  expect(rules).toStrictEqual([]);
});
