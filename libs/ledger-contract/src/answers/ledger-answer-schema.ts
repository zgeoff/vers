import { z } from 'zod';
import { doneSchema } from './done-schema';
import { refusalSchema } from './refusal-schema';

export const ledgerAnswerSchema = z.discriminatedUnion('kind', [
  doneSchema,
  z.strictObject({ kind: z.literal('in-use'), untilMs: z.int().nonnegative().nullable() }),
  z.strictObject({ kind: z.literal('refused'), why: refusalSchema }),
  z.strictObject({ kind: z.literal('unknown') }),
]);
