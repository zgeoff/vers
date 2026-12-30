import { jsonSchema, revealedNodeSchema, statedSchema } from '@vers/chain-contract';
import { toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { contentSchema } from '../content-schema';

// a chain can record how the rules refuse a draft, so any kind passes
const draftSchema = z.strictObject({ kind: z.string(), body: jsonSchema });

const chainInputSchema = z.strictObject({
  name: z.string().min(1),
  version: z.int(),
  content: contentSchema,
  facts: toListSchema(z.array(revealedNodeSchema)),
  mapSeed: z.int(),
  avatarID: z.string(),
  from: statedSchema,
  drafts: toListSchema(z.array(draftSchema)),
});

const chainStepSchema = z.union([
  z.strictObject({ result: z.string() }),
  z.strictObject({ refused: z.string() }),
]);

const chainSchema = z.strictObject({
  input: chainInputSchema,
  result: toListSchema(z.array(chainStepSchema)),
});

export const chainsSchema = toListSchema(z.array(chainSchema).min(1));
