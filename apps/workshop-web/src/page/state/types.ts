import type { Content } from '@vers/workshop-contract';

export interface DraftState {
  // null until the draft is saved under a name
  readonly draftName: string | null;
  readonly content: Content | null;

  // what the open draft held when it was opened or last saved
  readonly savedContent: Content | null;
}

// the item in each slot, by the slot's ID
export type Worn = Readonly<
  Record<string, { readonly base: string; readonly affixes: Array<string> }>
>;

export interface Setup {
  readonly pool: string;
  readonly activity: string;
  readonly stage: number;
  readonly difficulty: number;
  readonly level: number;
  readonly worn: Worn;
  readonly seed: string;
  readonly fights: number;
}

export interface Range {
  readonly path: string;
  readonly from: number;
  readonly to: number;
  readonly steps: number;
}

export type Side = 'live' | 'draft';

export interface WatchedFight {
  readonly side: Side;
  readonly fight: number;
}

export interface ViewState {
  readonly setup: Setup;
  readonly range: Range | null;
  readonly watchedFight: WatchedFight | null;
  readonly isPublishing: boolean;
}
