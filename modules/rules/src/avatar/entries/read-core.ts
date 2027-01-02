import type { Json } from '@vers/canonical-json';
import { buildEncounterKinds } from '@vers/fight';
import { MAX_WORN } from '@vers/report';
import { z } from 'zod/mini';
import { MAX_XP, SHAPE } from '../constants';
import type { AvatarCore } from '../types';
import { buildSchemas } from './build-schemas';

export function readCore(stored: Json): AvatarCore {
  const schema = buildSchemas();

  const enemy = z.strictObject({
    ...schema.SetupShape,
    kind: schema.IDSchema,
    xp: schema.TimeSchema,
  });

  const group = z.array(enemy).check(z.minLength(1));
  const groups = z.array(group).check(z.minLength(1), z.maxLength(999));

  const input = z.strictObject({
    avatars: z.tuple([z.strictObject(schema.AvatarShape)]),
    maximumMs: schema.TimeSchema.check(z.minimum(1), z.maximum(7_200_000)),
    seed: z.string().check(z.regex(/^[a-f0-9]{32}$/u)),
    encounter: z.union(buildEncounterKinds().map((kind) => kind.buildSchema(groups))),
  });

  const stage = z.strictObject({
    id: schema.StageIDSchema,
    version: schema.TimeSchema,
    activityID: schema.IDSchema,
    marks: schema.MarksSchema,
    place: z.strictObject({
      avatarID: schema.IDSchema,
      nodeID: schema.NodeSchema,
      startNumber: schema.TimeSchema,
      stageNumber: schema.TimeSchema,
    }),
    input,
    worn: z
      .array(z.strictObject({ itemID: schema.ItemIDSchema, class: schema.ItemClassSchema }))
      .check(z.maxLength(MAX_WORN)),
  });

  const runBreak = z.strictObject({
    activityID: schema.IDSchema,
    nodeID: schema.NodeSchema,
    nextStage: schema.TimeSchema.check(z.minimum(1)),
  });

  const core = z.strictObject({
    shape: z.literal(SHAPE),
    xp: schema.TimeSchema.check(z.maximum(MAX_XP)),
    playedMs: schema.TimeSchema,
    openStage: z.nullable(stage),
    runBreak: z.nullable(runBreak),
  });

  return core.parse(stored, { jitless: true });
}
