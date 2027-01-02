import { oc } from '@orpc/contract';
import {
  contentSchema,
  jsonSchema,
  revealedNodeSchema,
  wearFactSchema,
} from '@vers/chain-contract';
import { toListSchema } from '@vers/ledger-contract';
import { z } from 'zod';
import { deliveryReplySchema } from './delivery-reply-schema';
import { deliverySchema } from './delivery-schema';
import { gearRightSchema } from './gear-right-schema';
import { openedAvatarSchema } from './opened-avatar-schema';
import { screenCalls } from './screen-calls';

const id = z.string().min(1);
const ids = toListSchema(z.array(id));
const avatarID = id;
const deviceID = id;
const historyID = id;
const afterID = id.nullable();
const lastStoredID = id.nullable();
const signInNumber = z.int().positive();
const nodeKeySchema = z.strictObject({ kind: z.literal('node'), id });
const buildKeySchema = z.strictObject({ kind: z.literal('build'), id: z.literal('build') });

const recordSchema = z.strictObject({
  key: z.discriminatedUnion('kind', [nodeKeySchema, buildKeySchema]),
  value: jsonSchema,
});

const recordsSchema = toListSchema(z.array(recordSchema));

const recordsPageSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('page'), records: recordsSchema, nextID: id.nullable() }),
  z.strictObject({ kind: z.literal('moved') }),
]);

const gearInputSchema = gearRightSchema.extend({ avatarID, deviceID, historyID });

const preparedSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('ready'), fact: wearFactSchema }),
  z.strictObject({ kind: z.literal('refused') }),
]);

const returnedSchema = z.strictObject({ kind: z.enum(['refused', 'returned']) });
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
  readRewards: call.input(screenCalls.readRewards.input).output(screenCalls.readRewards.output),
  readGoods: call.input(screenCalls.readGoods.input).output(screenCalls.readGoods.output),
  readNames: call.input(screenCalls.readNames.input).output(screenCalls.readNames.output),
  createAvatar: call.input(screenCalls.createAvatar.input).output(screenCalls.createAvatar.output),
  listAvatars: call.output(screenCalls.listAvatars.output),
  renameAvatar: call.input(screenCalls.renameAvatar.input).output(screenCalls.renameAvatar.output),
  deleteAvatar: call.input(screenCalls.deleteAvatar.input).output(screenCalls.deleteAvatar.output),
  prepareGear: call.input(gearInputSchema).output(preparedSchema),
  returnGear: call.input(gearInputSchema).output(returnedSchema),
  createSignInNumber: call.output(z.strictObject({ signInNumber })),
  takeDevice: call.input(z.strictObject({ deviceID, signInNumber, histories })).output(takenSchema),
  leaveDevice: call.input(z.strictObject({ deviceID, signInNumber, keep })).output(leftSchema),
};
