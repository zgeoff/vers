import { jsonSchema } from '@vers/chain-contract';
import { nameSchema, toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';

const differenceSchema = z.strictObject({
  path: z.string().describe('What differs, such as core.xp'),
  proved: jsonSchema.describe('What the rules worked out'),
  sent: jsonSchema.describe('What the device saved'),
});

const avatarID = nameSchema;
const version = z.int().positive().describe('The rules version the entry was played under');

const heldAvatarSchema = z.strictObject({
  avatarID,
  entryID: nameSchema.describe('The entry that differed'),
  entryKind: nameSchema,
  version,
  othersOnVersion: z.int().nonnegative().describe('Other avatars held on this version now'),
  differences: toListSchema(z.array(differenceSchema)),
  heldSinceMs: z.int(),
  waitingEntries: z.int().nonnegative().describe('Later entries that wait for this one'),
});

export const heldAvatarsSchema = z.strictObject({
  holds: toListSchema(z.array(heldAvatarSchema)).describe('The oldest hold first'),
});

export const namedHoldsSchema = toListSchema(z.array(z.strictObject({ avatarID, version })));
