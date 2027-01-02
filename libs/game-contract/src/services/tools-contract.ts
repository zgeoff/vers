import { oc } from '@orpc/contract';
import { contentSchema, hashSchema, statedSchema } from '@vers/chain-contract';
import { nameSchema, toListSchema } from '@vers/ledger-contract';
import { chainsSchema } from '@vers/replay-contract';
import { z } from 'zod';
import { fightPageSchema } from './fight-page-schema';
import { heldAvatarsSchema, namedHoldsSchema } from './held-avatars-schema';
import { testAccountCalls } from './test-account-calls';

const versionNumber = z.int().positive();

const liveSchema = z.strictObject({
  number: versionNumber,
  fileHash: hashSchema,
  contentVersion: nameSchema,
});

const notFoundSchema = z.strictObject({ kind: z.literal('not-found') });

const contentAnswerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('found'), content: contentSchema }),
  notFoundSchema,
]);

const fileAnswerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('found'), source: z.string() }),
  notFoundSchema,
]);

const publishAnswerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('published'), version: nameSchema }),
  z.strictObject({ kind: z.literal('replaced'), live: liveSchema }),
  z.strictObject({ kind: z.literal('stale'), live: nameSchema }),
]);

const resultsSchema = z.strictObject({
  shape: z.int(),
  lowestAppNumber: z.int().nonnegative(),
  chains: chainsSchema,
  lastStates: z.record(z.string(), statedSchema),
});

export const rulesFileSchema = z.strictObject({
  hash: hashSchema,
  source: z.string().min(1),
  results: resultsSchema,
});

const addVersionAnswerSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('added'),
    number: versionNumber,
    contentVersion: nameSchema,
  }),
  z.strictObject({ kind: z.literal('chain-differs'), chain: z.string() }),
  z.strictObject({ kind: z.literal('not-checked') }),
  z.strictObject({ kind: z.literal('stale'), live: versionNumber }),
  z.strictObject({ kind: z.literal('unchanged'), number: versionNumber }),
]);

const contentInputSchema = z.strictObject({ version: nameSchema.nullable() });

const publishInputSchema = z.strictObject({
  content: contentSchema,
  checkedAgainst: versionNumber,
});

// the content is the repo's own. The game puts only what changed in it over the live one, so a release
// never undoes a publish
const addVersionInputSchema = z.strictObject({
  checkedAgainst: versionNumber,
  rulesFile: rulesFileSchema,
  content: contentSchema,
});

const retryInputSchema = z.union([
  z.strictObject({ avatar: nameSchema }),
  z.strictObject({ version: versionNumber }),
]);

const avatarIDs = toListSchema(z.array(nameSchema));

const retryAnswerSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('retried'), retried: avatarIDs }),
  z.strictObject({ kind: z.literal('not-held'), held: namedHoldsSchema }),
]);

export const toolsContract = {
  readLive: oc.output(liveSchema),
  readContent: oc.input(contentInputSchema).output(contentAnswerSchema),
  readRulesFile: oc.input(z.strictObject({ hash: hashSchema })).output(fileAnswerSchema),
  publishContent: oc.input(publishInputSchema).output(publishAnswerSchema),
  readReleasedContent: oc.output(contentAnswerSchema),
  addVersion: oc.input(addVersionInputSchema).output(addVersionAnswerSchema),
  listFights: oc.input(z.strictObject({ afterID: nameSchema.nullable() })).output(fightPageSchema),
  listHeldAvatars: oc.output(heldAvatarsSchema),
  retryHeldAvatars: oc.input(retryInputSchema).output(retryAnswerSchema),
  createTestAvatar: oc
    .input(testAccountCalls.createTestAvatar.input)
    .output(testAccountCalls.createTestAvatar.output),
  resetTestAccount: oc
    .input(testAccountCalls.resetTestAccount.input)
    .output(testAccountCalls.resetTestAccount.output),
};
