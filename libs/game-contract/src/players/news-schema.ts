import { nameSchema, toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { versionSchema } from './version-schema';

const markSchema = z.strictObject({ name: nameSchema, grantID: nameSchema });
const waitSchema = z.int().nonnegative().nullable();

export const newsSchema = z.strictObject({
  settledID: z.string().min(1).nullable(),
  versions: toListSchema(z.array(versionSchema)),
  timeLeftMs: waitSchema,
  marks: toListSchema(z.array(markSchema)),
  isHeld: z.boolean(),
  askAgainMs: waitSchema,
});
