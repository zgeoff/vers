import * as z from 'zod';

export const SendExistingAccountInputSchema = z.object({
  email: z.email(),
  to: z.email(),
});
