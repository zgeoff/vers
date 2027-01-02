import { jsonSchema, planSchema, versionSchema } from '@vers/chain-contract';
import { toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';

const id = z.string().min(1);

const closeSchema = z.strictObject({
  entryID: id,
  historyID: id,
  position: z.int().nonnegative(),
  absenceID: id.nullable(),
  xp: z.int(),
  kills: z.int().nonnegative(),
  seen: z.boolean(),
  state: z.enum(['unsent', 'stored', 'paid', 'lost']),
});

const absenceSchema = z.strictObject({
  id,
  fromMs: z.int(),
  cutoffMs: z.int().nullable(),
  skippedMs: z.int().nonnegative(),
});

const levelUpsSchema = z.strictObject({ absenceID: id, count: z.int().nonnegative() });

const summarySchema = z.strictObject({
  // each time away that the player hasn't been told of, unless it can't be worked out
  levelUps: toListSchema(z.array(levelUpsSchema)),
  absence: absenceSchema.nullable(),
  generation: z.int().nonnegative(),
  closes: toListSchema(z.array(closeSchema)),
});

const identitySchema = z.strictObject({
  avatarID: id,
  accountID: id,
  name: id,
  way: z.enum(['self-found', 'trade']),
  mapSeed: z.int().nonnegative(),
  historyID: id,
  historyAfterID: id.nullable(),
});

const openStageSchema = z.strictObject({
  entryID: id,
  stageID: id.exactOptional(),
  version: versionSchema,
});

const playSchema = z.strictObject({
  lastLinkID: id.nullable(),
  tipEntryID: id.nullable(),
  openStage: openStageSchema.nullable(),
  core: jsonSchema,
  plan: planSchema.nullable(),
  playedUntilMs: z.int(),
});

const sentSchema = z.strictObject({
  lastStoredID: id.nullable(),
  settledID: id.nullable(),

  // what the next start names of the things that a drop can need
  marks: toListSchema(z.array(id)),
  planNumber: z.int().nonnegative(),
  newsAtMs: z.int(),
  endedBy: id.nullable(),
});

const lineSchema = z.strictObject({ stat: id, amount: z.int() });

// what the device knows of an item without the game: what it adds, and no name
const readyItemSchema = z.strictObject({
  itemID: id,
  class: id,
  lines: toListSchema(z.array(lineSchema)),
});

const gearSchema = z.strictObject({
  // the item in each slot. An empty slot has no key
  worn: z.record(id, id),

  // null until the avatar's first choice
  skillID: id.nullable(),

  // the items that can go on with no connection, the worn ones among them
  ready: toListSchema(z.array(readyItemSchema)),
});

// each rules version decides the shape of the build, as it does the core's
export const savedAvatarSchema = z.strictObject({
  summary: summarySchema,
  identity: identitySchema,
  play: playSchema,
  sent: sentSchema,
  gear: gearSchema,
  build: jsonSchema,
});
