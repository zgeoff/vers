import { expect, test } from 'bun:test';
import { sumFigures } from './index';
import type { Report } from './types';

test.each([
  { name: 'fight/kills', subject: 'wolf', expected: 5 },
  { name: 'fight/kills', subject: 'Wolf', expected: 0 },
  { name: 'fight/kills', subject: '', expected: 4 },
  { name: 'play/xp', subject: 'wolf', expected: 8 },
  { name: 'play/xp', subject: 'other', expected: 0 },
] as const)('it matches $name and subject "$subject" without reordering figures', (input) => {
  const report: Report = {
    stream: 'play',
    avatarID: 'ada',
    number: 1,
    playedAtMs: 10,
    worn: [],
    figures: Object.freeze([
      { name: 'fight/kills', subject: 'wolf', amount: 2 },
      { name: 'fight/kills', subject: '', amount: 4 },
      { name: 'fight/kills', subject: 'wolf', amount: 3 },
      { name: 'play/xp', subject: 'wolf', amount: 8 },
    ] as const),
  };

  expect(sumFigures(report, input.name, input.subject)).toBe(input.expected);
});

test('it reads each settled XP snapshot independently through a loss and zero', () => {
  const totals = [8, 5, 0].map((amount, index) =>
    sumFigures(
      {
        stream: 'play',
        avatarID: 'ada',
        number: index + 1,
        playedAtMs: 10,
        worn: [],
        figures: [{ name: 'play/xp', subject: 'trade', amount }],
      },
      'play/xp',
      'trade',
    ),
  );

  expect(totals).toStrictEqual([8, 5, 0]);
});
