import { expect, test } from 'bun:test';
import { buildFigures } from './build-figures';

test('it compares time only for common wins when the slowest win becomes a loss', () => {
  const first = [1, 2, 3, 100].map((seconds) => ({
    end: 'won' as const,
    seconds,
    lifeLeftPercent: 50,
    chargedMs: seconds * 1000,
    xp: 10,
    drops: 0,
    damage: [],
  }));

  const second = first.map((sample, index) => ({
    ...sample,
    seconds: sample.seconds * 2,
    end: index === 3 ? ('death' as const) : ('won' as const),
  }));

  const answer = buildFigures(first, second);

  expect(answer.first.secondsToWin).toStrictEqual({
    value: 2,
    margin: expect.closeTo(1.96 / Math.sqrt(3), 8),
  });

  expect(answer.second.secondsToWin).toStrictEqual({
    value: 4,
    margin: expect.closeTo(3.92 / Math.sqrt(3), 8),
  });

  expect(answer.changes).toContainEqual({
    figure: 'secondsToWin',
    difference: { value: 2, margin: expect.closeTo(1.96 / Math.sqrt(3), 8) },
    verdict: 'higher',
  });
});

test('it pairs hourly rates by their separate charged times and counts absent damage as zero', () => {
  const first = [1, 2].map((hours) => ({
    end: 'won' as const,
    seconds: 1,
    lifeLeftPercent: 50,
    chargedMs: hours * 3_600_000,
    xp: 3,
    drops: 1,
    damage: hours === 1 ? [{ by: 'avatar', from: 'jab', points: 10 }] : [],
  }));

  const second = first.map((sample) => ({ ...sample, chargedMs: sample.chargedMs * 2 }));
  const answer = buildFigures(first, second);

  expect(answer.first.xpPerHour).toStrictEqual({
    value: 2,
    margin: expect.closeTo((1.96 * 2) / 3, 8),
  });

  expect(answer.changes).toContainEqual({
    figure: 'xpPerHour',
    difference: { value: -1, margin: expect.closeTo(1.96 / 3, 8) },
    verdict: 'lower',
  });

  expect(answer.first.damagePerFight).toStrictEqual([
    { by: 'avatar', from: 'jab', points: { value: 5, margin: 9.8 } },
  ]);
});

test('it gives no spurious precision to a constant hourly rate or a constant paired shift', () => {
  const first = [1, 2, 4].map((seconds) => ({
    end: 'won' as const,
    seconds,
    lifeLeftPercent: 50,
    chargedMs: 1000,
    xp: 1,
    drops: 0.1,
    damage: [],
  }));

  const second = first.map((sample) => ({ ...sample, seconds: sample.seconds + 0.1 }));
  const answer = buildFigures(first, second);

  expect(answer.first.dropsPerHour.value).toBeNull();

  expect(answer.changes).toContainEqual({
    figure: 'secondsToWin',
    difference: { value: null, reason: expect.any(String) },
    verdict: 'too-little-to-say',
  });
});

test('it withholds a constant fractional drop rate across a thousand fights', () => {
  const first = Array.from({ length: 1000 }, () => ({
    end: 'won' as const,
    seconds: 1,
    lifeLeftPercent: 50,
    chargedMs: 1000,
    xp: 1,
    drops: 0.1,
    damage: [],
  }));

  const second = first.map((sample, index) => ({ ...sample, seconds: index + 1 }));
  const answer = buildFigures(first, second);

  expect(answer.first.dropsPerHour.value).toBeNull();

  expect(answer.changes).toContainEqual({
    figure: 'secondsToWin',
    difference: { value: null, reason: expect.any(String) },
    verdict: 'too-little-to-say',
  });
});
