import { expect, test } from 'bun:test';
import { buildPlayReport } from './build-play-report';
import { checkReportFigures } from './check-report-figures';

test('it keeps 199 figures in order and appends the settled zero in the ledger economy', () => {
  const figures = Object.freeze(
    Array.from({ length: 199 }, (_, index) =>
      Object.freeze({ name: 'fight/kills' as const, subject: String(index), amount: 1 }),
    ),
  );

  const report = buildPlayReport({
    entry: { role: 'closes', avatarID: 'ada', deviceAtMs: 500 },
    previous: { number: 7, playedAtMs: 10 },
    landedAtMs: 20,
    figures,
    worn: [{ itemID: 'sword', class: 'weapon', lentBy: null }],
    account: { economy: 'self-ada' },
    core: { xp: 0 },
  });

  expect(report).toStrictEqual({
    stream: 'play',
    avatarID: 'ada',
    number: 8,
    playedAtMs: 20,
    figures: [...figures, { name: 'play/xp', subject: 'self-ada', amount: 0 }],
    worn: [{ itemID: 'sword', class: 'weapon', lentBy: null }],
  });
});

test('it keeps a lower total after defeat even with no kills and a slow device clock', () => {
  const report = buildPlayReport({
    entry: { role: 'closes', avatarID: 'ada', deviceAtMs: 1 },
    previous: { number: 1, playedAtMs: 10 },
    landedAtMs: 20,
    figures: [],
    worn: [],
    account: { economy: 'trade' },
    core: { xp: 5 },
  });

  expect(report).toStrictEqual({
    stream: 'play',
    avatarID: 'ada',
    number: 2,
    playedAtMs: 10,
    figures: [{ name: 'play/xp', subject: 'trade', amount: 5 }],
    worn: [],
  });
});

test('it flags 200 proof figures before payment', () => {
  const figures = Array.from({ length: 200 }, (_, index) => ({
    name: 'fight/kills' as const,
    subject: String(index),
    amount: 1,
  }));

  expect(checkReportFigures(figures)).toBe('too-many-figures');
});

test('it flags a reserved figure even with a different subject', () => {
  expect(checkReportFigures([{ name: 'play/xp', subject: 'other', amount: 0 }])).toBe(
    'reserved-xp',
  );
});
