import { toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';

const id = z.string().min(1);

const nextSkillSchema = z.strictObject({
  skillID: id,
  progressPerMille: z.int(),
  readyAtMs: z.int().nullable(),
});

const effectSchema = z.strictObject({ id, wakesAtMs: z.int().nullable() });

const fighterSchema = z.strictObject({
  id,
  kind: id,
  level: z.int().positive(),
  lifeMilli: z.int(),
  maxLifeMilli: z.int(),
  next: nextSkillSchema,
  effects: toListSchema(z.array(effectSchema)),
});

const dropSchema = z.strictObject({ enemy: id, count: z.int() });

const figureSchema = z.strictObject({
  name: z.literal('fight/kills'),
  subject: z.string(),
  amount: z.number(),
});

const tallySchema = z.strictObject({
  xp: z.int(),
  drops: toListSchema(z.array(dropSchema)),
  figures: toListSchema(z.array(figureSchema)),
});

const encounterSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('arrivals'), group: z.int(), endsAtMs: z.int() }),
  z.strictObject({ kind: z.literal('waves'), group: z.int(), groups: z.int() }),
]);

export const frameSchema = z.strictObject({
  atMs: z.int(),
  encounter: encounterSchema,
  fighters: toListSchema(z.array(fighterSchema)),
  total: tallySchema,
});
