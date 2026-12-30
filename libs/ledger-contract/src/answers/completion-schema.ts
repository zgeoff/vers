import { z } from 'zod';
import { doneSchema } from './done-schema';

export const completionSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('completed'), receipt: doneSchema }),
  z.strictObject({ kind: z.literal('absent') }),
  z.strictObject({ kind: z.literal('unknown') }),
]);
