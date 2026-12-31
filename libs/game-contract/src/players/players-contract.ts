import { oc } from '@orpc/contract';
import { contentSchema, jsonSchema, revealedNodeSchema } from '@vers/chain-contract';
import { accountSchema, buildGearRowSchema, nameSchema, toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { deliveryReplySchema } from './delivery-reply-schema';
import { deliverySchema } from './delivery-schema';
import { openedAvatarSchema } from './opened-avatar-schema';
import { rewardsPageSchema } from './rewards-page-schema';

const id = z.string().min(1);
const ids = toListSchema(z.array(id));
const avatarID = id;
const deviceID = id;
const historyID = id;
const afterID = id.nullable();
const lastStoredID = id.nullable();
const signInNumber = z.int().positive();
const name = z.string().regex(/^[A-Za-z]{3,16}$/u);
const way = z.enum(['self-found', 'trade']);

const listedAvatarSchema = z.strictObject({
  avatarID,
  name,
  way,
  xp: z.int().nonnegative(),
  level: z.int().positive(),
  createdAtMs: z.int().nonnegative(),
});

const recordSchema = z.strictObject({
  key: z.strictObject({ kind: z.literal('node'), id }),
  value: jsonSchema,
});

const recordsSchema = toListSchema(z.array(recordSchema));

const recordsPageSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('page'), records: recordsSchema, nextID: id.nullable() }),
  z.strictObject({ kind: z.literal('moved') }),
]);

const gearRowSchema = buildGearRowSchema(nameSchema);

const goodsSchema = z.strictObject({
  account: accountSchema,
  gear: toListSchema(z.array(gearRowSchema).max(500)),
});

const createdSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('created'), avatar: listedAvatarSchema }),
  z.strictObject({ kind: z.literal('name-taken') }),
  z.strictObject({ kind: z.literal('too-many'), most: z.literal(5) }),
]);

const renamedSchema = z.strictObject({ kind: z.enum(['renamed', 'name-taken']) });
const deletedSchema = z.strictObject({ kind: z.enum(['deleted', 'name-differs']) });
const startSchema = z.strictObject({ avatarID, historyID, afterID });
const histories = toListSchema(z.array(startSchema));
const timeLeftMs = z.int().nonnegative().nullable();
const restoredToMs = z.int().nullable();

const takenSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('taken'), timeLeftMs, restoredToMs }),
  z.strictObject({ kind: z.literal('later-sign-in-won') }),
]);

const keepSchema = z.strictObject({ avatarID, historyID, lastStoredID });
const keep = toListSchema(z.array(keepSchema));
const keptSchema = z.strictObject({ avatarID, lastEntryID: id.nullable() });
const kept = toListSchema(z.array(keptSchema));

const leftSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.enum(['left', 'not-your-device']), kept }),
  z.strictObject({ kind: z.enum(['later-sign-in-won', 'links-missing']) }),
]);

const call = oc.errors({
  APP_OUTDATED: {},
  UNAUTHORIZED: {},
  NOT_FOUND: {},
  SERVICE_UNAVAILABLE: {},
});

const nodesSchema = toListSchema(z.array(revealedNodeSchema));
const avatarsSchema = toListSchema(z.array(listedAvatarSchema));

export const playersContract = {
  deliver: call.input(deliverySchema).output(deliveryReplySchema),
  openAvatar: call
    .input(z.strictObject({ avatarID, deviceID, unsentIDs: ids }))
    .output(openedAvatarSchema),
  readRecords: call
    .input(z.strictObject({ avatarID, lastStoredID, afterID }))
    .output(recordsPageSchema),
  revealNodes: call.input(z.strictObject({ avatarID, nodeIDs: ids })).output(nodesSchema),
  readContent: call.input(z.strictObject({ contentVersion: id })).output(contentSchema),
  readRulesFile: call
    .input(z.strictObject({ fileHash: id }))
    .output(z.strictObject({ source: z.string() })),
  readRewards: call
    .input(z.strictObject({ avatarID, cursor: z.string().nullable() }))
    .output(rewardsPageSchema),
  readGoods: call.input(z.strictObject({ avatarID, afterID })).output(goodsSchema),
  createAvatar: call.input(z.strictObject({ requestID: id, name, way })).output(createdSchema),
  listAvatars: call.output(avatarsSchema),
  renameAvatar: call.input(z.strictObject({ avatarID, name })).output(renamedSchema),
  deleteAvatar: call.input(z.strictObject({ avatarID, name: id })).output(deletedSchema),
  createSignInNumber: call.output(z.strictObject({ signInNumber })),
  takeDevice: call.input(z.strictObject({ deviceID, signInNumber, histories })).output(takenSchema),
  leaveDevice: call.input(z.strictObject({ deviceID, signInNumber, keep })).output(leftSchema),
};
