import { z } from 'zod';

// takes any value, so a link with a missing or broken part still opens the page, which says so
export const AppSignInSearchSchema = z.object({
  challenge: z.unknown().optional(),
  redirectAddress: z.unknown().optional(),
  state: z.unknown().optional(),
});
