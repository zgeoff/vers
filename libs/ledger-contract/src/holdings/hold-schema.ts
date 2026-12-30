import { z } from 'zod';
import { termsSchema } from '../batch/terms-schema';
import { nameSchema } from '../goods/name-schema';
import { partySchema } from '../goods/party-schema';

export const holdSchema = z.strictObject({
  economy: nameSchema,
  holdID: nameSchema,
  owner: partySchema,
  itemID: nameSchema,
  terms: termsSchema,
  lentTo: z.null(),
  endedAtMs: z.int().nullable(),
});
