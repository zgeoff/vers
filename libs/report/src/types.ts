import type { Party } from '@vers/ledger-contract';
import type { AvatarID, ItemClass, ItemID } from '@vers/names';
import type { FigureName } from './names.generated';

export interface Report {
  readonly stream: string;
  readonly avatarID: AvatarID;
  readonly number: number;
  readonly playedAtMs: number;
  readonly figures: ReadonlyArray<Figure>;
  readonly worn: ReadonlyArray<Worn>;
}

export interface Figure {
  readonly name: FigureName;
  readonly subject: string;
  readonly amount: number;
}

export interface Worn {
  readonly itemID: ItemID;
  readonly class: ItemClass;
  readonly lentBy: Lender | null;
}

export type OwnFigure<ID extends string> = Figure & { readonly name: `${ID}/${string}` };

export interface Lender {
  readonly feature: string;
  readonly holdID: string;
  readonly owner: Party;
}
