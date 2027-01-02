import { expect, onTestFinished, test } from 'bun:test';
import { createWorld } from '@vers/core-simulator/create-world';
import type { contract } from '@vers/quests-contract';
import { waitFor } from '@zgeoff/testing';
import { z } from 'zod';

async function setupTest() {
  const world = await createWorld({ seed: 12 });

  onTestFinished(() => world.stop());

  const run = (step: unknown) => world.run(world.parse(step));

  const call = async (name: keyof typeof contract, sent: Readonly<Record<string, unknown>>) => {
    const result = await run({ kind: 'call', device: 'laptop', feature: 'quests', name, sent });

    return z.object({ answer: z.unknown() }).parse(result).answer;
  };

  const readCount = async (name: string) => {
    const state = await world.read();

    return state.player.goods.account.counts.find((count) => count.name === name)?.amount ?? 0;
  };

  // the kit reads a paid fight in real time
  const waitForKills = (questID: string, kills: number) =>
    waitFor(async () => {
      const answer = await call('listQuests', {});

      expect(answer).toMatchObject({
        quests: expect.toIncludeAnyMembers([
          expect.objectContaining({ questID, task: { kind: 'kills', amount: 5, kills } }),
        ]),
      });
    });

  await run({ kind: 'open-tab', device: 'laptop' });

  return { world, run, call, readCount, waitForKills };
}

test('it pays a claim that is sent twice once', async () => {
  const ctx = await setupTest();

  await ctx.call('take', { questID: 'five-wolves' });

  const early = await ctx.call('claim', { questID: 'five-wolves' });

  await ctx.run({ kind: 'earn-pay' });
  await ctx.run({ kind: 'earn-pay' });
  await ctx.run({ kind: 'earn-pay' });
  await ctx.waitForKills('five-wolves', 5);

  const first = await ctx.call('claim', { questID: 'five-wolves' });
  const second = await ctx.call('claim', { questID: 'five-wolves' });
  const gold = await ctx.readCount('gold');
  const rules = await ctx.world.rest();

  expect(early).toStrictEqual({ kind: 'not-finished' });

  expect(first).toStrictEqual({
    kind: 'done',
    moved: [
      {
        kind: 'count',
        count: { name: 'gold', amount: 25 },
        from: null,
        to: { kind: 'avatar', avatarID: expect.any(String) },
      },
    ],
  });

  expect(second).toStrictEqual(first);
  expect(gold).toBe(25);
  expect(rules).toStrictEqual([]);
});

test('it pays once when the reply to a claim is lost', async () => {
  const ctx = await setupTest();

  await ctx.call('take', { questID: 'five-wolves' });
  await ctx.run({ kind: 'earn-pay' });
  await ctx.run({ kind: 'earn-pay' });
  await ctx.run({ kind: 'earn-pay' });
  await ctx.waitForKills('five-wolves', 5);
  await ctx.run({ kind: 'lose-reply' });

  const lost = await ctx.run({
    kind: 'call',
    device: 'laptop',
    feature: 'quests',
    name: 'claim',
    sent: { questID: 'five-wolves' },
  });

  const again = await ctx.call('claim', { questID: 'five-wolves' });
  const gold = await ctx.readCount('gold');

  expect(lost).toBeNull();

  expect(again).toStrictEqual({
    kind: 'done',
    moved: [
      {
        kind: 'count',
        count: { name: 'gold', amount: 25 },
        from: null,
        to: { kind: 'avatar', avatarID: expect.any(String) },
      },
    ],
  });

  expect(gold).toBe(25);
});

test('it drops a head only for a fight that starts on the hunt, and burns both at the hand-in', async () => {
  const ctx = await setupTest();

  await ctx.run({ kind: 'earn-pay' });

  const before = await ctx.readCount('wolf-head');

  await ctx.call('take', { questID: 'wolf-hunt' });
  await ctx.run({ kind: 'earn-pay' });
  await ctx.run({ kind: 'earn-pay' });

  const during = await ctx.readCount('wolf-head');
  const paid = await ctx.call('handIn', { questID: 'wolf-hunt' });

  await ctx.run({ kind: 'earn-pay' });

  const after = await ctx.readCount('wolf-head');
  const hunt = await ctx.readCount('wolf-hunt');
  const gold = await ctx.readCount('gold');

  const player = { kind: 'avatar', avatarID: expect.any(String) };

  expect(before).toBe(0);
  expect(during).toBe(1);

  expect(paid).toStrictEqual({
    kind: 'done',
    moved: [
      { kind: 'count', count: { name: 'wolf-head', amount: 1 }, from: player, to: null },
      { kind: 'count', count: { name: 'wolf-hunt', amount: 1 }, from: player, to: null },
      { kind: 'count', count: { name: 'gold', amount: 100 }, from: null, to: player },
    ],
  });

  expect(after).toBe(0);
  expect([hunt, gold]).toStrictEqual([0, 100]);
});

test('it plays the hunt with no connection, and pays the heads once it is back', async () => {
  const ctx = await setupTest();

  await ctx.call('take', { questID: 'wolf-hunt' });
  await ctx.run({ kind: 'set-connection', device: 'laptop', to: 'off' });
  await ctx.run({ kind: 'start-fight', device: 'laptop', place: 0 });
  await ctx.run({ kind: 'pass-time', ms: 60_000 });
  await ctx.run({ kind: 'leave-fight', device: 'laptop' });

  const offline = await ctx.readCount('wolf-head');

  await ctx.run({ kind: 'set-connection', device: 'laptop', to: 'on' });
  await ctx.run({ kind: 'settle' });

  const online = await ctx.readCount('wolf-head');
  const rules = await ctx.world.rest();

  expect(online).toBeGreaterThan(offline);
  expect(rules).toStrictEqual([]);
});
