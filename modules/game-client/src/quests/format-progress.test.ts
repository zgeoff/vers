import { expect, test } from 'bun:test';
import { formatProgress } from './format-progress';
import { buildMockQuest } from './test-utils/build-mock-quest';

test('it shows the kills of a quest that is taken', () => {
  const progress = formatProgress({
    quest: buildMockQuest({ state: 'taken', task: { kind: 'kills', amount: 5, kills: 3 } }),
    counts: [],
    marks: [],
    titles: [],
  });

  expect(progress).toStrictEqual(['3 of 5 killed since you took it']);
});

test.each([{ state: 'open' }, { state: 'paid' }] as const)(
  'it shows no progress of a quest that is $state',
  (row) => {
    const progress = formatProgress({
      quest: buildMockQuest({ state: row.state }),
      counts: [],
      marks: [],
      titles: [],
    });

    expect(progress).toStrictEqual([]);
  },
);

test.each([
  {
    name: 'before the news came',
    marks: [],
    counts: [],
    lines: ['Wolf head: 0 of 1', "The hunt hasn't begun. It waits for news from the game."],
  },
  {
    name: 'on the hunt',
    marks: ['wolf-hunt'],
    counts: [],
    lines: ['Wolf head: 0 of 1', 'The hunt is on. Each new fight can drop it.'],
  },
  {
    name: 'with a head to spare',
    marks: ['wolf-hunt'],
    counts: [{ name: 'wolf-head', amount: 2 }],
    lines: ['Wolf head: 1 of 1'],
  },
])('it says how the hunt stands $name', (row) => {
  const progress = formatProgress({
    quest: buildMockQuest({
      state: 'taken',
      task: { kind: 'hand-in', amount: 1, name: 'wolf-head', mark: 'wolf-hunt' },
    }),
    counts: row.counts,
    marks: row.marks,
    titles: [{ kind: 'counted', name: 'wolf-head', title: 'Wolf head' }],
  });

  expect(progress).toStrictEqual(row.lines);
});
