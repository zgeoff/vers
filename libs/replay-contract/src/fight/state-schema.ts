import { hashSchema, jsonSchema, putsSchema } from '@vers/chain-contract';
import { z } from 'zod';

export const stateSchema = z.strictObject({
  entryID: hashSchema.nullable(),

  // the entry that opened the stage still open here, which a choice can follow
  openEntryID: hashSchema.nullable(),
  avatarID: z.string().min(1),
  mapSeed: z.int(),
  core: jsonSchema,
  records: putsSchema,
  xp: z.int().nonnegative(),
  level: z.int().positive(),
});
