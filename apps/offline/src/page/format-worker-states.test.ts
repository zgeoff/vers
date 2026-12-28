import { expect, test } from 'bun:test';
import { formatWorkerStates } from './format-worker-states';
import type { WorkerState } from './types';

test.each<[string, WorkerState['kind'], WorkerState['kind']]>([
  ['Starting…', 'starting', 'starting'],
  ['Starting…', 'starting', 'failed'],
  ['The game could not start: newer', 'failed', 'starting'],
  ['The game could not start: newer', 'failed', 'failed'],
  ['The game is not answering', 'silent', 'ready'],
  ['Game ready, features starting', 'ready', 'starting'],
  ['Game and features ready', 'ready', 'ready'],
  ['Game ready, features unavailable', 'ready', 'silent'],
  ['Game ready, features unavailable: damaged', 'ready', 'failed'],
])('it says "%s" for a %s game and %s features', (text, game, features) => {
  const states = {
    game: { kind: game, why: game === 'failed' ? 'newer' : null },
    features: { kind: features, why: features === 'failed' ? 'damaged' : null },
  };

  expect(formatWorkerStates(states)).toBe(text);
});
