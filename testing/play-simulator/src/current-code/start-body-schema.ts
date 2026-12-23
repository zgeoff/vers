import { z } from 'zod';

const BuildSchema = z.looseObject({ level: z.number(), xp: z.number() });

const StartSchema = z.looseObject({
  buildSnapshot: BuildSchema,
  predecessorActivityID: z.string().nullable(),
  seed: z.string(),
  startHash: z.string(),
});

export type ForgeableStart = z.infer<typeof StartSchema>;

export const StartBodySchema = z.looseObject({
  json: z.looseObject({ activityID: z.string(), activityStart: StartSchema.optional() }),
});
