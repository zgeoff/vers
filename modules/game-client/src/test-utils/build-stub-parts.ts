import type { DeviceLink } from '@vers/device-contract';
import { systemClock } from '@zgeoff/std';
import type { GameParts } from '../device/types';
import { buildStubPlay } from './build-stub-play';

// The parts that an app hands to the game, over a stub device. They go nowhere and keep nothing.
export function buildStubParts(
  overrides: Partial<GameParts> & { readonly device: DeviceLink },
): GameParts {
  const copy = { isSaved: true, hasUpdate: false };

  return {
    play: buildStubPlay(),
    address: {
      read: () => '/',
      buildHref: (path) => `/game${path}`,
      open: () => {},
      replace: () => {},
      subscribe: () => () => {},
    },
    clock: systemClock,
    choice: { read: () => null, write: () => {} },
    openSignIn: () => Promise.resolve(true),
    openAccount: () => Promise.resolve(true),
    takeSignOut: () => null,
    endSession: () => Promise.resolve(true),
    copy: { read: () => copy, subscribe: () => () => {}, update: () => Promise.resolve(true) },
    readStorage: () => Promise.resolve('kept'),
    scene: 'on',
    recordFault: () => {},
    recordEvent: () => {},
    ...overrides,
  };
}
