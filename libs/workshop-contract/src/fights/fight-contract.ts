import { oc } from '@orpc/contract';
import { mcp } from '@orpc/mcp';
import { z } from 'zod';
import { contentSchema } from '../content/content-schema';
import { buildSchema } from './build-schema';
import { estimateSchema, figuresSchema } from './figures-schema';

const content = contentSchema.describe(
  'Full content JSON. Start with modules/play/starting-content.json and pool woods.',
);

const fields = {
  content,
  build: buildSchema,
  pool: z.string().describe('Enemy pool ID, such as woods'),
  difficulty: z.int().min(1).max(100).describe('Whole number from 1 to 100'),
  activity: z.string().optional().describe('Activity ID. Defaults to the first activity.'),
  stage: z.int().min(1).default(1).describe('Stage of the activity, from 1. Defaults to 1.'),
  seed: z
    .string()
    .refine((value) => value.isWellFormed())
    .default('1')
    .describe('Use the same text to replay the same luck. Defaults to 1.'),
};

const fights = z
  .int()
  .min(100)
  .max(10_000)
  .default(1000)
  .describe('100 to 10,000 fights per side. Defaults to 1,000.');

const ran = z.object({
  command: z.string(),
  input: z.record(z.string(), z.json()),
  rulesHash: z.string(),
  commit: z.string().nullable(),
  contentHashes: z.array(z.string()),
});

const numbers = z.array(z.int());
const some = z.object({ count: z.int(), fights: numbers });
const ends = z.enum(['won', 'death', 'time-limit', 'event-limit']);
const loss = z.object({ points: z.number(), left: z.number() });
const actors = { by: z.string(), to: z.string() };
const hit = z.object({ ...actors, id: z.int(), skill: z.string(), damage: z.number() });

const moment = z.discriminatedUnion('kind', [
  z.object({ atSeconds: z.number(), kind: z.literal('enemies-arrived'), group: z.int() }),
  z.object({
    atSeconds: z.number(),
    kind: z.literal('skill-used'),
    by: z.string(),
    skill: z.string(),
  }),
  z.object({
    atSeconds: z.number(),
    kind: z.literal('hit-finished'),
    hit,
    lost: loss,
  }),
  z.object({
    atSeconds: z.number(),
    kind: z.literal('hurt'),
    ...actors,
    effect: z.string(),
    lost: loss,
  }),
  z.object({ atSeconds: z.number(), kind: z.literal('died'), who: z.string(), by: z.string() }),
]);

const ids = z.array(z.string());

const fight = oc.errors({
  POOL_UNKNOWN: {
    data: z.object({ pools: ids }),
    message: 'Choose a pool from the supplied content.',
  },
  ACTIVITY_UNKNOWN: {
    data: z.object({ activities: ids }),
    message: 'Choose an activity present in the supplied content.',
  },
  STAGE_UNKNOWN: {
    data: z.object({ stages: z.int() }),
    message: 'Choose a stage that the activity has.',
  },
  FIGHT_REFUSED: {
    data: z.object({ reason: z.string() }),
    message: 'Correct the build or the enemy numbers.',
  },
});

const counts = z.record(ends, z.int());

const change = z.object({
  figure: z.string(),
  difference: estimateSchema,
  verdict: z.enum(['higher', 'lower', 'no-clear-change', 'too-little-to-say']),
});

const arrivals = z.array(z.object({ group: z.int(), atSeconds: z.number(), lifeLeft: z.number() }));
const damage = z.array(z.object({ by: z.string(), from: z.string(), points: z.number() }));
const point = z.object({ value: z.number(), figures: figuresSchema });

const sweepChange = z
  .strictObject({
    path: z.string().describe('Such as encounter.archetypes.wolf.baseLife, or build.level'),
    from: z.number(),
    to: z.number(),
    steps: z.int().min(2).max(20),
  })
  .describe(
    'JSON such as {"path":"encounter.archetypes.wolf.baseLife","from":10,"to":30,"steps":5}. A member of a list goes by its ID or name. Takes 2 to 20 values, both ends included, each rounded to a whole number. Values that round alike play once.',
  );

export const fightContract = {
  play: fight
    .meta(
      mcp.tool({
        description:
          'Try --content-file modules/play/starting-content.json --pool woods --difficulty 1 --build \'{"level":1}\' over 100–10,000 fights. Get averages with 95% margins, end counts and fight numbers. Use compare for changes and explain for individual hits.',
      }),
    )
    .input(z.strictObject({ ...fields, fights }))
    .output(
      z.object({
        ran,
        figures: figuresSchema,
        ends: counts,
        lookAt: z.object({ won: numbers, lost: numbers }),
      }),
    ),
  compare: fight
    .errors({ SIDES_EQUAL: { message: 'Supply a second build or second content.' } })
    .meta(
      mcp.tool({
        description:
          'Measure a change over 100–10,000 paired fights. Differences are second minus first. Time to win and remaining life use common wins only. Use explain on a fight won by one side.',
      }),
    )
    .input(
      z.strictObject({
        ...fields,
        fights,
        secondContent: content.optional(),
        secondBuild: buildSchema.optional(),
      }),
    )
    .output(
      z.object({
        ran,
        first: figuresSchema,
        second: figuresSchema,
        bothWon: z.int(),
        onlyFirstWon: some,
        onlySecondWon: some,
        changes: z.array(change),
      }),
    ),
  explain: fight
    .meta(
      mcp.tool({
        description:
          'Replay a zero-based fight from play or compare. See when each group of enemies arrived and your life then, damage in points and the last 50 moments (up to 10,000). Use play for rates across fights.',
      }),
    )
    .input(
      z.strictObject({
        ...fields,
        fight: z
          .int()
          .nonnegative()
          .describe('Fight number from lookAt or a comparison, starting at 0'),
        moments: z.int().min(0).max(10_000).default(50),
      }),
    )
    .output(
      z.object({
        ran,
        end: ends,
        seconds: z.number(),
        lifeLeft: z.number(),
        arrivals,
        damage,
        moments: z.array(moment),
        momentsLeftOut: z.int(),
      }),
    ),
  sweep: fight
    .errors({
      CHANGE_UNKNOWN: {
        data: z.object({ paths: ids }),
        message: 'Name a number that the content or the build holds.',
      },
    })
    .meta(
      mcp.tool({
        description:
          'Try one number of the content or the build over a range, with the same luck at each value. Get the averages at each. Use compare to measure one change with a margin on the difference.',
      }),
    )
    .input(z.strictObject({ ...fields, fights, change: sweepChange }))
    .output(z.object({ ran, points: z.array(point) })),
};
