import {
  contentSchema,
  entrySchema,
  hashSchema,
  revealedNodeSchema,
  stepSchema,
  wearFactSchema,
} from '@vers/chain-contract';
import { toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { rulesFileSchema } from '../rules-file-schema';
import { stateSchema } from './state-schema';

// the longest stage that a device can play
const stageTimeSchema = z.int().min(0).max(7_200_000);
const playedStepSchema = stepSchema.extend({ atMs: stageTimeSchema });

const playedEntrySchema = entrySchema.extend({
  playedMs: stageTimeSchema,
  steps: toListSchema(z.array(playedStepSchema).max(1000)),
  nodes: toListSchema(z.array(revealedNodeSchema)),
  gear: toListSchema(z.array(wearFactSchema)),
  content: contentSchema,
});

export const fightSchema = z.strictObject({
  settled: stateSchema,
  entry: playedEntrySchema,

  // 32 bytes in hex, and null unless the entry closes a stage
  stageKey: hashSchema.nullable(),
  rulesFile: rulesFileSchema,
});
