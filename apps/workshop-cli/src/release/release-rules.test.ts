import { expect, test } from 'bun:test';
import { releaseRules } from './release-rules';
import type { ReleaseParts } from './release-rules';

type AddAnswer = Awaited<ReturnType<ReleaseParts['addVersion']>>;

function setupTest() {
  const calls: Array<string> = [];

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
      checkLiveContent: () => {
        calls.push('check');

        return Promise.resolve({ failures: [] });
      },
      addVersion: (checkedAgainst) => {
        calls.push(`add over ${checkedAgainst}`);

        return Promise.resolve(waiting.shift() ?? { kind: 'not-checked' });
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
    checkLiveContent: () => Promise.resolve({ failures }),
  });

  expect({ answer, calls: ctx.calls }).toStrictEqual({
    answer: { kind: 'content-fails', failures },
    calls: [],
  });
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

  expect(answer).toStrictEqual({ kind: 'not-checked' });
  expect(ctx.calls.filter((call) => call.startsWith('add'))).toHaveLength(5);
});
