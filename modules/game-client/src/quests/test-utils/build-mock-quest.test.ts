import { expect, test } from 'bun:test';
import { buildMockQuest } from './build-mock-quest';

test('it builds a quest to take, with the fields that a test names', () => {
  expect(buildMockQuest({ state: 'taken' })).toStrictEqual({
    questID: 'five-wolves',
    title: 'Kill 5 wolves',
    gold: 25,
    state: 'taken',
    task: { kind: 'kills', amount: 5, kills: 0 },
  });
});
