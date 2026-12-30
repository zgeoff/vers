import { z } from 'zod';

export const revealedNodeSchema = z.strictObject({
  kind: z.literal('revealed-node'),
  id: z.string().min(1),
  contentsRoll: z.int(),
  seed: z.string().regex(/^[0-9a-f]{32}$/u),
});
