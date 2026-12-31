import { oc } from '@orpc/contract';
import { featureAnswerSchema, featureCallSchema } from '@vers/feature-contract';
import {
  avatarsSchema,
  createdSchema,
  deletedSchema,
  goodsPlaceSchema,
  goodsSchema,
  newAvatarSchema,
  newNameSchema,
  renamedSchema,
  rewardsPageSchema,
  rewardsPlaceSchema,
  typedNameSchema,
} from '@vers/game-contract/players';
import { consentSchema, movesSchema, nameSchema } from '@vers/ledger-contract';
import { z } from 'zod';

const yesSchema = z.strictObject({
  by: nameSchema,
  feature: nameSchema,
  key: nameSchema,
  moves: movesSchema,
});

// The screens' own calls to the game, the features and accounts. The device's side holds the token.
export const serverContract = {
  listAvatars: oc.output(buildAnswerSchema(avatarsSchema)),
  createAvatar: oc.input(newAvatarSchema).output(buildAnswerSchema(createdSchema)),
  renameAvatar: oc.input(newNameSchema).output(buildAnswerSchema(renamedSchema)),
  deleteAvatar: oc.input(typedNameSchema).output(buildAnswerSchema(deletedSchema)),
  readRewards: oc.input(rewardsPlaceSchema).output(buildAnswerSchema(rewardsPageSchema)),
  readGoods: oc.input(goodsPlaceSchema).output(buildAnswerSchema(goodsSchema)),
  callFeature: oc.input(featureCallSchema).output(buildAnswerSchema(featureAnswerSchema)),
  signYes: oc.input(yesSchema).output(buildAnswerSchema(consentSchema)),
};

function buildAnswerSchema<Value extends z.ZodType>(value: Value) {
  return z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('answered'), value }),
    z.strictObject({ kind: z.enum(['no-answer', 'app-outdated', 'not-found', 'session-expired']) }),
  ]);
}
