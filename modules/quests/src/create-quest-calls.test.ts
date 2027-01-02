import { expect, test } from 'bun:test';
import { unbuilt } from '@vers/caller';
import type { CallingAvatar, FeatureLedger } from '@vers/feature';
import type { Account, Ask, Batch, LedgerAnswer } from '@vers/ledger-contract';
import { createQuestCalls } from './create-quest-calls';
import type { QuestRow } from './types';

interface Options {
  readonly counts?: Account['counts'];
  readonly rows?: Readonly<Record<string, QuestRow>>;

  // the batch that the ledger already holds
  readonly completedKey?: string;
}

function setupTest(options: Options = {}) {
  const rows = new Map(Object.entries(options.rows ?? {}));

  const batches: Array<Batch> = [];
  const done: LedgerAnswer = { kind: 'done', moved: [] };

  const player: CallingAvatar<QuestRow> = {
    avatarID: 'ada',
    rows: {
      read: (id) => rows.get(id) ?? null,
      update: (id, change) => {
        const next = change(rows.get(id) ?? null);

        if (next) {
          rows.set(id, next);
        }
      },
      list: unbuilt,
      updateAll: unbuilt,
    },
    readCompletion: (key) => {
      if (options.completedKey === key) {
        return Promise.resolve({ kind: 'completed', receipt: { kind: 'done', moved: [] } });
      }

      return Promise.resolve({ kind: 'absent' });
    },
    goods: {
      listGear: unbuilt,
      readAccount: () =>
        Promise.resolve({ economy: 'trade', changeNumber: 1, counts: options.counts ?? [] }),
    },
  };

  const state: { refusal: LedgerAnswer | null } = { refusal: null };

  const ledger: FeatureLedger = {
    readItems: unbuilt,
    readHold: unbuilt,
    listHolds: unbuilt,

    // like the real one, which asks for a yes before it looks at the goods
    submit: (batch) => {
      batches.push(batch);

      const isBurning = batch.moves.some((move) => move.kind === 'burn');

      if (isBurning && batch.consents.length === 0) {
        return Promise.resolve({ kind: 'refused', why: 'no-consent' });
      }

      return Promise.resolve(state.refusal ?? done);
    },
  };

  const calls = createQuestCalls({
    ledger,
    readItemContent: unbuilt,
    clock: { now: () => 50 },
  });

  const yes = { by: 'ada', signature: 'test', untilMs: 100 };

  return { calls, player, rows, batches, state, yes, done };
}

test('it lists a hand-in as paid when the service stopped before it kept that', async () => {
  const ctx = setupTest({
    rows: {
      'five-claws': { takenAtMs: 10, kills: 0, isPaid: false },
      'wolf-hunt': { takenAtMs: 10, kills: 0, isPaid: false },
    },
    completedKey: 'five-claws:ada:hand-in',
  });

  const answer = await ctx.calls.listQuests(ctx.player);

  const states = answer.quests.map((quest) => [quest.questID, quest.state]);

  expect(Object.fromEntries(states)).toMatchObject({ 'five-claws': 'paid', 'wolf-hunt': 'taken' });
  expect(ctx.rows.get('five-claws')).toStrictEqual({ takenAtMs: 10, kills: 0, isPaid: true });
});

test('it takes a quest once, and keeps its count when it is taken again', async () => {
  const ctx = setupTest({ rows: { 'five-wolves': { takenAtMs: 10, kills: 3, isPaid: false } } });

  const answer = await ctx.calls.take(ctx.player, { questID: 'five-wolves' });

  expect(answer).toStrictEqual({ kind: 'taken' });
  expect(ctx.rows.get('five-wolves')).toStrictEqual({ takenAtMs: 10, kills: 3, isPaid: false });
  expect(ctx.batches).toStrictEqual([]);
});

test('it gives the mark of a hunt, and takes the quest at that time', async () => {
  const ctx = setupTest();

  const answer = await ctx.calls.take(ctx.player, { questID: 'wolf-hunt' });

  expect(answer).toStrictEqual(ctx.done);
  expect(ctx.rows.get('wolf-hunt')).toStrictEqual({ takenAtMs: 50, kills: 0, isPaid: false });

  expect(ctx.batches).toStrictEqual([
    {
      key: 'wolf-hunt:ada:take',
      consents: [],
      moves: [
        {
          kind: 'give',
          from: { kind: 'faucet', reason: 'took wolf-hunt' },
          to: { kind: 'avatar', avatarID: 'ada' },
          goods: { items: [], counts: [{ name: 'wolf-hunt', amount: 1 }] },
        },
      ],
    },
  ]);
});

test('it takes no hunt when the ledger gives no mark', async () => {
  const ctx = setupTest();

  ctx.state.refusal = { kind: 'unknown' };

  const answer = await ctx.calls.take(ctx.player, { questID: 'wolf-hunt' });

  expect(answer).toStrictEqual({ kind: 'unknown' });
  expect(ctx.rows.size).toBe(0);
});

test('it sends the same batch each time that a finished quest is claimed', async () => {
  const ctx = setupTest({ rows: { 'five-wolves': { takenAtMs: 50, kills: 7, isPaid: false } } });

  const first = await ctx.calls.claim(ctx.player, { questID: 'five-wolves' });
  const second = await ctx.calls.claim(ctx.player, { questID: 'five-wolves' });

  expect([first, second]).toStrictEqual([ctx.done, ctx.done]);
  expect(ctx.batches).toHaveLength(2);
  expect(ctx.batches[1]).toStrictEqual(ctx.batches[0]);
  expect(ctx.rows.get('five-wolves')).toStrictEqual({ takenAtMs: 50, kills: 7, isPaid: true });
});

test('it refuses to pay a quest with 4 of its 5 kills', async () => {
  const ctx = setupTest({ rows: { 'five-wolves': { takenAtMs: 50, kills: 4, isPaid: false } } });

  const answer = await ctx.calls.claim(ctx.player, { questID: 'five-wolves' });

  expect(answer).toStrictEqual({ kind: 'not-finished' });
  expect(ctx.batches).toStrictEqual([]);
});

test('it refuses to pay a quest that the avatar never took', async () => {
  const ctx = setupTest({ counts: [{ name: 'wolf-claw', amount: 9, grantID: 'grant' }] });

  const claimed = await ctx.calls.claim(ctx.player, { questID: 'five-wolves' });
  const handed = await ctx.calls.handIn(ctx.player, { questID: 'five-claws', yes: null });

  expect([claimed, handed]).toStrictEqual([{ kind: 'not-taken' }, { kind: 'not-taken' }]);
  expect(ctx.batches).toStrictEqual([]);
});

test('it refuses 4 claws where the quest asks for 5', async () => {
  const ctx = setupTest({
    rows: { 'five-claws': { takenAtMs: 50, kills: 0, isPaid: false } },
    counts: [{ name: 'wolf-claw', amount: 4, grantID: 'grant' }],
  });

  const answer = await ctx.calls.handIn(ctx.player, { questID: 'five-claws', yes: null });

  expect(answer).toStrictEqual({ kind: 'not-finished' });
  expect(ctx.rows.get('five-claws')).toStrictEqual({ takenAtMs: 50, kills: 0, isPaid: false });
});

test('it asks the player before it takes 5 claws, then pays', async () => {
  const ctx = setupTest({
    rows: { 'five-claws': { takenAtMs: 50, kills: 0, isPaid: false } },
    counts: [{ name: 'wolf-claw', amount: 5, grantID: 'grant' }],
  });

  const asked = await ctx.calls.handIn(ctx.player, { questID: 'five-claws', yes: null });
  const paid = await ctx.calls.handIn(ctx.player, { questID: 'five-claws', yes: ctx.yes });

  const ask: Ask = {
    key: 'five-claws:ada:hand-in',
    moves: [
      {
        kind: 'burn',
        from: { kind: 'avatar', avatarID: 'ada' },
        goods: { items: [], counts: [{ name: 'wolf-claw', amount: 5 }] },
      },
      {
        kind: 'give',
        from: { kind: 'faucet', reason: 'paid five-claws' },
        to: { kind: 'avatar', avatarID: 'ada' },
        goods: { items: [], counts: [{ name: 'gold', amount: 25 }] },
      },
    ],
  };

  expect(asked).toStrictEqual({ kind: 'needs-yes', ask });
  expect(paid).toStrictEqual(ctx.done);
  expect(ctx.batches.at(-1)).toStrictEqual({ ...ask, consents: [ctx.yes] });
  expect(ctx.rows.get('five-claws')).toStrictEqual({ takenAtMs: 50, kills: 0, isPaid: true });
});

test('it refuses a head from an avatar without the mark of the hunt', async () => {
  const ctx = setupTest({
    rows: { 'wolf-hunt': { takenAtMs: 50, kills: 0, isPaid: false } },
    counts: [{ name: 'wolf-head', amount: 2, grantID: 'grant' }],
  });

  const answer = await ctx.calls.handIn(ctx.player, { questID: 'wolf-hunt', yes: null });

  expect(answer).toStrictEqual({ kind: 'not-finished' });
});

test('it answers each call only for the quests that it pays', async () => {
  const ctx = setupTest();

  const taken = await ctx.calls.take(ctx.player, { questID: 'gone' });
  const claimed = await ctx.calls.claim(ctx.player, { questID: 'five-claws' });
  const handed = await ctx.calls.handIn(ctx.player, { questID: 'five-wolves', yes: null });

  expect([taken, claimed, handed]).toStrictEqual([
    { kind: 'no-such-quest' },
    { kind: 'no-such-quest' },
    { kind: 'no-such-quest' },
  ]);
});
