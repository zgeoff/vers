import { z } from 'zod';
import { hashSchema } from '../hash-schema';

export const stepSchema = z.strictObject({
  id: hashSchema,
  openEntryID: hashSchema,
  previousID: hashSchema,
  result: hashSchema,
  atMs: z.int().nonnegative(),
});
