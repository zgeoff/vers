import { countSchema, nameSchema, toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';

const names = toListSchema(z.array(nameSchema));

// The items part of the live content. The game checks the numbers when it publishes them, and the
// stats are the caller's, because this lib doesn't know the game's list.
export function buildItemContentSchema<Stat extends string>(stat: z.ZodType<Stat>) {
  const line = z.strictObject({ stat, amount: z.int() });

  const rarity = z.strictObject({
    name: nameSchema,
    title: nameSchema,
    weight: z.int(),
    least: z.int(),
    most: z.int(),
  });

  const base = z.strictObject({
    name: nameSchema,
    title: nameSchema,
    class: nameSchema,
    slots: z.int(),
    lines: toListSchema(z.array(line)),
  });

  const affix = z.strictObject({
    name: nameSchema,
    title: nameSchema,
    group: nameSchema,
    weight: z.int(),
    fits: names,
    line: z.strictObject({ stat, least: z.int(), most: z.int() }),
  });

  const craft = z.strictObject({
    name: nameSchema,
    title: nameSchema,
    fits: names,
    price: toListSchema(z.array(countSchema)),
    change: z.strictObject({ kind: z.literal('add'), affixes: names }),
  });

  return z.strictObject({
    rarities: toListSchema(z.array(rarity)),
    bases: toListSchema(z.array(base)),
    affixes: toListSchema(z.array(affix)),
    crafts: toListSchema(z.array(craft)),
  });
}
