import { z } from 'zod';
import { nameSchema } from '../goods/name-schema';

export const consentSchema = z.strictObject({
  by: nameSchema,
  untilMs: z.int().nonnegative(),
  signature: nameSchema,
});
