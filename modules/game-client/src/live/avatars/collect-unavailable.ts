import type { Play, WayToPlay } from '../../device/types';

interface FormNow {
  readonly play: Pick<Play, 'canPlayOffline'>;
  readonly isOnline: boolean;
}

const NEEDS_CONNECTION = 'This needs a connection.';

// why each way to play can't be chosen now, with no entry for one that can
export function collectUnavailable(now: FormNow): Partial<Record<WayToPlay, string>> {
  return {
    ...(now.isOnline ? {} : { trade: NEEDS_CONNECTION, 'self-found': NEEDS_CONNECTION }),
    ...(now.play.canPlayOffline
      ? {}
      : { offline: 'This browser has no storage that can hold an offline game.' }),
  };
}
