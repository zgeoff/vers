import { z } from 'zod';
import { countSchema } from '../goods/count-schema';
import { nameSchema } from '../goods/name-schema';
import { toListSchema } from '../goods/to-list-schema';

const buyers = toListSchema(z.array(nameSchema).min(1).max(100));

const termSchema = z.strictObject({
  kind: z.literal('sell'),
  to: z.union([z.literal('anyone'), buyers]),
  for: countSchema,
});

export const termsSchema = toListSchema(z.array(termSchema).max(10));
