import type { Play } from '../device/types';

// The page of an account, in a browser that knows no completely offline avatar.
export function buildStubPlay(overrides: Partial<Play> = {}): Play {
  return {
    kind: 'account',
    others: [],
    writeKnown: () => {},
    openOther: () => {},
    createOther: () => {},
    takeNewAvatar: () => null,
    canPlayOffline: true,
    trouble: { read: () => null, subscribe: () => () => {}, retry: () => {} },
    ...overrides,
  };
}
