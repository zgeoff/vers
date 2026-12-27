import { buildProgress } from './build-progress';
import type { AvatarCore } from './types';

export function pickLevel(core: AvatarCore): number {
  return buildProgress(core.xp).level;
}
