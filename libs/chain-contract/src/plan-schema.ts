import { z } from 'zod';

const idSchema = z.string().min(1);

const repeatsSchema = z.strictObject({
  kind: z.literal('start'),
  activityID: idSchema,
  nodeID: idSchema,
});

export const planSchema = z.strictObject({
  number: z.int().nonnegative(),
  afterDefeat: z.enum(['retry', 'stop']),

  // whether the next stage of a run opens by itself, or waits for the player
  atBreak: z.enum(['go-on', 'wait']),
  repeats: repeatsSchema.nullable(),
});
