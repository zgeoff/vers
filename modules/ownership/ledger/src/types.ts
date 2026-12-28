import type { KeyAnswer } from '@vers/caller';
import type { Item } from '@vers/item';
import type {
  Batch,
  Consent,
  Count,
  Goods,
  LedgerAnswer,
  Party,
  Term,
} from '@vers/ledger-contract';
import type { AvatarID, CountedContent, Economy, ItemID, Name } from '@vers/names';
import type { Lender } from '@vers/report';

export interface Account {
  readonly economy: Economy;
  readonly counts: ReadonlyArray<HeldCount>;
  readonly changeNumber: number;
}

export type Completion =
  | { readonly kind: 'completed'; readonly receipt: Extract<LedgerAnswer, { kind: 'done' }> }
  | { readonly kind: 'absent' }
  | { readonly kind: 'unknown' };

export interface FeatureLedger {
  readonly submit: (batch: Batch) => Promise<LedgerAnswer>;
  readonly readHold: (holdID: string) => Promise<Hold | null>;
  readonly listHolds: (afterID: string | null) => Promise<ReadonlyArray<Hold>>;
  readonly readPurse: (economy: Economy, id: string) => Promise<Goods>;
  readonly readItems: (itemIDs: ReadonlyArray<ItemID>) => Promise<ReadonlyArray<Item>>;
}

export interface AvatarLedger {
  readonly readAccount: () => Promise<Account>;
  readonly listGear: (afterID: ItemID | null) => Promise<ReadonlyArray<GearRow>>;
}

export interface Hold {
  readonly economy: Economy;
  readonly holdID: string;
  readonly owner: Party;
  readonly itemID: ItemID;
  readonly terms: ReadonlyArray<Term>;
  readonly lentTo: AvatarID | null;
  readonly endedAtMs: number | null;
}

export type HeldCount = Count & { readonly grantID: string };

export type GearRow = { readonly item: Item } & (
  | { readonly kind: 'free' }
  | {
      readonly kind: 'held';
      readonly feature: string;
      readonly holdID: string;
      readonly lentTo: AvatarID | null;
    }
  | { readonly kind: 'borrowed'; readonly lentBy: Lender }
);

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
  ) => { readonly item: Item; readonly lentBy: Lender | null } | null;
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
