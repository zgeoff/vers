import type { SigningKeySet } from '@vers/accounts-contract';
import type { Clock } from '@zgeoff/std';
import type { CryptoKey } from 'jose';

export interface UserKeys {
  readonly activeKeyID: string;
  readonly keySet: SigningKeySet;
  readonly signingKey: CryptoKey;
}

export interface MissingSessionPayload {
  readonly data: { readonly reason: 'missing-session' };
}

export interface EmptyErrorPayload {
  readonly data: Record<string, never>;
}

export interface SessionSigningDeps {
  readonly apiIdentifier: string;
  readonly clock: Clock;
  readonly keyID: string;
  readonly signingKey: CryptoKey;
}

export interface RefreshSessionState {
  readonly createdAt: Date;
  readonly expiresAt: Date;
  readonly previousRefreshToken: string | null;
  readonly refreshToken: string | null;
  readonly rotationGraceUntil: Date | null;
  readonly userId: string;
}

export type RefreshDecision =
  | { readonly kind: 'expired' }
  | { readonly kind: 'grace'; readonly refreshToken: string; readonly userID: string }
  | { readonly kind: 'mismatch' }
  | { readonly kind: 'missing' }
  | { readonly kind: 'renew'; readonly refreshToken: string; readonly userID: string }
  | { readonly kind: 'reuse' }
  | {
      readonly expiresAt: Date;
      readonly kind: 'rotate';
      readonly refreshToken: string;
      readonly userID: string;
    };

export type LostRotationDecision = Extract<
  RefreshDecision,
  { kind: 'expired' | 'grace' | 'reuse' }
>;
