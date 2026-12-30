import type { KeyAnswer } from '@vers/caller';
import type { Item } from '@vers/item';
import type {
  Account,
  AvatarID,
  Batch,
  Consent,
  Count,
  CountedContent,
  Economy,
  GearRowOf,
  Hold,
  ItemID,
  LedgerAnswer,
  Name,
} from '@vers/ledger-contract';

export type { Account, Completion, HeldCount, Hold } from '@vers/ledger-contract';

export interface FeatureLedger {
  readonly submit: (batch: Batch) => Promise<LedgerAnswer>;
  readonly readHold: (holdID: string) => Promise<Hold | null>;
  readonly listHolds: (afterID: string | null) => Promise<ReadonlyArray<Hold>>;
  readonly readItems: (itemIDs: ReadonlyArray<ItemID>) => Promise<ReadonlyArray<Item>>;
}

export interface AvatarLedger {
  readonly readAccount: () => Promise<Account>;
  readonly listGear: (afterID: ItemID | null) => Promise<ReadonlyArray<GearRow>>;
}

export type GearRow = GearRowOf<Item['baseLines'][number]['stat']>;

export interface LedgerTransaction {
  readonly addAvatar: (avatarID: AvatarID, economy: Economy) => void;
  readonly endAvatar: (avatarID: AvatarID) => void;
  readonly readAccount: (avatarID: AvatarID) => Account;
  readonly listGear: (avatarID: AvatarID, afterID: ItemID | null) => ReadonlyArray<GearRow>;
  readonly submit: (batch: MintBatch) => Exclude<LedgerAnswer, { readonly kind: 'unknown' }>;
  readonly readBatch: (
    key: string,
  ) => { readonly items: ReadonlyArray<Item>; readonly counts: ReadonlyArray<Count> } | null;
  readonly readRight: (
    avatarID: AvatarID,
    itemID: ItemID,
  ) => { readonly item: Item; readonly lentBy: null } | null;
}

export interface MintBatch {
  readonly key: string;
  readonly moves: ReadonlyArray<Mint>;
}

export interface Mint {
  readonly kind: 'mint';
  readonly to: AvatarID;
  readonly items: ReadonlyArray<Item>;
  readonly counts: ReadonlyArray<Count>;
}

export interface LedgerPorts {
  readonly readInUse: (
    itemIDs: ReadonlyArray<ItemID>,
  ) => ReadonlyArray<{ readonly itemID: ItemID; readonly untilMs: number }>;
  readonly readCraftKey: (avatarID: AvatarID, itemID: ItemID) => Promise<KeyAnswer>;
  readonly createGrantID: () => string;
  readonly readCounted: (name: Name) => CountedContent | null;
  readonly makeCrafted: MakeCrafted;
  readonly isSigned: (consent: Consent, text: string) => Promise<boolean>;
}

export type FeatureLimits = Readonly<Record<string, ReadonlyArray<Count>>>;

export type MakeCrafted = (
  input: CraftInput,
) =>
  | { readonly kind: 'changed' }
  | { readonly kind: 'does-not-fit' }
  | { readonly kind: 'made'; readonly item: Item };

interface CraftInput {
  readonly item: Item;
  readonly craft: Name;
  readonly revision: string;
  readonly craftKey: Uint8Array;
}
