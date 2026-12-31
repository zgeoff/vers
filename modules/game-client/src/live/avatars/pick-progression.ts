import type { ShownAvatar } from '@vers/device-contract';
import { z } from 'zod';

// a new avatar has nothing saved until its first fight
const coreSchema = z.object({ xp: z.int().nonnegative() }).nullable();
const buildSchema = z.object({ level: z.int().positive() });

interface Progression {
  readonly level: number;
  readonly xp: number;
}

// Both come from the save alone, so a fight that waits for its pay is counted once. Null until this
// device has the rules that can read the avatar.
export function pickProgression(avatar: Pick<ShownAvatar, 'build' | 'play'>): Progression | null {
  const core = coreSchema.safeParse(avatar.play.core);
  const build = buildSchema.safeParse(avatar.build);

  return core.success && build.success ? { level: build.data.level, xp: core.data?.xp ?? 0 } : null;
}
