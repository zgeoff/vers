import { MAX_WORN } from '@vers/report';
import type { StatName } from '@vers/stats';
import { z } from 'zod/mini';
import { isSlotID } from '../is-slot-id';
import { isNodeID } from '../map/is-node-id';

export function buildSchemas() {
  const IDSchema = z.string().check(z.regex(/^[a-zA-Z0-9_-]+$/u));
  const ItemIDSchema = z.string().check(z.regex(/^[a-zA-Z0-9_/:-]+$/u));
  const ItemClassSchema = z.string().check(z.regex(/^[a-zA-Z0-9_/-]+$/u));
  const SlotSchema = z.string().check(z.refine(isSlotID));

  const WornSchema = z
    .record(SlotSchema, ItemIDSchema)
    .check(z.refine((worn) => Object.keys(worn).length <= MAX_WORN));

  const NodeSchema = z.string().check(z.refine(isNodeID));
  const TimeSchema = z.int().check(z.minimum(0));
  const StageIDSchema = z.string().check(z.refine(isStageID));

  const MarkSchema = z.strictObject({
    name: z.string().check(z.regex(/^[a-zA-Z0-9_/-]+$/u)),
    grantID: z.string().check(z.minLength(1)),
  });

  const MarksSchema = z.array(MarkSchema).check(
    z.maxLength(20),
    z.refine((marks) =>
      marks.every((mark, index) => index === 0 || (marks[index - 1]?.name ?? '') < mark.name),
    ),
  );

  const SkillSchema = z.strictObject({
    id: IDSchema,
    leastMilli: TimeSchema,
    mostMilli: TimeSchema,
    attackMs: TimeSchema,
  });

  const LineSchema = z.strictObject({
    stat: z.custom<StatName>(
      (value) => typeof value === 'string' && /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/u.test(value),
    ),
    amount: z.int(),
  });

  const SetupShape = {
    level: TimeSchema,
    lines: z.array(LineSchema),
    skills: z.array(SkillSchema),
  };

  const AvatarShape = {
    build: z.strictObject(SetupShape),
    condition: z.strictObject({ lifeMilli: TimeSchema }),
  };

  return {
    IDSchema,
    ItemIDSchema,
    ItemClassSchema,
    SlotSchema,
    WornSchema,
    NodeSchema,
    TimeSchema,
    StageIDSchema,
    MarksSchema,
    SetupShape,
    AvatarShape,
  };
}

function isStageID(id: string) {
  const [node, start, stage] = id.split(':');

  if (node === undefined || !isNodeID(node)) {
    return false;
  }

  const first = Number(start);
  const next = Number(stage);

  return (
    Number.isSafeInteger(first) &&
    first >= 0 &&
    Number.isSafeInteger(next) &&
    next >= 0 &&
    id === `${node}:${first}:${next}`
  );
}
