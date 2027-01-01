import { jsonSchema } from '@vers/chain-contract';
import { nameSchema, toListSchema } from '@vers/ledger-contract';
import { MAX_WORN } from '@vers/report';
import { z } from 'zod';
import { buildDropsSchema } from './build-drops-schema';
import { stateSchema } from './state-schema';

// the caller holds the avatar on a wrong figure, so one gets through here
const figureSchema = z.strictObject({
  name: z.enum(['fight/kills', 'play/xp']),
  subject: z.string(),
  amount: z.number(),
});

const differenceSchema = z.strictObject({
  path: z.string().min(1),
  proved: jsonSchema,
  sent: jsonSchema,
});

const wornSchema = z.strictObject({ itemID: nameSchema, class: nameSchema });

const provedSchema = z.strictObject({
  kind: z.literal('proved'),
  state: stateSchema,
  figures: toListSchema(z.array(figureSchema)),

  // the caller checks each stat, because a lib can't read the game's list of them
  drops: buildDropsSchema(nameSchema),

  // what the avatar wore when it opened the stage that this entry closes
  worn: toListSchema(z.array(wornSchema).max(MAX_WORN)),
});

const differsSchema = z.strictObject({
  kind: z.literal('differs'),
  differences: toListSchema(z.array(differenceSchema).min(1)),
});

const stoppedSchema = z.strictObject({
  kind: z.literal('stopped'),
  reason: z.enum(['deadline', 'crashed', 'file-broken']),
});

export const proofSchema = z.discriminatedUnion('kind', [
  provedSchema,
  differsSchema,
  stoppedSchema,
  z.strictObject({ kind: z.literal('busy') }),
]);
