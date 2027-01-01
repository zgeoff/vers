import type { Json } from '@vers/canonical-json';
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

  const wave = z.array(enemy).check(z.minLength(1));
  const waveList = z.array(wave).check(z.minLength(1), z.maxLength(999));
  const enemyList = z.array(enemy).check(z.minLength(1), z.maxLength(999));
  const duration = schema.TimeSchema.check(z.minimum(1), z.maximum(7_200_000));
  const waves = z.strictObject({ kind: z.literal('waves'), waves: waveList });

  const arrivals = z.strictObject({
    kind: z.literal('arrivals'),
    enemies: enemyList,
    everyMs: duration,
    lastsMs: duration,
  });

  const encounter = z.discriminatedUnion('kind', [waves, arrivals]);

  const input = z.strictObject({
    avatars: z.tuple([z.strictObject(schema.AvatarShape)]),
    maximumMs: duration,
    seed: z.string().check(z.regex(/^[a-f0-9]{32}$/u)),
    encounter,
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

  const core = z.strictObject({
    shape: z.literal(SHAPE),
    xp: schema.TimeSchema.check(z.maximum(MAX_XP)),
    playedMs: schema.TimeSchema,
    openStage: z.nullable(stage),
  });

  return core.parse(stored, { jitless: true });
}
