import { oc } from '@orpc/contract';
import { featureAnswerSchema, featureCallSchema } from '@vers/feature-contract';
import { screenCalls } from '@vers/game-contract/screen-calls';
import { consentSchema, movesSchema, nameSchema } from '@vers/ledger-contract';
import { z } from 'zod';

// the account that the screen showed when it asked, because another tab can change who is signed in
const accountID = z.string().min(1);

const yesSchema = z.strictObject({
  by: nameSchema,
  feature: nameSchema,
  key: nameSchema,
  moves: movesSchema,
});

// The screens' own calls to the game, the features and accounts. The device's side holds the token.
export const serverContract = {
  listAvatars: oc
    .input(z.strictObject({ accountID }))
    .output(buildAnswerSchema(screenCalls.listAvatars.output)),
  createAvatar: buildCall(screenCalls.createAvatar.input, screenCalls.createAvatar.output),
  renameAvatar: buildCall(screenCalls.renameAvatar.input, screenCalls.renameAvatar.output),
  deleteAvatar: buildCall(screenCalls.deleteAvatar.input, screenCalls.deleteAvatar.output),
  readRewards: buildCall(screenCalls.readRewards.input, screenCalls.readRewards.output),
  readGoods: buildCall(screenCalls.readGoods.input, screenCalls.readGoods.output),
  callFeature: buildCall(featureCallSchema, featureAnswerSchema),
  signYes: buildCall(yesSchema, consentSchema),
};

function buildAnswerSchema<Value extends z.ZodType>(value: Value) {
  return z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('answered'), value }),
    z.strictObject({ kind: z.enum(['no-answer', 'app-outdated', 'not-found', 'session-expired']) }),
  ]);
}

function buildCall<Input extends z.ZodType, Output extends z.ZodType>(
  input: Input,
  output: Output,
) {
  return oc.input(z.strictObject({ accountID, input })).output(buildAnswerSchema(output));
}
