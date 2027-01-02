import { nameSchema, toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';

const fightSchema = z.strictObject({
  entryID: nameSchema,
  avatarID: nameSchema,
  end: z.enum(['ended', 'left', 'replaced']),
});

export const fightPageSchema = z.strictObject({
  fights: toListSchema(z.array(fightSchema)),
  nextID: nameSchema.nullable(),
});
