import { oc } from '@orpc/contract';
import { mcp } from '@orpc/mcp';
import { stringifyCanonical } from '@vers/canonical-json';
import { buildContentSchema } from '@vers/rules/content';
import { resolveEffectStats } from '@vers/rules/workshop';
import type { StatName } from '@vers/stats';
import { z } from 'zod';

const stats = resolveEffectStats();
const document = buildContentSchema(stats, []);

const content = z
  .unknown()
  .transform((value, ctx) => {
    const result = document.safeParse(value, { jitless: true });

    if (!result.success) {
      for (const issue of result.error.issues) {
        ctx.addIssue({ code: 'custom', message: issue.message, path: issue.path });
      }

      return z.NEVER;
    }

    try {
      return { document: result.data, canonical: stringifyCanonical(result.data) };
    } catch {
      ctx.addIssue({ code: 'custom', message: 'Use well-formed Unicode in content.' });

      return z.NEVER;
    }
  })
  .describe('Full content JSON. Start with modules/workshop/woods.json and pool woods.');

const stat = z
  .string()
  .refine(
    (name): name is StatName =>
      name === 'fight/life' || name === 'fight/damage' || stats.includes(name),
    'Use a registered stat',
  );

const line = z.strictObject({ stat, amount: z.int() });

const skill = z.strictObject({
  id: z
    .string()
    .regex(/^[a-zA-Z0-9_-]+$/u)
    .refine((value) => value !== 'none'),
  damageMilli: z.int(),
  attackMs: z.int(),
});

const build = z
  .strictObject({
    level: z.int().positive(),
    intoLevelPercent: z.int().min(0).max(99).default(50),
    lines: z.array(line).default([]),
    skills: z.array(skill).optional(),
  })
  .describe(
    'JSON such as {"level":1}. Add lines in stat units, or replace skills with id, damageMilli and attackMs. XP starts halfway into the level unless you set intoLevelPercent (0–99).',
  );

const fields = {
  content,
  build,
  pool: z.string().describe('Enemy pool ID, such as woods'),
  difficulty: z.int().min(1).max(100).describe('Whole number from 1 to 100'),
  activity: z.string().optional().describe('Activity ID. Defaults to the first activity.'),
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

const estimate = z.union([
  z.object({ value: z.number(), margin: z.number() }),
  z.object({ value: z.null(), reason: z.string() }),
]);

const source = { by: z.string(), from: z.string() };

const figures = z.object({
  wonPercent: estimate,
  secondsToWin: estimate,
  lifeLeftPercent: estimate,
  xpPerHour: estimate,
  dropsPerHour: estimate,
  damagePerFight: z.array(z.object({ ...source, points: estimate })),
});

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
  FIGHT_REFUSED: {
    data: z.object({ reason: z.string() }),
    message: 'Correct the build or the enemy numbers.',
  },
});

const counts = z.record(ends, z.int());

const change = z.object({
  figure: z.string(),
  difference: estimate,
  verdict: z.enum(['higher', 'lower', 'no-clear-change', 'too-little-to-say']),
});

const arrivals = z.array(z.object({ group: z.int(), atSeconds: z.number(), lifeLeft: z.number() }));
const damage = z.array(z.object({ ...source, points: z.number() }));

export const contract = {
  fight: {
    play: fight
      .meta(
        mcp.tool({
          description:
            'Try --content-file modules/workshop/woods.json --pool woods --difficulty 1 --build \'{"level":1}\' over 100–10,000 fights. Get averages with 95% margins, end counts and fight numbers. Use compare for changes and explain for individual hits.',
        }),
      )
      .input(z.strictObject({ ...fields, fights }))
      .output(
        z.object({
          ran,
          figures,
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
          secondBuild: build.optional(),
        }),
      )
      .output(
        z.object({
          ran,
          first: figures,
          second: figures,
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
  },
};
