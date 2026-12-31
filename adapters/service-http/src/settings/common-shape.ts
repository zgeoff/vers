import { publicKeysSchema } from '@vers/caller/public-keys';
import { z } from 'zod';

export const commonShape = {
  PORT: z.coerce.number().int().min(1).max(65_535),
  GIT_SHA: z.string().min(1).default('local'),
  FILE: z.string().min(1).optional(),
  FIGHTS_AT_ONCE: z.coerce.number().int().positive().default(1),
  THREADS: z.coerce.number().int().positive().default(1),
  PUBLIC_KEYS: publicKeysSchema,
};
