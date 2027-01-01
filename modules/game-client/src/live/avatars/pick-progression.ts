import type { ShownAvatar } from '@vers/device-contract';
import { z } from 'zod';
import { pickCurrentRun } from '../../device/pick-current-run';
import type { FrameItem } from '../../device/types';

// a new avatar has nothing saved until its first fight
const coreSchema = z.object({ xp: z.int().nonnegative() }).nullable();
const buildSchema = z.object({ level: z.int().positive() });

interface Progression {
  readonly level: number;
  readonly xp: number;
}

// The save counts each fight that has ended, so one that waits for its pay is counted once. The fight
// that is still open in the save adds what its last frame had won. Null until this device has the
// rules that can read the avatar.
export function pickProgression(
  avatar: Pick<ShownAvatar, 'build' | 'play'>,
  watched: FrameItem | null,
): Progression | null {
  const core = coreSchema.safeParse(avatar.play.core);
  const build = buildSchema.safeParse(avatar.build);

  if (!core.success || !build.success) {
    return null;
  }

  const openStageID = pickCurrentRun(avatar)?.stageID ?? null;
  const openXP = watched?.stageID === openStageID ? (watched?.frame.total.xp ?? 0) : 0;

  return { level: build.data.level, xp: (core.data?.xp ?? 0) + openXP };
}
