import { oc } from '@orpc/contract';
import {
  accountSchema,
  batchSchema,
  buildGearRowSchema,
  buildItemSchema,
  completionSchema,
  holdSchema,
  ledgerAnswerSchema,
  nameSchema,
  toListSchema,
} from '@vers/ledger-contract';
import { z } from 'zod';
import { buildItemContentSchema } from './build-item-content-schema';
import { reportPageSchema } from './report-page-schema';
import { toolsContract } from './tools-contract';

const feature = nameSchema;
const avatarID = nameSchema;
const afterID = nameSchema.nullable();
const itemIDs = toListSchema(z.array(nameSchema));
const holdsSchema = toListSchema(z.array(holdSchema).max(500));
const itemsSchema = toListSchema(z.array(buildItemSchema(nameSchema)).max(500));
const gearSchema = toListSchema(z.array(buildGearRowSchema(nameSchema)).max(500));

const pageSchema = z.strictObject({
  after: z.int().nonnegative(),
  limit: z.int().positive().max(500),
});

const ownerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('found'), accountID: nameSchema }),
  z.strictObject({ kind: z.literal('not-found') }),
]);

const avatarAnswerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('found'), avatarID }),
  z.strictObject({ kind: z.literal('not-found') }),
]);

export const servicesContract = {
  submit: oc.input(z.strictObject({ feature, batch: batchSchema })).output(ledgerAnswerSchema),
  readHold: oc.input(z.strictObject({ feature, holdID: nameSchema })).output(holdSchema.nullable()),
  listHolds: oc.input(z.strictObject({ feature, afterID })).output(holdsSchema),
  readItems: oc.input(z.strictObject({ feature, itemIDs })).output(itemsSchema),
  readAccount: oc.input(z.strictObject({ avatarID })).output(accountSchema),
  listGear: oc.input(z.strictObject({ avatarID, afterID })).output(gearSchema),
  readCompletion: oc
    .input(z.strictObject({ feature, avatarID, key: nameSchema }))
    .output(completionSchema),
  readItemContent: oc.output(buildItemContentSchema(nameSchema)),
  readReports: oc.input(pageSchema).output(reportPageSchema),
  readAccountID: oc.input(z.strictObject({ avatarID })).output(ownerSchema),
  readAvatarID: oc.input(z.strictObject({ name: nameSchema })).output(avatarAnswerSchema),
  ...toolsContract,
};
