import type { Item } from '@vers/item';
import type { AvatarID } from '@vers/ledger-contract';

export interface NamedAvatar {
  readonly avatarID: AvatarID;
  readonly name: string;
}

export type AvatarAnswer =
  | { readonly kind: 'found'; readonly avatarID: AvatarID }
  | { readonly kind: 'not-found' };

export interface ReadNamesInput {
  readonly itemIDs: ReadonlyArray<string>;
  readonly avatarIDs: ReadonlyArray<string>;
}

export interface NamedGoods {
  // an item that is burnt, or whose owner was deleted, has no owner's name
  readonly items: ReadonlyArray<{ readonly item: Item; readonly ownerName: string | null }>;
  readonly avatars: ReadonlyArray<NamedAvatar>;
}
