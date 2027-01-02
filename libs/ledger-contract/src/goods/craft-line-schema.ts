import { z } from 'zod';
import { nameSchema } from './name-schema';

// one line that a craft may add, with its chance in millionths
export const craftLineSchema = z.strictObject({
  affix: nameSchema,
  title: nameSchema,
  stat: nameSchema,
  least: z.int(),
  most: z.int(),
  chance: z.int().min(0).max(1_000_000),
});
