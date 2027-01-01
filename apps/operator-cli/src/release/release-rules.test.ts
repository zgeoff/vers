import { expect, test } from 'bun:test';
import startingContent from '@vers/play/starting-content.json';
import { isContentDocument } from '@vers/rules/contract';
import invariant from 'tiny-invariant';
import { checkRelease } from './check-release';
import { releaseRules } from './release-rules';
import type { AddAnswer, ReleaseParts } from './types';

function setupTest() {
  const calls: Array<string> = [];
  const content: object = startingContent;

  invariant(isContentDocument(content));

  const buildParts = (answers: ReadonlyArray<AddAnswer>): ReleaseParts => {
    const waiting = [...answers];
    let number = 3;

    return {
      rulesFile: {
        hash: 'new',
        source: 'export {}',
        results: { shape: 1, lowestAppNumber: 0, chains: [], lastStates: {} },
      },
      readLive: () =>
        Promise.resolve({ number: number++, fileHash: 'old', contentVersion: String(number) }),
      readPublished: () => Promise.resolve({ live: content, earlier: [] }),
      checkContent: () => {
        calls.push('check');

        return [];
      },
      addVersion: (checkedAgainst) => {
        calls.push(`add over ${checkedAgainst}`);

        return Promise.resolve(waiting.shift() ?? { kind: 'not-checked' });
      },
      waitForRetry: () => {
        calls.push('wait');

        return Promise.resolve();
      },
    };
  };

  return { buildParts, calls };
}

test('it checks the live content again when a publish came first', async () => {
  const ctx = setupTest();
  const added = { kind: 'added', number: 5, contentVersion: '4' } as const;

  const answer = await releaseRules(ctx.buildParts([{ kind: 'stale', live: 4 }, added]));

  expect({ answer, calls: ctx.calls }).toStrictEqual({
    answer: added,
    calls: ['check', 'add over 3', 'check', 'add over 4'],
  });
});

test('it adds nothing when the live content fails on the rules', async () => {
  const ctx = setupTest();
  const failures = [{ where: null, reason: 'The content has no activities' }];

  const answer = await releaseRules({
    ...ctx.buildParts([]),
    checkContent: () => failures,
  });

  expect({ answer, calls: ctx.calls }).toStrictEqual({
    answer: { kind: 'content-fails', failures },
    calls: [],
  });
});

test('it checks content published before a hit had a range as the migration leaves it', async () => {
  const ctx = setupTest();
  const checked: Array<object> = [];

  const live: object = {
    contentVersion: '2',
    counted: [],
    stats: [{ name: 'fight/life', title: 'life', unit: 'points' }],
    items: { affixes: [], bases: [] },
    encounter: { archetypes: [], tuning: { difficultyScalingFactor: 1 } },
    gear: { slots: [], skills: [{ id: 'weapon', damageMilli: 14_000 }] },
  };

  invariant(isContentDocument(live));

  await checkRelease({
    ...ctx.buildParts([]),
    readPublished: () => Promise.resolve({ live, earlier: [] }),
    checkContent: (_, content) => {
      checked.push(content);

      return [];
    },
  });

  expect(checked).toStrictEqual([
    {
      contentVersion: '2',
      counted: [],
      avatar: { lines: [{ stat: 'fight/life', amount: 200_000, perLevel: 20_000 }] },
      stats: [{ name: 'fight/life', title: 'life', unit: 'points' }],
      items: { affixes: [], bases: [] },
      encounter: { archetypes: [], tuning: { growthPercent: 100 } },
      gear: { slots: [], skills: [{ id: 'weapon', leastMilli: 14_000, mostMilli: 14_000 }] },
    },
  ]);
});

test('it neither checks nor adds rules that are live', async () => {
  const ctx = setupTest();
  const live = { number: 3, fileHash: 'new', contentVersion: '2' };

  const answer = await releaseRules({
    ...ctx.buildParts([]),
    readLive: () => Promise.resolve(live),
  });

  expect({ answer, calls: ctx.calls }).toStrictEqual({
    answer: { kind: 'is-live', live },
    calls: [],
  });
});

test('it gives up while the replay service never answers', async () => {
  const ctx = setupTest();

  const answer = await releaseRules(ctx.buildParts([]));

  expect({ answer, calls: ctx.calls }).toStrictEqual({
    answer: { kind: 'not-checked' },
    calls: [
      ...[3, 4, 5, 6, 7].flatMap((number) => ['check', `add over ${number}`, 'wait']),
      'check',
    ],
  });
});

test('it finds the rules live when the game added them on its own retry', async () => {
  const ctx = setupTest();
  const live = { number: 4, fileHash: 'new', contentVersion: '4' };
  const parts = ctx.buildParts([{ kind: 'not-checked' }]);

  const answer = await releaseRules({
    ...parts,
    readLive: () => (ctx.calls.includes('wait') ? Promise.resolve(live) : parts.readLive()),
  });

  expect({ answer, calls: ctx.calls }).toStrictEqual({
    answer: { kind: 'is-live', live },
    calls: ['check', 'add over 3', 'wait'],
  });
});

test('it finds the rules live when the game added them after the last try', async () => {
  const ctx = setupTest();
  const live = { number: 8, fileHash: 'new', contentVersion: '8' };
  const parts = ctx.buildParts([]);

  const answer = await releaseRules({
    ...parts,
    readLive: () =>
      ctx.calls.filter((call) => call === 'wait').length === 5
        ? Promise.resolve(live)
        : parts.readLive(),
  });

  expect(answer).toStrictEqual({ kind: 'is-live', live });
});
