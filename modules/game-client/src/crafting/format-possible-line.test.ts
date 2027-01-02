import { expect, test } from 'bun:test';
import { formatPossibleLine } from './format-possible-line';

test('it gives the chance of a line, and the range of what it adds', () => {
  const line = {
    affix: 'jagged',
    title: 'Jagged',
    stat: 'bleeding/chance',
    least: 200_000,
    most: 400_000,
    chance: 500_000,
  };

  const text = formatPossibleLine(line, [
    { stat: 'bleeding/chance', title: 'bleeding chance', unit: 'chance' },
  ]);

  expect(text).toBe('50%: Jagged, +20% to +40% bleeding chance');
});

test('it gives a line that this device has no words for', () => {
  const line = {
    affix: 'new',
    title: 'New',
    stat: 'new/stat',
    least: 2000,
    most: 4000,
    chance: 1_000_000,
  };

  expect(formatPossibleLine(line, [])).toBe('100%: New, +2 to +4 new/stat');
});

test('it shows that a line takes away', () => {
  const line = {
    affix: 'dull',
    title: 'Dull',
    stat: 'fight/damage',
    least: -2000,
    most: -1000,
    chance: 1_000_000,
  };

  expect(formatPossibleLine(line, [])).toBe('100%: Dull, -2 to -1 fight/damage');
});
