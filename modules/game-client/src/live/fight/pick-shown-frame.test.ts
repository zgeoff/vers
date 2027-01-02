import { expect, test } from 'bun:test';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { pickShownFrame } from './pick-shown-frame';

test('it keeps the last fight of a repeat up until the next one begins', () => {
  const watched = buildMockFrame({ end: 'won' });

  const shown = pickShownFrame(
    { nodeID: '0_0', activityID: 'map-fight', stageID: '0_0:1:0', waitsAfter: null },
    watched,
  );

  expect(shown).toBe(watched);
});

test('it shows no fight of the other kind once the player has switched on the same node', () => {
  const watched = buildMockFrame({ end: 'won' });

  const shown = pickShownFrame(
    { nodeID: '0_0', activityID: 'map-holdout', stageID: '0_0:1:0', waitsAfter: null },
    watched,
  );

  expect(shown).toBeNull();
});
