import { z } from 'zod';

const at = { device: z.enum(['laptop', 'phone']) };

export const stepSchema = z.union([
  z.strictObject({
    ...at,
    kind: z.literal('call'),
    feature: z.string().min(1),
    name: z.string().min(1),
    sent: z.json(),
  }),
  z.strictObject({
    ...at,
    kind: z.enum([
      'open-tab',
      'close-tab',
      'sign-in',
      'sign-out',
      'leave-fight',
      'go-on',
      'end-run',
      'lose-delivery-reply',
      'wait-for-pay',
    ]),
  }),

  // with no device, the player goes to the one they signed in on last
  z.strictObject({ device: at.device.optional(), kind: z.literal('earn-pay') }),
  z.strictObject({
    ...at,
    kind: z.literal('start-fight'),
    place: z.int().nonnegative().max(33_554_431),
  }),
  z.strictObject({
    ...at,
    kind: z.literal('wear'),
    slot: z.string().min(1),
    item: z.string().regex(/^(?:none|drop-\d{1,4})$/u),
  }),
  z.strictObject({ kind: z.enum(['lose-reply', 'delay-reply']) }),
  z.strictObject({ ...at, kind: z.literal('kill-tab'), afterSaves: z.int().nonnegative() }),
  z.strictObject({
    kind: z.literal('kill-service'),
    service: z.enum(['game', 'features', 'keys', 'replay']),
    afterSaves: z.int().nonnegative(),
  }),
  z.strictObject({ ...at, kind: z.literal('set-connection'), to: z.enum(['on', 'off']) }),
  z.strictObject({ ...at, kind: z.literal('set-at-break'), to: z.enum(['go-on', 'wait']) }),
  z.strictObject({ kind: z.literal('ship-update'), part: z.enum(['content', 'rules']) }),
  z.strictObject({ kind: z.literal('pass-time'), ms: z.int().positive() }),
  z.strictObject({ kind: z.literal('settle') }),
]);

export type Step = z.infer<typeof stepSchema>;
