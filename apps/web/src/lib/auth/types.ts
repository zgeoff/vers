import type { z } from 'zod';
import type { VERIFY_SESSION_KEYS } from './verify-session-keys';
import type { VerifyStepUpInputSchema } from './verify-step-up-handler';

export interface AuthSessionData {
  readonly accessToken?: string;
  readonly expires?: string;
  readonly refreshToken?: string;
  readonly sessionID?: string;

  // set alone, beside the expiry, once the edge finds the session deleted before that expiry
  readonly supersededSessionID?: string;
  readonly userID?: string;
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
