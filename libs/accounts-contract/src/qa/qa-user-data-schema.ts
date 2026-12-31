import * as z from 'zod';

export const QAUserDataSchema = z.object({
  id: z.string(),
  twoFactor: z.object({ secret: z.string(), uri: z.string() }).nullable(),
});

export type QAUserData = z.infer<typeof QAUserDataSchema>;
