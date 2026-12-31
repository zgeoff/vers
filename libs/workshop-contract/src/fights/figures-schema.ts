import { z } from 'zod';

export const estimateSchema = z.union([
  z.object({ value: z.number(), margin: z.number() }),
  z.object({ value: z.null(), reason: z.string() }),
]);

const damageDone = z.object({ by: z.string(), from: z.string(), points: estimateSchema });

export const figuresSchema = z.object({
  wonPercent: estimateSchema,
  secondsToWin: estimateSchema,
  lifeLeftPercent: estimateSchema,
  xpPerHour: estimateSchema,
  dropsPerHour: estimateSchema,
  damagePerFight: z.array(damageDone),
});
