import { oc } from '@orpc/contract';
import { mcp } from '@orpc/mcp';
import { nameSchema, toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { heldAvatarsSchema, namedHoldsSchema } from './services/held-avatars-schema';

const avatarIDs = toListSchema(z.array(nameSchema));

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
