import { z } from 'zod';

const BuildSchema = z.looseObject({ level: z.number(), xp: z.number() });
const StartSchema = z.looseObject({ buildSnapshot: BuildSchema });

export const StartBodySchema = z.looseObject({
  json: z.looseObject({ activityID: z.string(), activityStart: StartSchema.optional() }),
});
