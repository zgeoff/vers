import type { AvatarCore } from '@vers/rules';
import { buildProgress } from './build-progress';

export function pickLevel(core: AvatarCore): number {
  return buildProgress(core.xp).level;
}
