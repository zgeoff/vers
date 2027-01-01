import { consentSchema, movesSchema, nameSchema } from '@vers/ledger-contract';
import { z } from 'zod';

const signedOutSchema = z.strictObject({ kind: z.literal('signed-out') });

// What a player's device sends and gets back. The web service adds the session to each call, and
// passes on the answer.
export const playerCalls = {
  readToken: {
    answer: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('token'),
        token: z.string().min(1),
        accountID: z.string().min(1),
        expiresAtMs: z.int(),
      }),
      signedOutSchema,
    ]),
  },
  signYes: {
    input: z.strictObject({
      by: nameSchema,
      feature: nameSchema,
      key: nameSchema,
      moves: movesSchema,
    }),
    answer: z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('signed'), consent: consentSchema }),
      signedOutSchema,
    ]),
  },
};
