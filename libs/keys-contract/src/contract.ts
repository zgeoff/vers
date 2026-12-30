import { oc } from '@orpc/contract';
import { z } from 'zod';

const idSchema = z.string().regex(/^[A-Za-z0-9_-]+$/u);
const entryIDSchema = z.string().regex(/^[0-9a-f]{64}$/u);

// the entry that made the item, and its place and base when a fight dropped it
const itemIDSchema = z.string().regex(/^[0-9a-f]{64}(?::(?:0|[1-9][0-9]*):[A-Za-z0-9_/-]+)?$/u);

// 32 bytes in hex, because JSON holds no bytes
const keySchema = z.strictObject({
  kind: z.literal('key'),
  key: z.string().regex(/^[0-9a-f]{64}$/u),
});

export const contract = {
  readStageKey: oc
    .input(z.strictObject({ avatarID: idSchema, closingEntryID: entryIDSchema }))
    .output(keySchema),
  readCraftKey: oc
    .input(z.strictObject({ avatarID: idSchema, burntItemID: itemIDSchema }))
    .output(keySchema),
  readNodeKey: oc.input(z.strictObject({ avatarID: idSchema, nodeID: idSchema })).output(keySchema),
};
