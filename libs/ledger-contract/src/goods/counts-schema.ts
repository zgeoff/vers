import { z } from 'zod';
import { countSchema } from './count-schema';
import { toListSchema } from './to-list-schema';

const counts = z
  .array(countSchema)
  .refine((rows) => new Set(rows.map((row) => row.name)).size === rows.length);

export const countsSchema = toListSchema(counts);
