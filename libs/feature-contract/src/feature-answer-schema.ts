import { jsonSchema } from '@vers/chain-contract';
import { z } from 'zod';

export const featureAnswerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('answered'), answer: jsonSchema }),
  z.strictObject({ kind: z.enum(['bad-input', 'no-such-avatar', 'no-such-call', 'unknown']) }),
]);
