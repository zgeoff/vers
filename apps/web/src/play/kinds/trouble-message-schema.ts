import { z } from 'zod';

// what the worker of a local game tells its page
export const TroubleMessageSchema = z.object({
  trouble: z.enum(['failed', 'newer', 'other-tab', 'silent']).nullable(),
});

export type TroubleMessage = z.infer<typeof TroubleMessageSchema>;
