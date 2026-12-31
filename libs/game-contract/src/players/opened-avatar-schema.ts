import {
  jsonSchema,
  planSchema,
  stepSchema,
  versionSchema,
  wearFactSchema,
} from '@vers/chain-contract';
import { toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { newsSchema } from './news-schema';

const idSchema = z.string().min(1);
const storedIDs = toListSchema(z.array(idSchema));

const openStageSchema = z.strictObject({
  entryID: idSchema,
  version: versionSchema,
  steps: toListSchema(z.array(stepSchema)),
});

const openedSchema = z.strictObject({
  kind: z.literal('opened'),
  name: idSchema,
  way: z.enum(['self-found', 'trade']),
  mapSeed: z.int().nonnegative(),
  historyID: idSchema,
  historyAfterID: idSchema.nullable(),
  lastStoredID: idSchema.nullable(),
  tipEntryID: idSchema.nullable(),
  core: jsonSchema,
  openStage: openStageSchema.nullable(),
  storedIDs,
  gear: toListSchema(z.array(wearFactSchema)),
  plan: planSchema.nullable(),
  sinceLastLinkMs: z.int().nullable(),
  news: newsSchema,
});

export const openedAvatarSchema = z.discriminatedUnion('kind', [
  openedSchema,
  z.strictObject({ kind: z.literal('not-your-device'), storedIDs }),
]);
