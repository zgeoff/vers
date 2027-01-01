import type { ShownAvatar } from '@vers/device-contract';
import { z } from 'zod';
import type { Build } from './types';

const lineSchema = z.object({ stat: z.string(), amount: z.int() });
const attackMsSchema = z.int().positive();

const skillSchema = z.object({
  leastMilli: z.int(),
  mostMilli: z.int(),
  attackMs: attackMsSchema,
});

const skillsSchema = z.array(skillSchema).min(1);
const buildSchema = z.object({ lines: z.array(lineSchema), skills: skillsSchema });
const fighterSchema = z.object({ build: buildSchema });
const inputSchema = z.object({ avatars: z.array(fighterSchema) });
const stageSchema = z.object({ input: inputSchema });
const coreSchema = z.object({ openStage: stageSchema });

interface Builds {
  // null until this device has the rules that can read the avatar
  readonly next: Build | null;

  // null while no fight runs
  readonly running: Build | null;
}

// the build that the next fight starts with, and the one that the running fight began with
export function pickBuilds(avatar: Pick<ShownAvatar, 'build' | 'play'>): Builds {
  const next = buildSchema.safeParse(avatar.build);
  const core = coreSchema.safeParse(avatar.play.core);

  return {
    next: next.data ?? null,
    running: core.data?.openStage.input.avatars[0]?.build ?? null,
  };
}
