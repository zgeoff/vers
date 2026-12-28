import type { z } from 'zod';
import type { VERIFY_SESSION_KEYS } from './verify-session-keys';
import type { VerifyStepUpInputSchema } from './verify-step-up-handler';

export interface AuthSessionData {
  readonly accessToken?: string;
  readonly expires?: string;
  readonly refreshToken?: string;
  readonly sessionID?: string;

  // the session a takeover deleted, kept in place of the tokens until the next sign-in
  readonly supersededSessionID?: string;
  readonly userID?: string;
}

// the session this browser deleted with its own sign-out, which a later takeover marker for the
// same session must not outrank
export interface SignedOutSessionData {
  readonly sessionID?: string;
}

type VerifySessionKeyMap = typeof VERIFY_SESSION_KEYS;

export type VerifySessionKey = {
  [Flow in keyof VerifySessionKeyMap]: VerifySessionKeyMap[Flow][keyof VerifySessionKeyMap[Flow]];
}[keyof VerifySessionKeyMap];

export type VerifySessionData = Partial<Record<VerifySessionKey, string | undefined>>;

export type VerifyStepUpInput = z.infer<typeof VerifyStepUpInputSchema>;

export type VerifyStepUpResult =
  | { readonly attemptsRemaining: number; readonly status: 'code-already-used' }
  | { readonly attemptsRemaining: number; readonly status: 'invalid-code' }
  | { readonly status: 'transaction-gone' }
  | { readonly status: 'verified'; readonly token: string };
