import { nameSchema, toListSchema } from '@vers/ledger-contract';
import { MAX_WORN } from '@vers/report';
import { z } from 'zod';

const figureSchema = z.strictObject({
  name: z.enum(['fight/kills', 'play/xp']),
  amount: z.int().nonnegative(),
  subject: z.string(),
});

const wornSchema = z.array(z.strictObject({ itemID: nameSchema, class: nameSchema })).max(MAX_WORN);

const reportSchema = z.strictObject({
  stream: z.literal('play'),
  number: z.int().positive(),
  avatarID: nameSchema,
  playedAtMs: z.int().nonnegative(),
  worn: toListSchema(wornSchema),
  figures: toListSchema(z.array(figureSchema).min(1).max(200)),
});

export const reportPageSchema = z.strictObject({
  kind: z.literal('reports'),
  last: z.int().nonnegative(),
  reports: toListSchema(z.array(reportSchema).max(500)),
});
