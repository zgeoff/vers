import { nameSchema, toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';

// any stat, because only the rules file that reads the fact knows its own
const lineSchema = z.strictObject({
  stat: z.string().regex(/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/u),
  amount: z.int(),
});

export const wearFactSchema = z.strictObject({
  kind: z.literal('wear'),
  id: nameSchema,
  class: nameSchema,
  lines: toListSchema(z.array(lineSchema)),
  rightID: nameSchema,
});
