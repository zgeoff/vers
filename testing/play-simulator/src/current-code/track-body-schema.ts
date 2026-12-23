import { z } from 'zod';
import { SentStepsSchema } from './sent-steps-schema';

export const TrackBodySchema = z.object({
  json: z.object({ activityID: z.string(), checkpoints: SentStepsSchema }),
});
