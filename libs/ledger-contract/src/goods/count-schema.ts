import { z } from 'zod';
import { nameSchema } from './name-schema';

export const countSchema = z.strictObject({
  name: nameSchema,
  amount: z.int().min(1).max(1_000_000_000_000),
});
