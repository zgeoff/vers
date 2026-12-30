import { z } from 'zod';
import { countSchema } from './count-schema';

export const countsSchema = z
  .array(countSchema)
  .refine((rows) => new Set(rows.map((row) => row.name)).size === rows.length)
  .readonly();
