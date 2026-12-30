import { z } from 'zod';
import { countSchema } from '../goods/count-schema';
import { nameSchema } from '../goods/name-schema';
import { partySchema } from '../goods/party-schema';
import { toListSchema } from '../goods/to-list-schema';

const transfer = { from: partySchema.nullable(), to: partySchema.nullable() };

const movedSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('item'), itemID: nameSchema, ...transfer }),
  z.strictObject({ kind: z.literal('count'), count: countSchema, ...transfer }),

  // A parse writes fields in schema order, so each kind keeps the order its decision writes them.
  z.strictObject({ kind: z.literal('held'), itemID: nameSchema, holdID: nameSchema }),
  z.strictObject({ kind: z.literal('released'), holdID: nameSchema, itemID: nameSchema }),
]);

export const receiptSchema = toListSchema(z.array(movedSchema));
