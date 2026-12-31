import type {
  AppSession,
  createAppCodeInputSchema,
  readTokenInputSchema,
  signYesInputSchema,
  swapAppCodeInputSchema,
} from '@vers/accounts-contract';
import type { Unknown } from '@vers/caller';
import type { Consent } from '@vers/ledger-contract';
import type { z } from 'zod';

interface SignedOut {
  readonly kind: 'signed-out';
}

type TokenAnswer =
  | SignedOut
  | Unknown
  | {
      readonly kind: 'token';
      readonly token: string;
      readonly accountID: string;
      readonly expiresAtMs: number;
    };

type YesAnswer = SignedOut | Unknown | { readonly kind: 'signed'; readonly consent: Consent };

type CodeAnswer = SignedOut | Unknown | { readonly kind: 'code'; readonly code: string };

type SwapAnswer =
  | Unknown
  | { readonly kind: 'refused' }
  | { readonly kind: 'session'; readonly session: AppSession };

export interface PlayerAccounts {
  readonly readToken: (input: z.infer<typeof readTokenInputSchema>) => Promise<TokenAnswer>;
  readonly signYes: (input: z.infer<typeof signYesInputSchema>) => Promise<YesAnswer>;
  readonly createAppCode: (input: z.infer<typeof createAppCodeInputSchema>) => Promise<CodeAnswer>;
  readonly swapAppCode: (input: z.infer<typeof swapAppCodeInputSchema>) => Promise<SwapAnswer>;
}
