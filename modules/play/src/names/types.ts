import type { Item } from '@vers/item';
import type { AvatarID, CraftLine } from '@vers/ledger-contract';

export interface NamedAvatar {
  readonly avatarID: AvatarID;
  readonly name: string;
}

export type AvatarAnswer =
  | { readonly kind: 'found'; readonly avatarID: AvatarID }
  | { readonly kind: 'not-found' };

// a craft of one item, with the revision of the recipe that the player saw
export interface AskedCraft {
  readonly itemID: string;
  readonly craft: string;
  readonly revision: string;
}

export interface NamedCraft extends AskedCraft {
  // none when the craft can't change the item, or its revision isn't the live one
  readonly adds: ReadonlyArray<CraftLine>;
}

export interface ReadNamesInput {
  readonly itemIDs: ReadonlyArray<string>;
  readonly avatarIDs: ReadonlyArray<string>;
  readonly crafts: ReadonlyArray<AskedCraft>;
}

export interface NamedGoods {
  // an item that is burnt, or whose owner was deleted, has no owner's name
  readonly items: ReadonlyArray<{ readonly item: Item; readonly ownerName: string | null }>;
  readonly avatars: ReadonlyArray<NamedAvatar>;
  readonly crafts: ReadonlyArray<NamedCraft>;
}
