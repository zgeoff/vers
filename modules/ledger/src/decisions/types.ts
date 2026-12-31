import type { Item } from '@vers/item';
import type { Consent, Count, CountedContent, Moved } from '@vers/ledger-contract';
import type { HeldCount, MakeCrafted } from '../types';

export interface State {
  readonly avatars: ReadonlyArray<{
    id: string;
    economy: string;
    deleted: boolean;
    changeNumber: number;
  }>;
  readonly items: ReadonlyArray<{ item: Item; owner: string | null }>;
  readonly balances: ReadonlyArray<HeldCount & { owner: string }>;
  readonly holds: ReadonlyArray<{
    feature: string;
    holdID: string;
    owner: { kind: 'avatar'; avatarID: string };
    itemID: string;
    terms: ReadonlyArray<{ kind: 'sell'; to: 'anyone' | ReadonlyArray<string>; for: Count }>;
    endedAtMs: number | null;
  }>;
  readonly batches: ReadonlyArray<{
    feature: string | null;
    key: string;
    moves: string;
    consents: ReadonlyArray<Consent>;
    moved: ReadonlyArray<Moved>;
    doneAtMs: number;
  }>;
  readonly faucets: ReadonlyArray<Count & { feature: string; day: number }>;
}

export interface Context {
  readonly statNames: ReadonlyArray<Item['baseLines'][number]['stat']>;
  readonly nowMs: number;
  readonly caller:
    | { readonly kind: 'play' }
    | {
        readonly kind: 'feature';
        readonly name: string;
        readonly retired: boolean;
        readonly limits: ReadonlyArray<Count>;
      };
  readonly content: ReadonlyArray<CountedContent>;
  readonly accounts: ReadonlyArray<{ avatarID: string; accountID: string }>;
  readonly signatures: ReadonlyArray<{ signature: string; text: string }>;
  readonly inUse: ReadonlyArray<{ itemID: string; untilMs: number | null }>;
  readonly grants: ReadonlyArray<string>;
  readonly crafts: ReadonlyArray<{
    index: number;
    result: ReturnType<MakeCrafted> | { kind: 'unknown' };
  }>;
}
