import { z } from 'zod';
import { newsSchema } from './news-schema';

const idSchema = z.string().min(1);

const waitReasonSchema = z.enum([
  'not-enough-time',
  'server-catching-up',
  'too-much-unpaid',
  'version-not-known-yet',
]);

const neverReasonSchema = z.enum([
  'fact-lost',
  'malformed',
  'stage-too-long',
  'version-expired',
  'version-went-back',
]);

const outcomeSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('landed') }),
  z.strictObject({
    kind: z.literal('wait'),
    reason: waitReasonSchema,
    retryAfterMs: z.int().nonnegative(),
  }),
  z.strictObject({ kind: z.literal('never'), fromID: idSchema, reason: neverReasonSchema }),
  z.strictObject({ kind: z.literal('resend') }),
  z.strictObject({ kind: z.literal('history-unknown') }),
  z.strictObject({
    kind: z.literal('history-ended'),
    historyID: idSchema,
    reason: z.enum(['avatar-deleted', 'reset', 'signed-out', 'taken-over']),
  }),
]);

export const deliveryReplySchema = z.strictObject({
  lastStoredID: idSchema.nullable(),
  planNumber: z.int().nonnegative(),
  news: newsSchema,
  outcome: outcomeSchema,
});
