import { CheckpointBatchEntrySchema } from '@vers/contract-activity';
import { z } from 'zod';

export const SentStepsSchema = z.array(
  CheckpointBatchEntrySchema.pick({ hash: true, payload: true, version: true }),
);
