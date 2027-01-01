import type { AccountID } from '@vers/ledger-contract';
import type { accountCalls } from './constants';

export interface Health {
  readonly service: 'accounts' | 'features' | 'game' | 'keys' | 'replay' | 'web';
  readonly release: string;
  readonly startedAtMs: number;
}

export interface Link<Calls> {
  readonly open: (calls: Calls) => Promise<{ readonly stop: () => Promise<void> }>;
}

export interface RunningService {
  readonly stop: () => Promise<void>;
  readonly replaced: Promise<void>;
}

export type CallingService = 'features' | 'game' | 'operator' | 'release' | 'web';

export type AccountCall = (typeof accountCalls)[number];

export type TokenUse = AccountCall | 'play';

// the player whose session the web service opened, or the one it just signed in, with no session yet
export interface ActingPlayer {
  readonly accountID: AccountID;
  readonly sessionID: string | null;
}

export type Caller =
  | {
      readonly kind: 'player';
      readonly accountID: AccountID;
      readonly sessionID: string;
      readonly use: TokenUse;
    }
  | { readonly kind: 'refused' }
  | {
      readonly kind: 'service';
      readonly from: CallingService;

      // from the web service to the accounts service alone
      readonly player?: ActingPlayer;
    };

export interface PublicKeys {
  readonly players: ReadonlyArray<string>;
  readonly yeses: ReadonlyArray<string>;
  readonly services: Readonly<Record<CallingService, ReadonlyArray<string>>>;
}

export interface Unknown {
  readonly kind: 'unknown';
}

export type KeyAnswer = Unknown | { readonly kind: 'key'; readonly key: Uint8Array };

export interface Clock {
  readonly now: () => number;
}
