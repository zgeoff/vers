import type { ShownAvatar } from '@vers/device-contract';

type Close = ShownAvatar['summary']['closes'][number];

// a won fight of a time away, which the game has paid for
export function buildMockClose(overrides: Partial<Close> = {}): Close {
  return {
    entryID: 'close',
    historyID: 'history',
    position: 0,
    absenceID: 'away',
    seen: false,
    state: 'paid',
    xp: 5,
    kills: 1,
    ...overrides,
  };
}
