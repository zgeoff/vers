import { expect, onTestFinished, test } from 'bun:test';
import assert from 'node:assert/strict';
import { buildEntry } from '@vers/chain';
import { createWorld } from '../../create-world';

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
  const source = await setupTest();

  await source.run({ kind: 'open-tab', device: 'laptop' });
  await source.run({ kind: 'earn-pay' });

  const deliveries = source.world.deliveries;
  const links = deliveries.flatMap((delivery) => delivery.input.links);
  const sent = deliveries.find((delivery) => delivery.input.links.length > 0)?.input;

  await source.world.stop();

  const end = links.findIndex((link) => link.kind === 'entry' && link.entry.role === 'closes');
  const close = links[end];

  assert.ok(sent && close?.kind === 'entry');

  const altered = buildEntry({
    ...close.entry,
    stated: {
      ...close.entry.stated,
      pay: { drops: [{ enemy: 'wolf', count: 90 }], marks: [], figures: [] },
    },
  });

  // the same seed gives this world the same avatar, with the same history
  const ctx = await setupTest();

  await ctx.run({ kind: 'open-tab', device: 'laptop' });

  await ctx.world.callGame((client) =>
    client.deliver({
      ...sent,
      links: [...links.slice(0, end), { kind: 'entry', entry: altered }],
    }),
  );

  const broken = await ctx.world.rest();

  expect(ctx.world.wrongProofs).toStrictEqual([altered.id]);
  expect(broken).toContain('fight-half-paid');
});
