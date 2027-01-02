import { expect, onTestFinished, test } from 'bun:test';
import { checkWorld } from '../../check-world';
import { createWorld } from '../../create-world';
import { startWorld } from '../../start-world';

async function setupTest() {
  const world = await createWorld({ kind: 'offline', seed: 12 });

  onTestFinished(() => world.stop());

  return { world, run: (step: unknown) => world.run(world.parse(step)) };
}

test('it pays a fight and its drop with no service to prove it', async () => {
  const ctx = await setupTest();

  await ctx.run({ kind: 'open-tab', device: 'laptop' });

  const paid = await ctx.run({ kind: 'earn-pay' });
  const state = await ctx.world.read();
  const rules = await ctx.world.rest();

  expect(paid).toStrictEqual({ kind: 'paid' });
  expect(state.player.rewards).not.toBeEmpty();
  expect(state.player.goods.gear).toHaveLength(1);
  expect(rules).toStrictEqual([]);
});

test('it pays a fight once after the game worker died in the middle of a save', async () => {
  const ctx = await setupTest();

  await ctx.run({ kind: 'open-tab', device: 'laptop' });
  await ctx.run({ kind: 'kill-service', service: 'game', afterSaves: 1 });
  await ctx.run({ kind: 'earn-pay' });

  const rules = await ctx.world.rest();
  const state = await ctx.world.read();

  expect(state.restarts).toStrictEqual(['game']);
  expect(state.player.rewards).not.toBeEmpty();
  expect(rules).toStrictEqual([]);
});

test('it plays on the rules and the content that an update of the app brings', async () => {
  const ctx = await setupTest();

  await ctx.run({ kind: 'open-tab', device: 'laptop' });

  const content = await ctx.run({ kind: 'ship-update', part: 'content' });
  const rules = await ctx.run({ kind: 'ship-update', part: 'rules' });
  const paid = await ctx.run({ kind: 'earn-pay' });
  const broken = await ctx.world.rest();

  expect([content, rules, paid]).toStrictEqual([
    { kind: 'shipped' },
    { kind: 'shipped' },
    { kind: 'paid' },
  ]);

  expect(broken).toStrictEqual([]);
});

test('it refuses a step that a completely offline player has no way to take', async () => {
  const ctx = await setupTest();

  expect(() => ctx.world.parse({ kind: 'sign-out', device: 'laptop' })).toThrow(
    'An offline world has no sign-out',
  );
});

test('it finds a pay that a replay would not prove', async () => {
  const world = await startWorld(12, { kind: 'offline' });

  onTestFinished(() => world.stop());

  const broken = await checkWorld({ ...world, wrongProofs: ['an-entry'] }, 'now');

  expect(broken).toStrictEqual([
    { rule: 'fight-half-paid', detail: 'a replay proves another pay' },
  ]);
});
