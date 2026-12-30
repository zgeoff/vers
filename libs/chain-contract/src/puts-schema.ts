import { toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { jsonSchema } from './json-schema';

export const putsSchema = toListSchema(
  z.array(z.strictObject({ key: jsonSchema, value: jsonSchema })),
);
