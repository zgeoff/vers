import { expect, test } from 'bun:test';
import { pickPlace } from './pick-place';

test.each([
  ['keeps', 'woods', 'map-fight', { pool: 'woods', activity: 'map-fight' }],
  ['replaces', 'swamp', 'boss-fight', { pool: 'den', activity: 'arena' }],
])('it %s the picked pool %p and activity %p', (_verb, pool, activity, place) => {
  const setup = {
    pool,
    activity,
    stage: 1,
    difficulty: 1,
    level: 1,
    worn: {},
    seed: '1',
    fights: 1000,
  };

  const shown = {
    activities: ['arena', 'map-fight'],
    pools: [
      { id: 'den', enemies: [] },
      { id: 'woods', enemies: [] },
    ],
    slots: [],
  };

  expect(pickPlace(setup, shown)).toStrictEqual(place);
});
