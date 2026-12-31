import { oc } from '@orpc/contract';
import { mcp } from '@orpc/mcp';
import { z } from 'zod';
import { contentSchema } from './content-schema';

const name = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
  .describe('Lowercase words, digits and hyphens, such as harder-wolves');

const drafts = z.array(z.object({ name: z.string(), savedAtMs: z.number() }));
const names = z.array(z.string());

const draft = oc.errors({
  DRAFT_UNKNOWN: {
    data: z.object({ drafts: names }),
    message: 'Choose a saved draft.',
  },
});

export const draftContract = {
  list: oc
    .meta(
      mcp.tool({
        description: 'List the drafts saved in this checkout, newest first, with when each saved.',
      }),
    )
    .output(drafts),
  read: draft
    .meta(
      mcp.tool({
        description:
          'Print a saved draft as a content file. Use content pull for content that is live.',
      }),
    )
    .input(z.strictObject({ name }))
    .output(contentSchema),
  save: oc
    .meta(
      mcp.tool({
        description:
          'Save content under a name in this checkout, in place of any draft with that name. The workshop page opens the same drafts. Nothing goes live.',
      }),
    )
    .input(z.strictObject({ name, content: contentSchema }))
    .output(z.object({ savedAtMs: z.number() })),
  remove: draft
    .meta(mcp.tool({ description: 'Delete a saved draft. Live content stays.' }))
    .input(z.strictObject({ name }))
    .output(z.object({ kind: z.literal('removed') })),
};
