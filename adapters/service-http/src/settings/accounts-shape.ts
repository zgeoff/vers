import { z } from 'zod';

const setting = z.string({ error: 'missing' }).min(1, { error: 'missing' });

// what accounts alone reads: how it signs a player in and sends email
export const accountsShape = {
  API_IDENTIFIER: setting,
  EMAIL_FROM: setting,
  JWT_SIGNING_PRIVKEY: setting,

  // the key that the active one replaced, published until the last token that it signed has ended
  JWT_SIGNING_RETIRED_PUBKEY: z.string().optional(),
  PLAYER_TOKEN_SIGNING_KEY: setting,
  RESEND_API_KEY: setting,
  YES_SIGNING_KEY: setting,
};
