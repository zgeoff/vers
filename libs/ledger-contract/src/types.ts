export type Name = string;

export type AccountID = string;

export type AvatarID = string;

export type ItemID = string;

export type ItemClass = Name;

export interface Mark {
  readonly name: Name;
  readonly grantID: string;
}

export type Economy = string;

export interface CountedContent {
  readonly name: Name;
  readonly title: string;
  readonly trades: boolean;
  readonly most: number;
}

export type Party =
  | { readonly kind: 'avatar'; readonly avatarID: AvatarID }
  | { readonly kind: 'purse'; readonly economy: Economy; readonly id: string };

export interface Batch {
  readonly key: string;
  readonly moves: ReadonlyArray<Move>;
  readonly consents: ReadonlyArray<Consent>;
}

export type Move = Burn | Craft | Give | HoldGoods | Lend | Release | Sell;

export interface Burn {
  readonly kind: 'burn';
  readonly from: Party;
  readonly goods: Goods;
}

export interface Craft {
  readonly kind: 'craft';
  readonly by: AvatarID;
  readonly itemID: ItemID;
  readonly craft: Name;
  readonly revision: string;
}

export interface Faucet {
  readonly kind: 'faucet';
  readonly reason: string;
}

export interface Give {
  readonly kind: 'give';
  readonly from: Faucet | Party;
  readonly to: Party;
  readonly goods: Goods;
}

export interface HoldGoods {
  readonly kind: 'hold';
  readonly holdID: string;
  readonly owner: Party;
  readonly itemID: ItemID;
  readonly terms: ReadonlyArray<Term>;
}

export interface Lend {
  readonly kind: 'lend';
  readonly holdID: string;
  readonly to: AvatarID | null;
}

export interface Release {
  readonly kind: 'release';
  readonly holdID: string;
}

export interface Sell {
  readonly kind: 'sell';
  readonly holdID: string;
  readonly itemID: ItemID;
  readonly to: AvatarID;
  readonly price: Count;
}

export type Term = {
  readonly to: 'anyone' | ReadonlyArray<AvatarID>;
} & ({ readonly kind: 'lend' } | { readonly kind: 'sell'; readonly for: Count });

export interface Count {
  readonly name: Name;
  readonly amount: number;
}

export interface Goods {
  readonly items: ReadonlyArray<ItemID>;
  readonly counts: ReadonlyArray<Count>;
}

export type LedgerAnswer =
  | { readonly kind: 'done'; readonly moved: ReadonlyArray<Moved> }
  | { readonly kind: 'in-use'; readonly untilMs: number }
  | { readonly kind: 'refused'; readonly why: Refusal }
  | { readonly kind: 'unknown' };

export type Moved =
  | {
      readonly kind: 'item';
      readonly itemID: ItemID;
      readonly from: Party | null;
      readonly to: Party | null;
    }
  | {
      readonly kind: 'count';
      readonly count: Count;
      readonly from: Party | null;
      readonly to: Party | null;
    }
  | { readonly kind: 'held' | 'released'; readonly holdID: string; readonly itemID: ItemID }
  | {
      readonly kind: 'lent' | 'returned';
      readonly holdID: string;
      readonly itemID: ItemID;
      readonly avatarID: AvatarID;
    };

export interface Consent {
  readonly by: AvatarID;
  readonly untilMs: number;
  readonly signature: string;
}

export type Ask = Omit<Batch, 'consents'>;

export type Refusal =
  | 'already-theirs'
  | 'cannot-trade'
  | 'craft-changed'
  | 'held'
  | 'hold-ended'
  | 'id-used'
  | 'key-used'
  | 'lent'
  | 'malformed'
  | 'no-consent'
  | 'no-such-craft'
  | 'no-such-hold'
  | 'no-such-party'
  | 'no-such-thing'
  | 'not-yours'
  | 'other-economy'
  | 'over-daily-limit'
  | 'terms-differ'
  | 'too-little'
  | 'too-much';
