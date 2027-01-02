import { expect, test } from 'bun:test';
import { buildRemovalRuns } from './build-removal-runs';

test('it plays the journeys after each removal, and adds a kind of fight', () => {
  expect(buildRemovalRuns(['modules/effect-venom', 'modules/stall'])).toStrictEqual([
    '--delete modules/effect-venom --journeys',
    '--delete modules/stall --journeys',
    '--add-kind',
  ]);
});
