import { publicKeysSchema } from '@vers/caller/public-keys';
import * as z from 'zod';

export const envShape = {
  API_IDENTIFIER: z.string().describe('Issuer and audience stamped into signed user tokens'),
  EMAIL_FROM: z.string().describe('From address on delivered transactional email'),
  FILE: z.string().describe("Path of the service's SQLite file, accounts.db"),
  JWT_SIGNING_PRIVKEY: z.string().describe('RS256 PKCS8 private key user tokens are signed with'),
  JWT_SIGNING_RETIRED_PUBKEY: z
    .string()
    .optional()
    .describe(
      'SPKI public key of the previous signing key, published through the rotation overlap so tokens minted before the rotation still verify',
    ),
  PLAYER_TOKEN_SIGNING_KEY: z
    .string()
    .optional()
    .describe('Ed25519 PKCS8 private key that player tokens for the new game are signed with'),
  PUBLIC_KEYS: publicKeysSchema
    .optional()
    .describe('JSON lists of the Ed25519 public keys of the services that may call this one'),
  RESEND_API_KEY: z.string().describe('Resend API key the delivery jobs authenticate with'),
  YES_SIGNING_KEY: z
    .string()
    .optional()
    .describe("Ed25519 PKCS8 private key that a player's yes is signed with, and nothing else"),
};
