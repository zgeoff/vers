import type { ItemClass, ItemOf, Name } from '@vers/ledger-contract';
import type { StatLine, StatName } from '@vers/stats';

export type Item = ItemOf<StatName>;

export type Affix = Item['affixes'][number];

export interface ItemContent {
  readonly bases: ReadonlyArray<BaseContent>;
  readonly affixes: ReadonlyArray<AffixContent>;
  readonly crafts: ReadonlyArray<CraftContent>;
}

export interface BaseContent {
  readonly name: Name;
  readonly title: string;
  readonly class: ItemClass;
  readonly slots: number;
  readonly lines: ReadonlyArray<StatLine>;
}

export interface AffixContent {
  readonly name: Name;
  readonly fits: ReadonlyArray<ItemClass>;
  readonly line: { readonly stat: StatName; readonly least: number; readonly most: number };
}

export interface CraftContent {
  readonly name: Name;
  readonly title: string;
  readonly fits: ReadonlyArray<ItemClass>;
  readonly change: { readonly kind: 'add'; readonly affixes: ReadonlyArray<Name> };
}
