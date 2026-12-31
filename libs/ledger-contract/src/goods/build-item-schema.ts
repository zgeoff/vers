import { z } from 'zod';
import { nameSchema } from './name-schema';
import { toListSchema } from './to-list-schema';

export function buildItemSchema<Stat extends string>(stat: z.ZodType<Stat, Stat>) {
  const line = z.strictObject({ stat, amount: z.int() });

  const affix = z.strictObject({
    affix: nameSchema,
    group: nameSchema,
    roll: z.int().min(0).max(999),
    line,
  });

  return z.strictObject({
    id: nameSchema,
    base: nameSchema,
    baseLines: toListSchema(z.array(line)),
    class: nameSchema,
    rarity: nameSchema,
    slots: z.int().min(0).max(10),
    affixes: toListSchema(z.array(affix)),
    madeFrom: toListSchema(z.array(nameSchema)),
  });
}
