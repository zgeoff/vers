import { z } from 'zod';
import { countSchema } from '../goods/count-schema';
import { nameSchema } from '../goods/name-schema';

const termSchema = z.strictObject({
  kind: z.literal('sell'),
  to: z.union([z.literal('anyone'), z.array(nameSchema).min(1).max(100).readonly()]),
  for: countSchema,
});

export const termsSchema = z.array(termSchema).max(10).readonly();
