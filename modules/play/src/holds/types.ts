import type { Entry } from '@vers/chain';
import type { AvatarID } from '@vers/ledger-contract';
import type { Difference } from '../types';

export interface Holds {
  readonly list: () => Promise<{ readonly holds: ReadonlyArray<HeldAvatar> }>;
  readonly retry: (input: RetryInput) => Promise<RetryAnswer>;
}

export type RetryAnswer =
  | { readonly kind: 'retried'; readonly retried: ReadonlyArray<AvatarID> }
  | {
      readonly kind: 'not-held';
      readonly held: ReadonlyArray<Pick<HeldAvatar, 'avatarID' | 'version'>>;
    };

export type RetryInput = { readonly avatar: AvatarID } | { readonly version: number };

export interface HeldAvatar {
  readonly avatarID: AvatarID;
  readonly entryID: string;
  readonly entryKind: Entry['kind'];
  readonly version: number;
  readonly othersOnVersion: number;
  readonly differences: ReadonlyArray<Difference>;
  readonly heldSinceMs: number;
  readonly waitingEntries: number;
}
