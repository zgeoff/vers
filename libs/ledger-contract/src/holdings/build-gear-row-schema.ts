import { z } from 'zod';
import { buildItemSchema } from '../goods/build-item-schema';
import { nameSchema } from '../goods/name-schema';

export function buildGearRowSchema<Stat extends string>(stat: z.ZodType<Stat, Stat>) {
  const item = buildItemSchema(stat);

  return z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('free'), item }),
    z.strictObject({
      kind: z.literal('held'),
      item,
      feature: nameSchema,
      holdID: nameSchema,
      lentTo: z.null(),
    }),
  ]);
}
