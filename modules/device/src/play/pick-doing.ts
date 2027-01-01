import type { DeviceStatus, SavedPlay } from '../types';

type Played = Pick<SavedPlay, 'openStage' | 'playedUntilMs'>;

export function pickDoing(play: Played | undefined, nowMs: number): DeviceStatus['doing'] {
  if (!play?.openStage) {
    return { kind: 'idle' };
  }

  const atMs = play.playedUntilMs;

  return atMs > nowMs ? { kind: 'fight-starts', atMs } : { kind: 'playing' };
}
