import { buildItemSchema, countSchema, toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';

const markSchema = z
  .strictObject({ name: z.string().min(1), grantID: z.string().min(1) })
  .nullable();

export function buildDropsSchema<Stat extends string>(stat: z.ZodType<Stat, Stat>) {
  const item = buildItemSchema(stat);

  const drop = z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('item'), item, needs: markSchema }),
    z.strictObject({ kind: z.literal('count'), count: countSchema, needs: markSchema }),
  ]);

  return toListSchema(z.array(drop));
}
