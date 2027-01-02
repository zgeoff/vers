import { expect, test } from 'bun:test';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { formatProgress } from './format-progress';

test.each([
  [4, '0 of 2 waves cleared · 4 enemies left'],
  [1, '0 of 2 waves cleared · 1 enemy left'],
])('it shows how far the fight is, and counts %d left over the whole run', (enemiesLeft, text) => {
  const frame = buildMockFrame({
    frame: { encounter: { progress: '0 of 2 waves cleared', enemiesLeft, win: null } },
  });

  expect(formatProgress(frame, { isNextStarting: false, stages: 1 })).toBe(text);
});

test('it says which stage a fight is when the run has more than one', () => {
  const frame = buildMockFrame({ stageID: '0_0:4:1' });

  expect(formatProgress(frame, { isNextStarting: false, stages: 3 })).toBe(
    'Stage 2 of 3 · 0 of 2 waves cleared · 4 enemies left',
  );
});

test('it says that the next fight of a repeat is on its way, in place of the enemies left', () => {
  const won = buildMockFrame({
    end: 'won',
    frame: {
      encounter: { progress: '2 of 2 waves cleared', enemiesLeft: 0, win: 'Every wave is down' },
    },
  });

  expect(formatProgress(won, { isNextStarting: true, stages: 1 })).toBe(
    '2 of 2 waves cleared · The next fight is about to start',
  );
});
