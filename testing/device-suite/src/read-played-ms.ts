import { isRecord } from '@zgeoff/std';
import invariant from 'tiny-invariant';

// all the time that the avatar has played, by its own saved state
export function readPlayedMs(core: unknown): number {
  invariant(isRecord(core) && typeof core['playedMs'] === 'number');

  return core['playedMs'];
}
