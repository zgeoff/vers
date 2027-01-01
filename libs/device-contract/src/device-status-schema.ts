import { z } from 'zod';
import { deviceRefusalSchema } from './device-refusal-schema';

const stoppedSchema = z.strictObject({
  kind: z.literal('stopped'),
  reason: z.enum([...deviceRefusalSchema.options, 'cannot-save', 'step-differs']),
});

const catchingUpSchema = z.strictObject({
  kind: z.literal('catching-up'),
  fromMs: z.int(),
  atMs: z.int(),
  toMs: z.int(),
});

const doingSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.enum(['idle', 'other-tab-plays', 'playing', 'signed-out']) }),
  z.strictObject({ kind: z.literal('fight-starts'), atMs: z.int() }),
  catchingUpSchema,
  stoppedSchema,
]);

export const deviceStatusSchema = z.strictObject({
  mustSignIn: z.boolean(),

  // the server takes no play from an app this old
  mustUpdate: z.boolean(),

  // the last call to the game got no answer
  isOffline: z.boolean(),

  // when the last fight starts unless a delivery comes first. Null when idle or with no limit
  playsUntilMs: z.int().nullable(),
  doing: doingSchema,
});
