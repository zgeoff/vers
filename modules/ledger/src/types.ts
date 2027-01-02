import type { KeyAnswer } from '@vers/caller';
import type { Item } from '@vers/item';
import type {
  Account,
  AccountID,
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
import type { ReadonlyDeep } from '@zgeoff/std';
import type { z } from 'zod';
import type { buildMintBatchSchema } from './decisions/build-mint-batch-schema';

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

type StatName = Item['baseLines'][number]['stat'];

export type GearRow = GearRowOf<StatName>;

export interface LedgerTransaction {
  readonly addAvatar: (avatarID: AvatarID, economy: Economy) => void;
  readonly endAvatar: (avatarID: AvatarID) => void;
  readonly readAccount: (avatarID: AvatarID) => Account;
  readonly listGear: (avatarID: AvatarID, afterID: ItemID | null) => ReadonlyArray<GearRow>;
  readonly submit: (batch: MintBatch) => Exclude<LedgerAnswer, { readonly kind: 'unknown' }>;
  readonly readBatch: (
    key: string,
  ) => { readonly items: ReadonlyArray<Item>; readonly counts: ReadonlyArray<Count> } | null;

  // whoever has them, in any order. A burnt item has no owner
  readonly readOwnedItems: (
    itemIDs: ReadonlyArray<ItemID>,
  ) => ReadonlyArray<{ readonly item: Item; readonly owner: AvatarID | null }>;
  readonly readRight: (avatarID: AvatarID, itemID: ItemID) => { readonly item: Item } | null;
}

export type MintBatch = ReadonlyDeep<z.output<ReturnType<typeof buildMintBatchSchema<StatName>>>>;

export type Mint = MintBatch['moves'][number];

export interface LedgerPorts {
  // untilMs is null for an item that stays in use until its owner takes it off
  readonly readInUse: (
    itemIDs: ReadonlyArray<ItemID>,
  ) => ReadonlyArray<{ readonly itemID: ItemID; readonly untilMs: number | null }>;
  readonly readCraftKey: (avatarID: AvatarID, itemID: ItemID) => Promise<KeyAnswer>;
  readonly createGrantID: () => string;
  readonly readCounted: (name: Name) => CountedContent | null;
  readonly makeCrafted: MakeCrafted;
  readonly isSigned: (consent: Consent, text: string) => Promise<boolean>;
  readonly findAccountID: (avatarID: AvatarID) => AccountID | null;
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
