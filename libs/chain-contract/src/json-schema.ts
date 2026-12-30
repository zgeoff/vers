import type { Json } from '@vers/canonical-json';
import { z } from 'zod';

export const jsonSchema: z.ZodType<Json, Json> = z.json();
