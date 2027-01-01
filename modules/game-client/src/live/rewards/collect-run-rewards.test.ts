import { expect, test } from 'bun:test';
import { collectRunRewards } from './collect-run-rewards';

test.each([
  {
    title: 'each fight that ended on the node',
    closedAt: [
      ['c', 'here'],
      ['b', 'here'],
      ['a', 'there'],
    ],
    given: ['c', 'b'],
  },
  {
    title: 'a fight between them that ended while the page was hidden',
    closedAt: [
      ['c', 'here'],
      ['a', 'here'],
    ],
    given: ['c', 'b', 'a'],
  },
  {
    title: 'no fight of a run on the node before one elsewhere',
    closedAt: [
      ['c', 'here'],
      ['b', 'there'],
      ['a', 'here'],
    ],
    given: ['c'],
  },
  {
    title: 'no fight from before the first that the page saw',
    closedAt: [['c', 'here']],
    given: ['c'],
  },
  { title: 'the newest alone when the page saw none of them', closedAt: [], given: ['c'] },
  {
    title: 'nothing while every fight was elsewhere',
    closedAt: [
      ['c', 'there'],
      ['b', 'there'],
      ['a', 'there'],
    ],
    given: [],
  },
] satisfies ReadonlyArray<{
  title: string;
  closedAt: ReadonlyArray<[string, string]>;
  given: ReadonlyArray<string>;
}>)('it gives $title', (row) => {
  const rewards = ['c', 'b', 'a'].map((entryID) => ({ entryID, xp: 1, items: [], counts: [] }));
  const given = collectRunRewards(rewards, new Map(row.closedAt), 'here');

  expect(given.map((reward) => reward.entryID)).toStrictEqual(row.given);
});
