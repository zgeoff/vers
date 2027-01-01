import { z } from 'zod';

const laptop = { device: z.literal('laptop') };

export const stepSchema = z.union([
  z.strictObject({
    ...laptop,
    kind: z.literal('call'),
    feature: z.string().min(1),
    name: z.string().min(1),
    sent: z.json(),
  }),
  z.strictObject({
    ...laptop,
    kind: z.enum([
      'open-tab',
      'close-tab',
      'leave-fight',
      'lose-delivery-reply',
      'wait-for-pay',
      'earn-pay',
    ]),
  }),
  z.strictObject({
    ...laptop,
    kind: z.literal('start-fight'),
    place: z.int().nonnegative().max(33_554_431),
  }),
  z.strictObject({
    ...laptop,
    kind: z.literal('wear'),
    slot: z.string().min(1),
    item: z.string().regex(/^(?:none|drop-\d{1,4})$/u),
  }),
  z.strictObject({ kind: z.enum(['lose-reply', 'delay-reply']) }),
  z.strictObject({ ...laptop, kind: z.literal('kill-tab'), afterSaves: z.int().nonnegative() }),
  z.strictObject({
    kind: z.literal('kill-service'),
    service: z.enum(['game', 'features', 'keys', 'replay']),
    afterSaves: z.int().nonnegative(),
  }),
  z.strictObject({ ...laptop, kind: z.literal('set-connection'), to: z.enum(['on', 'off']) }),
  z.strictObject({ kind: z.literal('pass-time'), ms: z.int().positive() }),
  z.strictObject({ kind: z.literal('settle') }),
]);

export type Step = z.infer<typeof stepSchema>;
