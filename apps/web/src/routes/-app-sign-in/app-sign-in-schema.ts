import { createAppCodeInputSchema } from '@vers/accounts-contract';
import { z } from 'zod';

// what the desktop app puts in the link that it opens
export const appSignInSchema = z.object({
  challenge: createAppCodeInputSchema.shape.challenge,
  redirectAddress: createAppCodeInputSchema.shape.redirectAddress,
  state: z.string().regex(/^[\w-]{22,200}$/u),
});
