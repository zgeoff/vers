import { entrySchema, stepSchema } from '@vers/chain-contract';
import { z } from 'zod';

const idSchema = z.string().min(1);

const linkSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('entry'), entry: entrySchema }),
  z.strictObject({ kind: z.literal('step'), step: stepSchema }),
]);

const repeatsSchema = z.strictObject({
  kind: z.literal('start'),
  activityID: idSchema,
  nodeID: idSchema,
});

const planSchema = z.strictObject({
  number: z.int().nonnegative(),
  afterDefeat: z.enum(['retry', 'stop']),
  repeats: repeatsSchema.nullable(),
});

export const deliverySchema = z
  .strictObject({
    avatarID: idSchema,
    deviceID: idSchema,
    historyID: idSchema,
    afterID: idSchema.nullable(),
    links: z.array(linkSchema).max(500),
    plan: planSchema.nullable(),
  })
  .refine((value) => new TextEncoder().encode(JSON.stringify(value)).length <= 262_144);
