import { entrySchema, planSchema, stepSchema } from '@vers/chain-contract';
import { toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { gearRightSchema } from './gear-right-schema';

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
    rights: toListSchema(z.array(gearRightSchema).max(100)),
  })
  .refine((value) => new TextEncoder().encode(JSON.stringify(value)).length <= 262_144);
