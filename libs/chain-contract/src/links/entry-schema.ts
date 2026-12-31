import { toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { hashSchema } from '../hash-schema';
import { jsonSchema } from '../json-schema';
import { statedSchema } from '../stated-schema';

const idSchema = z.string().min(1);
const factSchema = z.strictObject({ id: idSchema, hash: hashSchema });

export const entrySchema = z.strictObject({
  id: hashSchema,
  avatarID: idSchema,
  historyID: idSchema,
  previousID: idSchema,
  version: z.int().nonnegative(),
  kind: idSchema,
  role: z.enum(['opens', 'closes', 'other']),
  body: jsonSchema,
  facts: toListSchema(z.array(factSchema)),
  playedMs: z.int().nonnegative(),
  result: hashSchema,
  stated: statedSchema,
  deviceAtMs: z.int(),
});
