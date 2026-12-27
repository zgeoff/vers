import type { Clock, Link, Unknown } from '@vers/caller';
import type { Json } from '@vers/canonical-json';
import type { Consent } from '@vers/ledger-contract';
import type { AccountID, AvatarID } from '@vers/names';
import type { CallsToGame, GameParts, Sessions } from '@vers/play/contract';
import type { SQLiteFile } from '@vers/sqlite';

export interface PageCalls {
  readonly signIn: (input: SignInInput) => Promise<SignInAnswer>;
  readonly signOut: () => Promise<SignedOut>;
  readonly readToken: () => Promise<TokenAnswer>;
  readonly readProfile: () => Promise<
    SignedOut | { readonly kind: 'profile'; readonly profile: Profile }
  >;
  readonly signYes: (input: YesInput) => Promise<YesAnswer>;
  readonly startSignUp: (input: EmailInput) => Promise<CodeSent>;
  readonly checkSignUpCode: (input: EmailCode) => Promise<CodeAnswer>;
  readonly finishSignUp: (input: SignUpInput) => Promise<SignUpAnswer>;
  readonly startReset: (input: EmailInput) => Promise<CodeSent>;
  readonly finishReset: (input: ResetInput) => Promise<{ readonly kind: 'link-gone' | 'reset' }>;
  readonly changePassword: (
    input: Proven & { next: string },
  ) => Promise<ProvenAnswer | { readonly kind: 'changed' }>;
  readonly startEmailChange: (
    input: Proven & { email: string },
  ) => Promise<CodeSent | ProvenAnswer>;
  readonly finishEmailChange: (input: EmailCode) => Promise<EmailAnswer>;
  readonly startTwoFactor: (
    input: Proven,
  ) => Promise<ProvenAnswer | { readonly kind: 'started'; readonly uri: string }>;
  readonly finishTwoFactor: (
    input: TwoFactorInput,
  ) => Promise<SignedOut | { readonly kind: 'code-wrong' | 'on' }>;
  readonly stopTwoFactor: (input: Proven) => Promise<ProvenAnswer | { readonly kind: 'off' }>;
}

export interface Profile {
  readonly accountID: AccountID;
  readonly email: string;
  readonly username: string;
  readonly name: string;
  readonly hasTwoFactor: boolean;
}

export interface SignInInput {
  readonly email: string;
  readonly password: string;
  readonly code: string | null;
  readonly remember: boolean;
  readonly endsOther: boolean;
}

export type SignInAnswer =
  | CodeNeeded
  | { readonly kind: 'signed-in'; readonly profile: Profile }
  | { readonly kind: 'other-session' | 'wrong' };

export interface Proven {
  readonly password: string;
  readonly code: string | null;
}

export type ProvenAnswer = CodeNeeded | SignedOut | { readonly kind: 'wrong' };

export type CodeNeeded =
  | { readonly kind: 'code-wrong' | 'needs-code' }
  | { readonly kind: 'wait'; readonly untilMs: number };

export interface SignedOut {
  readonly kind: 'signed-out';
}

export interface CodeSent {
  readonly kind: 'code-sent';
}

export interface CodeAnswer {
  readonly kind: 'code-gone' | 'code-right' | 'code-wrong';
}

export interface SignUpInput {
  readonly email: string;
  readonly code: string;
  readonly username: string;
  readonly name: string;
  readonly password: string;
}

export type SignUpAnswer =
  | { readonly kind: 'signed-in'; readonly profile: Profile }
  | { readonly kind: 'code-gone' | 'code-wrong' | 'username-taken' };

export interface ResetInput {
  readonly email: string;
  readonly token: string;
  readonly password: string;
}

export type EmailAnswer =
  | SignedOut
  | { readonly kind: 'changed' | 'code-gone' | 'code-wrong' | 'email-taken' };

export interface PlayerTokenClaims {
  readonly iss: 'accounts';
  readonly aud: ReadonlyArray<'features' | 'game'>;
  readonly sub: AccountID;
  readonly sid: string;
  readonly iat: number;
  readonly exp: number;
}

export type TokenAnswer =
  | SignedOut
  | {
      readonly kind: 'token';
      readonly token: string;
      readonly accountID: AccountID;
      readonly expiresAtMs: number;
    };

export interface SigningKey {
  readonly id: string;
  readonly privateKey: CryptoKey;
}

export interface AccountsCalls {
  readonly page: (cookie: SessionCookie) => PageCalls;
  readonly services: Sessions;
}

export interface SessionCookie {
  readonly secret: string | null;
  readonly write: (session: { secret: string; expiresAtMs: number } | null) => void;
}

export interface Passwords {
  readonly hash: (password: string) => Promise<string>;
  readonly check: (password: string, hash: string) => Promise<boolean>;
}

export interface AccountsKeys {
  readonly token: SigningKey;
  readonly yes: SigningKey;
}

export interface Mail {
  readonly send: (email: MailMessage) => Promise<Unknown | { readonly kind: 'refused' | 'sent' }>;
}

export interface YesInput {
  readonly by: AvatarID;
  readonly feature: string;
  readonly key: string;
  readonly moves: Json;
}

export type YesAnswer =
  | SignedOut
  | Unknown
  | { readonly kind: 'not-yours' }
  | { readonly kind: 'signed'; readonly consent: Consent };

export interface AccountsParts {
  readonly link: Link<AccountsCalls>;
  readonly file: SQLiteFile;
  readonly game: Pick<CallsToGame, 'readAccountID'>;
  readonly keys: AccountsKeys;
  readonly passwords: Passwords;
  readonly mail: Mail;
  readonly random: GameParts['random'];
  readonly clock: Clock;
}

interface EmailInput {
  email: string;
}

interface EmailCode {
  email: string;
  code: string;
}

interface TwoFactorInput {
  code: string;
}

interface MailMessage {
  readonly id: string;
  readonly to: string;
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}
