import * as z from 'zod';

export const SendWelcomeInputSchema = z.object({
  to: z.email(),
  usefulUntil: z.coerce.date<Date | string>(),
  verificationCode: z.string(),
  verificationURL: z.url(),
});

export type SendWelcomeInput = z.infer<typeof SendWelcomeInputSchema>;
