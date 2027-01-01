import { z } from 'zod';

const line = z.strictObject({ stat: z.string(), amount: z.int() });

const skill = z.strictObject({
  id: z
    .string()
    .regex(/^[a-zA-Z0-9_-]+$/u)
    .refine((value) => value !== 'none'),
  leastMilli: z.int(),
  mostMilli: z.int(),
  attackMs: z.int(),
});

const item = z.strictObject({ base: z.string(), affixes: z.array(z.string()).default([]) });

export const buildSchema = z
  .strictObject({
    level: z.int().positive(),
    intoLevelPercent: z.int().min(0).max(99).default(50),
    worn: z.record(z.string(), item).default({}),
    lines: z.array(line).default([]),
    skills: z.array(skill).optional(),
  })
  .describe(
    'JSON such as {"level":1}. Wear items of the content by slot, as in {"level":1,"worn":{"<slot>":{"base":"<item>","affixes":["<affix>"]}}}. Each affix counts at the middle of its range, and content show lists the names. Add lines in stat units, or replace skills with id, leastMilli, mostMilli and attackMs. XP starts halfway into the level unless you set intoLevelPercent (0–99).',
  );
