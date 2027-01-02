import { oc } from '@orpc/contract';
import { mcp } from '@orpc/mcp';
import { nameSchema, toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { heldAvatarsSchema, namedHoldsSchema } from './services/held-avatars-schema';

const avatarIDs = toListSchema(z.array(nameSchema));
const share = z.number().min(0).max(1);

const rankedAvatarSchema = z.strictObject({
  avatarID: nameSchema,
  fights: z.int().positive(),
  abandoned: z.int().nonnegative(),
  share,
});

const leaverRankingSchema = z.strictObject({
  avatars: toListSchema(z.array(rankedAvatarSchema)).describe('The highest share first'),
  shareOfAll: share
    .nullable()
    .describe('The share across every avatar, those left out among them. Null with no fights.'),
  leftOut: z.int().nonnegative().describe('The avatars with under 50 fights'),
});

const retryInputSchema = z
  .strictObject({
    avatar: nameSchema.optional().describe('The ID of one held avatar'),
    rulesVersion: z
      .int()
      .positive()
      .optional()
      .describe('A rules version. Retries every avatar held on it.'),
  })
  .refine((input) => (input.avatar === undefined) !== (input.rulesVersion === undefined), {
    error: 'Give either avatar or rulesVersion',
  });

// The commands an agent runs on the live game. Their flags, help and exit codes come from here.
export const operatorContract = {
  fights: {
    rankLeavers: oc
      .meta(
        mcp.tool({
          description:
            'Rank the avatars by the share of their settled fights that they abandoned, the highest first. A fight counts as abandoned when the player left it or started another one over it. Leaves out each avatar with under 50 fights, and says how many. A high share is a reason to look and no verdict, because an honest player may leave often.',
        }),
      )
      .output(leaverRankingSchema),
  },
  holds: {
    list: oc
      .meta(
        mcp.tool({
          description:
            'List each avatar whose rewards have stopped, because the server played a fight again and got another result than the device. Shows what differs. Many avatars held on one version point at the rules file of that version. One avatar alone points at its device or its own play.',
        }),
      )
      .output(heldAvatarsSchema),
    retry: oc
      .errors({
        NOT_HELD: {
          data: z.object({ held: namedHoldsSchema }),
          message: 'No held avatar matches. Pick one of those in held, or stop if it is empty.',
        },
      })
      .meta(
        mcp.tool({
          description:
            'Check a held avatar again, from the entry that differed, and pay all that waited once it matches. Run it after the bug is fixed and released. It only checks again, so it is safe to run: an avatar that still differs is held again. Then run holds list to see the result.',
        }),
      )
      .input(retryInputSchema)
      .output(z.strictObject({ retried: avatarIDs })),
  },
};
