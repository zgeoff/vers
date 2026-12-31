import { oc } from '@orpc/contract';
import { tokenUses } from '@vers/caller';
import { consentSchema, movesSchema, nameSchema } from '@vers/ledger-contract';
import { z } from 'zod';

const idSchema = z.string().min(1);
const refreshTokenSchema = z.string().min(1).max(4096);
const signedOutSchema = z.strictObject({ kind: z.literal('signed-out') });

// a code, and an S256 challenge, are each 32 bytes as base64url
const hashSchema = z.string().regex(/^[\w-]{43}$/u);

// the program listens on this computer alone, by address, because a name can resolve to elsewhere
const redirectAddressSchema = z
  .string()
  .max(200)
  .regex(/^http:\/\/(?:127\.0\.0\.1|\[::1\]):[1-9]\d{0,4}\/[\w\-/]*$/u)
  .refine((address) => URL.canParse(address), 'expected a port that exists');

const readSessionInputSchema = z.strictObject({ accountID: idSchema, sessionID: idSchema });

const readSessionOutputSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('live'), isQA: z.boolean() }),
  z.strictObject({ kind: z.literal('ended') }),
]);

export const readTokenInputSchema = z.strictObject({
  refreshToken: refreshTokenSchema,
  use: z.enum(tokenUses),
});

const tokenSchema = z.strictObject({
  kind: z.literal('token'),
  token: z.string(),
  accountID: idSchema,
  expiresAtMs: z.int(),
});

export const signYesInputSchema = z.strictObject({
  refreshToken: refreshTokenSchema,
  by: nameSchema,
  feature: nameSchema,
  key: nameSchema,
  moves: movesSchema,
});

const signedSchema = z.strictObject({ kind: z.literal('signed'), consent: consentSchema });

export const createAppCodeInputSchema = z.strictObject({
  refreshToken: refreshTokenSchema,
  redirectAddress: redirectAddressSchema,
  challenge: hashSchema,
});

const appCodeSchema = z.strictObject({ kind: z.literal('code'), code: hashSchema });

export const swapAppCodeInputSchema = z.strictObject({
  code: hashSchema,
  redirectAddress: redirectAddressSchema,
  verifier: z.string().regex(/^[\w.~-]{43,128}$/u),
});

const appSessionSchema = z.strictObject({
  accountID: idSchema,
  sessionID: idSchema,
  refreshToken: refreshTokenSchema,
  expiresAtMs: z.int(),
});

const swappedSchema = z.strictObject({ kind: z.literal('session'), session: appSessionSchema });
const refusedSchema = z.strictObject({ kind: z.literal('refused') });

export const servicesContract = {
  readSession: oc.input(readSessionInputSchema).output(readSessionOutputSchema),

  readToken: oc
    .input(readTokenInputSchema)
    .output(z.discriminatedUnion('kind', [tokenSchema, signedOutSchema])),

  signYes: oc
    .input(signYesInputSchema)
    .output(z.discriminatedUnion('kind', [signedSchema, signedOutSchema])),

  createAppCode: oc
    .input(createAppCodeInputSchema)
    .output(z.discriminatedUnion('kind', [appCodeSchema, signedOutSchema])),

  swapAppCode: oc
    .input(swapAppCodeInputSchema)
    .output(z.discriminatedUnion('kind', [swappedSchema, refusedSchema])),
};

export type AppSession = Readonly<z.infer<typeof appSessionSchema>>;
