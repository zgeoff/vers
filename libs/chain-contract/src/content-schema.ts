import { z } from 'zod';
import { jsonSchema } from './json-schema';

// any JSON object, because each rules file reads the content of its own version
export const contentSchema: z.ZodType<object, object> = z.record(z.string(), jsonSchema);
