import { expect, test } from 'bun:test';
import { buildMockHit } from '../test-utils/build-mock-hit';
import { buildMockSnapshot } from '../test-utils/build-mock-snapshot';
import type { ShownStage } from '../types';
import { createFrameFeed } from './create-frame-feed';
import type { StageMoment } from './create-frame-feed';

function setupTest() {
  const shown: Array<ShownStage> = [];

  const feed = createFrameFeed({
    publishFrame: (_avatarID, stage) => {
      shown.push(stage);
    },
  });

  return {
    publish: (openEntryID: string, atMs: number, moments: ReadonlyArray<StageMoment>) => {
      feed.publish({
        avatarID: 'avatar-1',
        openEntryID,
        stageID: '0_0:0:0',
        closeID: null,
        fight: {
          readSnapshot: () => buildMockSnapshot({ atMs }),
          readOutcome: () => ({
            end: 'running',
            cause: null,
            atMs,
            total: { xp: 0, drops: [], figures: [] },
          }),
        },
        moments,
      });
    },
    readHits: () => shown.map((stage) => stage.hits.map((hit) => hit.lostMilli)),
  };
}

test('it shows each hit once, though every turn plays the fight from its start', () => {
  const ctx = setupTest();
  const first = buildMockHit(100, 1);
  const second = buildMockHit(150, 2);

  ctx.publish('entry-1', 100, [first]);
  ctx.publish('entry-1', 200, [first, second]);
  ctx.publish('entry-1', 300, [first, second]);

  expect(ctx.readHits()).toStrictEqual([[1], [2], []]);
});

test('it shows a hit at the first moment of a fight', () => {
  const ctx = setupTest();

  ctx.publish('entry-1', 0, [buildMockHit(0, 1)]);

  expect(ctx.readHits()).toStrictEqual([[1]]);
});

test('it drops the hits of a long gap, up to the last second', () => {
  const ctx = setupTest();

  ctx.publish('entry-1', 60_000, [
    buildMockHit(100, 1),
    buildMockHit(59_000, 2),
    buildMockHit(59_001, 3),
  ]);

  expect(ctx.readHits()).toStrictEqual([[3]]);
});

test('it starts again with the next fight', () => {
  const ctx = setupTest();

  ctx.publish('entry-1', 5000, []);
  ctx.publish('entry-2', 200, [buildMockHit(150, 4)]);

  expect(ctx.readHits()).toStrictEqual([[], [4]]);
});

test('it shows no number for a loss of life that is no hit', () => {
  const ctx = setupTest();

  ctx.publish('entry-1', 200, [
    {
      atUs: 100_000,
      kind: 'hurt',
      by: 'avatar-0',
      to: 'enemy-0',
      effect: 'bleeding',
      lost: { lostMilli: 5, leftMilli: 0 },
    },
  ]);

  expect(ctx.readHits()).toStrictEqual([[]]);
});
