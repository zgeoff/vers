import { z } from 'zod';
import { nameSchema } from '../goods/name-schema';

export const faucetSchema = z.strictObject({
  kind: z.literal('faucet'),
  reason: nameSchema.max(200),
});
