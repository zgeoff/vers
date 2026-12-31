import { z } from 'zod';

const placeSchema = z.union([z.string(), z.number()]);

// a row as both storages hold it
export const savedRowSchema = z.strictObject({
  table: z.string(),
  id: z.array(placeSchema),
  value: z.unknown(),
});
