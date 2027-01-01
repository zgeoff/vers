import type { DeviceStatus, Run, SavedAvatar } from '../types';
import { CATCH_UP_MS } from './constants';

type CatchUp = Extract<DeviceStatus['doing'], { readonly kind: 'catching-up' }>;

interface Playing {
  readonly identity: Pick<SavedAvatar['identity'], 'avatarID'>;
  readonly play: Pick<SavedAvatar['play'], 'openStage' | 'plan' | 'playedUntilMs'>;
}

// How far play has come, when it is over a minute behind, and null when it isn't.
export function pickCatchUp(
  run: Pick<Run, 'catchUpFrom' | 'reached'>,
  avatar: Playing,
  nowMs: number,
): CatchUp | null {
  const isPlaying = avatar.play.openStage !== null || Boolean(avatar.play.plan?.repeats);
  const isSame = run.reached?.avatarID === avatar.identity.avatarID;
  const reachedMs = isSame ? (run.reached?.atMs ?? 0) : 0;

  // the saved time of an open fight is where the fight began, however far it has played
  const atMs = Math.max(avatar.play.playedUntilMs, reachedMs);

  return isPlaying && nowMs - atMs > CATCH_UP_MS
    ? { kind: 'catching-up', fromMs: run.catchUpFrom ?? atMs, atMs, toMs: nowMs }
    : null;
}
