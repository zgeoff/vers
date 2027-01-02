import type { AvatarID, ItemClass, ItemID } from '@vers/ledger-contract';
import type { FigureName } from './names.generated';

// a stored report can name a figure that no feature declares any more
export interface Report {
  readonly stream: string;
  readonly avatarID: AvatarID;
  readonly number: number;
  readonly playedAtMs: number;
  readonly figures: ReadonlyArray<NamedFigure<string>>;
  readonly worn: ReadonlyArray<Worn>;
}

export interface NamedFigure<Name extends string> {
  readonly name: Name;
  readonly subject: string;
  readonly amount: number;
}

// what a fight counts
export type Figure = NamedFigure<Extract<FigureName, `fight/${string}`>>;

// what the game itself sends: the figures of a fight and the XP that it settled
export interface PlayReport extends Report {
  readonly stream: 'play';
  readonly figures: ReadonlyArray<Figure | NamedFigure<'play/xp'>>;
}

export interface Worn {
  readonly itemID: ItemID;
  readonly class: ItemClass;
}

// what a feature may send, under its own name alone
export type OwnFigure<ID extends string> = NamedFigure<Exclude<FigureName, 'play/xp'>> & {
  readonly name: `${ID}/${string}`;
};
