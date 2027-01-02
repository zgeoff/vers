import { expect, test } from 'bun:test';
import { collectUnavailable } from './collect-unavailable';

test.each([
  { isOnline: true, canPlayOffline: true, ways: [] },
  { isOnline: false, canPlayOffline: true, ways: ['trade', 'self-found'] },
  { isOnline: true, canPlayOffline: false, ways: ['offline'] },
])(
  'it says why $ways can not be chosen, online $isOnline and with room for a game $canPlayOffline',
  (row) => {
    const unavailable = collectUnavailable({
      play: { canPlayOffline: row.canPlayOffline },
      isOnline: row.isOnline,
    });

    expect(Object.keys(unavailable)).toStrictEqual([...row.ways]);
  },
);
