import { z } from 'zod';

export const chainsAnswerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.enum(['match', 'busy', 'stopped']) }),
  z.strictObject({ kind: z.literal('differs'), chain: z.string().min(1) }),
]);
