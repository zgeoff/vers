import type { AvatarCore } from '@vers/rules';
import { SHAPE } from './constants';

export function createCore(): AvatarCore {
  return { shape: SHAPE, xp: 0, playedMs: 0, openStage: null };
}
