import { expect, onTestFinished, test } from 'bun:test';
import { unbuilt } from '@vers/caller';
import type { Batch, LedgerAnswer } from '@vers/ledger-contract';
import { openTestFile } from '../test-utils/open-test-file';
import { clearRemovedFeatures } from './clear-removed-features';
import { createHoldReleaser } from './create-hold-releaser';

// a market that was removed while the game held a sword and an axe for it
function setupTest() {
  const file = openTestFile().file;
  const clock = { nowMs: 1000 };

  const held = new Set(['axe', 'sword']);

  const sent: Array<string> = [];
  const lost = { replies: 0 };
  const removals: Record<string, number> = { market: 1 };

  onTestFinished(file.close);
  clearRemovedFeatures(file, removals);

  const submit = (batch: Batch): Promise<LedgerAnswer> => {
    const [move] = batch.moves;

    if (move?.kind !== 'release') {
      throw new Error('A removed feature can only release');
    }

    sent.push(batch.key);
    held.delete(move.holdID);

    if (lost.replies > 0) {
      lost.replies -= 1;

      return Promise.resolve({ kind: 'unknown' });
    }

    return Promise.resolve({ kind: 'done', moved: [] });
  };

  // each start of the features service makes one
  const create = (names: ReadonlyArray<string>, removed = removals) =>
    createHoldReleaser({
      file,
      clock: { now: () => clock.nowMs },
      removals: removed,
      names: new Set(names),
      openLedger: (feature) => ({
        submit,
        readItems: unbuilt,
        readHold: unbuilt,
        listHolds: (afterID) => {
          if (feature !== 'market') {
            return Promise.reject(new Error('Unknown ledger feature'));
          }

          const open = [...held]
            .filter((holdID) => afterID === null || holdID > afterID)
            .map((holdID) => ({
              economy: 'trade',
              holdID,
              owner: { kind: 'avatar' as const, avatarID: 'ada' },
              itemID: holdID,
              terms: [],
              endedAtMs: null,
            }));

          return Promise.resolve(open);
        },
      }),
    });

  return { clock, held, sent, lost, create };
}

test('it gives back the holds of one name while the game refuses another', async () => {
  const ctx = setupTest();

  // the game knows no guild, so it refuses every question about one
  const releaser = ctx.create([], { guild: 1, market: 1 });

  await expect(releaser.next()).rejects.toThrow(AggregateError);

  expect([...ctx.held]).toStrictEqual([]);
});

test('it gives back each item that a removed feature held', async () => {
  const ctx = setupTest();

  await ctx.create([]).next();

  expect([ctx.sent, [...ctx.held]]).toStrictEqual([['removed 1 axe', 'removed 1 sword'], []]);
});

test('it tries again soon when the game gives no answer', async () => {
  const ctx = setupTest();
  const releaser = ctx.create([]);

  ctx.lost.replies = 1;

  await releaser.next();

  ctx.clock.nowMs += 10_000;

  await releaser.next();

  expect(ctx.sent).toStrictEqual(['removed 1 axe', 'removed 1 sword']);
});

test('it looks again every hour, because a restored game can hold the item again', async () => {
  const ctx = setupTest();
  const releaser = ctx.create([]);

  await releaser.next();

  ctx.held.add('sword');

  ctx.clock.nowMs += 3_599_999;

  await releaser.next();

  const beforeTheHour = ctx.sent.length;

  ctx.clock.nowMs += 1;

  await releaser.next();

  expect([beforeTheHour, ctx.sent.length, [...ctx.held]]).toStrictEqual([2, 3, []]);
});

test('it keeps a feature that took the name waiting until the old holds are gone', async () => {
  const ctx = setupTest();
  const releaser = ctx.create(['market']);
  const before = releaser.isWaiting('market');

  await releaser.next();

  expect([before, releaser.isWaiting('market')]).toStrictEqual([true, false]);
});

test('it never releases a hold of the feature that took the name', async () => {
  const ctx = setupTest();

  await ctx.create(['market']).next();

  ctx.held.add('listing of the new market');

  const restarted = ctx.create(['market']);

  ctx.clock.nowMs += 3_600_000;

  await restarted.next();

  expect([restarted.isWaiting('market'), [...ctx.held]]).toStrictEqual([
    false,
    ['listing of the new market'],
  ]);
});

test('it keeps no feature waiting whose name was never removed', () => {
  const ctx = setupTest();

  expect(ctx.create(['shop']).isWaiting('shop')).toBe(false);
});
