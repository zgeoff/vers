import { expect, test } from 'bun:test';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { formatProgress } from './format-progress';

test('it counts the waves before the one that is up, and the enemies that still stand in it', () => {
  expect(formatProgress(buildMockFrame())).toBe('0 of 2 waves cleared · 1 enemies left');
});

test('it counts every wave once the fight is won', () => {
  const won = buildMockFrame({
    end: 'won',
    frame: { encounter: { kind: 'waves', group: 1, groups: 2 }, fighters: [] },
  });

  expect(formatProgress(won)).toBe('2 of 2 waves cleared · 0 enemies left');
});

test('it counts down a fight that lasts for a set time', () => {
  const arrivals = buildMockFrame({
    frame: { atMs: 1000, encounter: { kind: 'arrivals', group: 0, endsAtMs: 5500 } },
  });

  expect(formatProgress(arrivals)).toBe('5 s left · 1 enemies left');
});
