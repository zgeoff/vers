import { createAppCodeInputSchema } from '@vers/accounts-contract';
import { z } from 'zod';

export const appSignInSchema = z.object({
  challenge: createAppCodeInputSchema.shape.challenge,
  redirectAddress: createAppCodeInputSchema.shape.redirectAddress,
  state: z.string().regex(/^[\w-]{22,200}$/u),
});
