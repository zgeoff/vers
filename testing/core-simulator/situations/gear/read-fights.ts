import type { ChainLink } from '@vers/play/contract';
import { z } from 'zod';

const lineSchema = z.object({ stat: z.string(), amount: z.number() });
const skillSchema = z.object({ id: z.string() });

// the first line is the life that comes with the level
const linesSchema = z.tuple([lineSchema], lineSchema);
const buildSchema = z.object({ lines: linesSchema, skills: z.tuple([skillSchema]) });
const bodySchema = z.object({ build: buildSchema });

interface PlayedFight {
  readonly gearLines: ReadonlyArray<z.infer<typeof lineSchema>>;
  readonly skillID: string;

  // null while the fight goes on
  readonly playedMs: number | null;
}

// Each fight that some links open, with what the avatar fought with and how long it lasted.
export function readFights(links: ReadonlyArray<ChainLink>): ReadonlyArray<PlayedFight> {
  const entries = links.flatMap((link) => (link.kind === 'entry' ? [link.entry] : []));
  const closes = entries.filter((entry) => entry.role === 'closes');

  return entries
    .filter((entry) => entry.role === 'opens')
    .map((entry, index) => {
      const build = bodySchema.parse(entry.body).build;

      return {
        gearLines: build.lines.slice(1),
        skillID: build.skills[0].id,
        playedMs: closes[index]?.playedMs ?? null,
      };
    });
}
