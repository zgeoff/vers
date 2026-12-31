import { z } from 'zod';

export const versionSchema = z.strictObject({
  number: z.int().nonnegative(),
  fileHash: z.string().min(1),
  contentVersion: z.string().min(1),
  lowestAppNumber: z.int().nonnegative(),
  goodForMs: z.int().nonnegative(),
});
