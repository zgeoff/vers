import { expect, onTestFinished, test } from 'bun:test';
import { createWorld } from '../../create-world';

async function setupTest() {
  const world = await createWorld({ seed: 1048 });

  onTestFinished(() => world.stop());

  await world.run({ kind: 'open-tab', device: 'laptop' });
  await world.run({ kind: 'start-fight', device: 'laptop', place: 0 });

  return { world };
}

test('it stops waiting on a fight that repeats, though its last fight is never paid', async () => {
  const ctx = await setupTest();

  await ctx.world.run({ kind: 'pass-time', ms: 7_200_000 });
  await ctx.world.run({ kind: 'pass-time', ms: 1 });

  const answer = await ctx.world.run({ kind: 'wait-for-pay', device: 'laptop' });
  const seen = await ctx.world.read();

  expect(answer).toStrictEqual({ kind: 'fight-open' });
  expect(seen.player.rewards).not.toBeEmpty();
});

test('it waits until every fight is paid, once the player has left', async () => {
  const ctx = await setupTest();

  await ctx.world.run({ kind: 'pass-time', ms: 60_000 });
  await ctx.world.run({ kind: 'leave-fight', device: 'laptop' });
  await ctx.world.run({ kind: 'pass-time', ms: 1000 });
  await ctx.world.run({ kind: 'leave-fight', device: 'laptop' });

  const answer = await ctx.world.run({ kind: 'wait-for-pay', device: 'laptop' });
  const seen = await ctx.world.read();

  expect(answer).toStrictEqual({ kind: 'paid' });
  expect(seen.devices.laptop.unsent.fights).toBe(0);
});
