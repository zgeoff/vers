import { expect, onTestFinished, test } from 'bun:test';
import { createWorld } from '../../create-world';

async function setupTest() {
  const world = await createWorld({ seed: 5 });

  onTestFinished(() => world.stop());

  return { world };
}

test('it ends the play under way, and waits until one more fight is paid', async () => {
  const ctx = await setupTest();

  await ctx.world.run({ kind: 'open-tab', device: 'laptop' });
  await ctx.world.run({ kind: 'start-fight', device: 'laptop', place: 0 });
  await ctx.world.run({ kind: 'set-connection', device: 'laptop', to: 'off' });
  await ctx.world.run({ kind: 'close-tab', device: 'laptop' });

  const answer = await ctx.world.run({ kind: 'earn-pay', device: 'laptop' });
  const seen = await ctx.world.read();

  expect(answer).toStrictEqual({ kind: 'paid' });
  expect(seen.player.rewards.length).toBeGreaterThanOrEqual(2);
  expect(seen.devices.laptop.unsent.fights).toBe(0);
});

test('it is paid for a fight after the time to play offline ran out', async () => {
  const ctx = await setupTest();

  await ctx.world.run({ kind: 'set-connection', device: 'laptop', to: 'off' });
  await ctx.world.run({ kind: 'open-tab', device: 'laptop' });
  await ctx.world.run({ kind: 'start-fight', device: 'laptop', place: 0 });
  await ctx.world.run({ kind: 'pass-time', ms: 7_200_000 });
  await ctx.world.run({ kind: 'pass-time', ms: 7_200_000 });
  await ctx.world.run({ kind: 'pass-time', ms: 7_200_000 });

  const answer = await ctx.world.run({ kind: 'earn-pay', device: 'laptop' });

  expect(answer).toStrictEqual({ kind: 'paid' });
});
