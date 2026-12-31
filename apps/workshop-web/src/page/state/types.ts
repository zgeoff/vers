import type { Content } from '@vers/workshop-contract';

export interface DraftState {
  // null until the draft is saved under a name
  readonly draftName: string | null;
  readonly content: Content | null;

  // what the open draft held when it was opened or last saved
  readonly savedContent: Content | null;
}

export interface Setup {
  readonly pool: string;
  readonly activity: string;
  readonly difficulty: number;
  readonly level: number;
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
