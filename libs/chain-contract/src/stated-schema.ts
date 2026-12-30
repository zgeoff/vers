import { z } from 'zod';
import { jsonSchema } from './json-schema';
import { putsSchema } from './puts-schema';

export const statedSchema = z.strictObject({ core: jsonSchema, pay: jsonSchema, puts: putsSchema });
