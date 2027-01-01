import { z } from 'zod';

const count = z.coerce.number().int().positive().default(1);

export const optionalShape = {
  FILE: z.string().min(1).optional(),
  FIGHTS_AT_ONCE: count,
  THREADS: count,
};
