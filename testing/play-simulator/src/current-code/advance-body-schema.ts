import { z } from 'zod';
import { SentStepsSchema } from './sent-steps-schema';

const StartSchema = z.object({ scopeID: z.string() });
const ContinuationSchema = z.object({ checkpoints: SentStepsSchema, id: z.string() });

export const AdvanceBodySchema = z.object({
  json: z.object({
    activityID: z.string(),
    activityStart: StartSchema.optional(),
    continuations: z.array(ContinuationSchema),
  }),
});
