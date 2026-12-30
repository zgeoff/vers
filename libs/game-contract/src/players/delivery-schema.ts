import { entrySchema, stepSchema } from '@vers/chain-contract';
import { toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { planSchema } from './plan-schema';

const idSchema = z.string().min(1);

const linkSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('entry'), entry: entrySchema }),
  z.strictObject({ kind: z.literal('step'), step: stepSchema }),
]);

export const deliverySchema = z
  .strictObject({
    avatarID: idSchema,
    deviceID: idSchema,
    historyID: idSchema,
    afterID: idSchema.nullable(),
    links: toListSchema(z.array(linkSchema).max(500)),
    plan: planSchema.nullable(),
  })
  .refine((value) => new TextEncoder().encode(JSON.stringify(value)).length <= 262_144);
