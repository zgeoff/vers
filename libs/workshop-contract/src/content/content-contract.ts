import { oc } from '@orpc/contract';
import { mcp } from '@orpc/mcp';
import { z } from 'zod';
import { estimateSchema, figuresSchema } from '../fights/figures-schema';
import { contentSchema } from './content-schema';

const content = contentSchema.describe('Full content JSON, such as the file from content pull');

const live = z
  .boolean()
  .default(false)
  .describe('Reach the live game in place of the game on this computer');

const game = z.string().describe('The game that this reached');
const input = z.strictObject({ content, live });
const ids = z.array(z.string());

const place = z.object({
  activity: z.string(),
  stage: z.int(),
  pool: z.string(),
  difficulty: z.int(),
});

const failure = z.object({ where: place.nullable(), reason: z.string() });
const failures = z.array(failure);

const report = z.object({
  where: place,
  live: figuresSchema.nullable(),
  checked: figuresSchema.nullable(),
  wonChange: estimateSchema.nullable(),
});

const enemy = z.object({
  enemy: z.looseObject({ id: z.string(), name: z.string() }),
  weight: z.number(),
  alsoIn: ids,
});

const pool = z.object({ id: z.string(), enemies: z.array(enemy) });
const affix = z.object({ name: z.string(), title: z.string() });

const item = z.object({
  name: z.string(),
  title: z.string(),
  mostAffixes: z.int(),
  affixes: z.array(affix),
});

const slot = z.object({ id: z.string(), title: z.string(), items: z.array(item) });

const contentVersion = z
  .string()
  .optional()
  .describe('A content version that was published. Defaults to the live one.');

const isLive = z.boolean().describe('Whether players have these rules');

export const contentContract = {
  status: oc
    .meta(
      mcp.tool({
        description:
          'Say which game the content commands reach, and the content version live there.',
      }),
    )
    .input(z.strictObject({ live }))
    .output(z.object({ game, contentVersion: z.string() })),
  pull: oc
    .errors({
      VERSION_UNKNOWN: {
        data: z.object({ live: z.string() }),
        message: 'Ask for a version that was published, or leave it out for the live one.',
      },
    })
    .meta(
      mcp.tool({
        description:
          'Print the live content as a file to edit, or the numbers of an older version. Its contentVersion always names the live one, so publishing an older version undoes what came after.',
      }),
    )
    .input(z.strictObject({ contentVersion, live }))
    .output(contentSchema),
  show: oc
    .meta(
      mcp.tool({
        description:
          'List the activities, the enemies of each pool and the items that each slot takes in a content file, with the other pools that share each enemy and the affixes that fit each item. Use it to find names for the fight commands.',
      }),
    )
    .input(z.strictObject({ content }))
    .output(z.object({ activities: ids, pools: z.array(pool), slots: z.array(slot) })),
  check: oc
    .meta(
      mcp.tool({
        description:
          'Play each stage of each activity against each pool at difficulties 1 and 100 with the rules in this checkout. Get every failure, and the figures beside the live content, with the largest change in wins first. Nothing goes live.',
      }),
    )
    .input(input)
    .output(z.object({ game, rulesHash: z.string(), isLive, failures, places: z.array(report) })),
  publish: oc
    .errors({
      CONTENT_BROKEN: {
        data: z.object({ failures }),
        message: 'Fix each failure, then publish again.',
      },
      CONTENT_STALE: {
        data: z.object({ version: z.string(), live: z.string() }),
        message:
          'Other content went live since this was pulled. Pull again, and make the change there.',
      },
      VERSION_REPLACED: {
        data: z.object({ live: z.string() }),
        message: 'New rules went live during the publish. Publish again.',
      },
    })
    .meta(
      mcp.tool({
        description:
          'Check content on the rules that players have, then make it live under the next version number. Refuses content with a failure, or pulled before another publish.',
      }),
    )
    .input(input)
    .output(z.object({ game, version: z.string() })),
};
