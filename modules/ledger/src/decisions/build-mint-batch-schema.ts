import { buildItemSchema, countsSchema, nameSchema, toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';

export function buildMintBatchSchema<Stat extends string>(stat: z.ZodType<Stat, Stat>) {
  const item = buildItemSchema(stat);

  const mint = z.strictObject({
    kind: z.literal('mint'),
    to: nameSchema,
    items: toListSchema(z.array(item)),
    counts: countsSchema,
  });

  const moves = z.array(mint).max(100);

  return z.strictObject({ key: nameSchema, moves: toListSchema(moves) });
}
