import { buildItemSchema, countsSchema, nameSchema, toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';

const itemSchema = buildItemSchema(nameSchema);

const rewardSchema = z.strictObject({
  entryID: z.string().min(1),
  xp: z.int(),
  items: toListSchema(z.array(itemSchema)),
  counts: countsSchema,
});

const pageSchema = z.strictObject({
  kind: z.literal('page'),
  rewards: toListSchema(z.array(rewardSchema).max(100)),
  nextCursor: z.string().min(1).nullable(),
});

export const rewardsPageSchema = z.discriminatedUnion('kind', [
  pageSchema,
  z.strictObject({ kind: z.literal('restart') }),
]);
