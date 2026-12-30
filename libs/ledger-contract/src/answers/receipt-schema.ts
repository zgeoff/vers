import { z } from 'zod';
import { countSchema } from '../goods/count-schema';
import { nameSchema } from '../goods/name-schema';
import { partySchema } from '../goods/party-schema';

const transfer = { from: partySchema.nullable(), to: partySchema.nullable() };

const movedSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('item'), itemID: nameSchema, ...transfer }),
  z.strictObject({ kind: z.literal('count'), count: countSchema, ...transfer }),
  z.strictObject({ kind: z.enum(['held', 'released']), holdID: nameSchema, itemID: nameSchema }),
]);

export const receiptSchema = z.array(movedSchema).readonly();
