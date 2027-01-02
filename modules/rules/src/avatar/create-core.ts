import { SHAPE } from './constants';
import type { AvatarCore } from './types';

export function createCore(): AvatarCore {
  return { shape: SHAPE, xp: 0, playedMs: 0, openStage: null, runBreak: null };
}
