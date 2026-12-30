import { buildItemSchema, countsSchema, nameSchema } from '@vers/ledger-contract';
import { z } from 'zod';

export function buildMintBatchSchema<Stat extends string>(stat: z.ZodType<Stat, Stat>) {
  const mint = z.strictObject({
    kind: z.literal('mint'),
    to: nameSchema,
    items: z.array(buildItemSchema(stat)).readonly(),
    counts: countsSchema,
  });

  return z.strictObject({ key: nameSchema, moves: z.array(mint).max(100).readonly() });
}
