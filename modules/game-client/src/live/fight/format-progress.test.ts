import { expect, test } from 'bun:test';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { formatProgress } from './format-progress';

test('it shows the progress of the fight, and counts the enemies that still stand', () => {
  expect(formatProgress(buildMockFrame(), false)).toBe('0 of 2 waves cleared · 1 enemy left');
});

test('it says that the next fight of a repeat is on its way, in place of the enemies left', () => {
  const won = buildMockFrame({
    end: 'won',
    frame: { encounter: { group: 1, progress: '2 of 2 waves cleared' } },
  });

  expect(formatProgress(won, true)).toBe('2 of 2 waves cleared · The next fight is about to start');
});
