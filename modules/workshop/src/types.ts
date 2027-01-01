import type { StageOutcome } from '@vers/fight';
import type { ContentDocument } from '@vers/rules';

export type { Estimate } from '@vers/workshop-contract';

export type End = 'won' | NonNullable<StageOutcome['cause']>;

export interface DamageDone<Points> {
  readonly by: string;
  readonly from: string;
  readonly points: Points;
}

export interface PlayedFight {
  readonly kind: 'played';
  readonly outcome: StageOutcome;
  readonly lifeMilli: number;
  readonly maxLifeMilli: number;
  readonly chargedMs: number;
  readonly xpChange: number;
  readonly damage: ReadonlyArray<{
    readonly by: string;
    readonly from: string;
    readonly lostMilli: number;
  }>;
  readonly drops: ReadonlyArray<{
    readonly rolls: number;
    readonly chanceMillionths: number;
    readonly least: number;
    readonly most: number;
  }>;
}

export interface Sample {
  readonly end: End;
  readonly seconds: number;
  readonly lifeLeftPercent: number;
  readonly chargedMs: number;
  readonly xp: number;
  readonly drops: number;
  readonly damage: ReadonlyArray<DamageDone<number>>;
}

export interface Code {
  readonly commit: string | null;
  readonly rulesHash: string;
}

export interface WorkshopParts {
  readonly code: Code;
  readonly drafts: Drafts;

  // the game that a call reaches unless it asks for the live one
  readonly game: Game;
  readonly liveGame: Game;

  // the file that this checkout would release
  readonly readFileHash: () => Promise<string>;

  // what the released file with this hash exports
  readonly loadRulesFile: (hash: string, game: Game) => Promise<unknown>;

  // tells the person at the terminal what an answer has no room for
  readonly writeNote: (text: string) => void;
}

export interface Game {
  // as a sentence names it, such as "the live game"
  readonly name: string;
  readonly content: ContentStore;
  readonly readRulesFile: (hash: string) => Promise<string>;
}

export interface Drafts {
  readonly list: () => Promise<ReadonlyArray<SavedDraft>>;
  readonly read: (name: string) => Promise<Record<string, unknown> | null>;
  readonly write: (name: string, content: ContentDocument) => Promise<SavedDraft>;
  readonly remove: (name: string) => Promise<void>;
}

export interface SavedDraft {
  readonly name: string;
  readonly savedAtMs: number;
}

export interface ContentStore {
  readonly readContent: (version: string | null) => Promise<ContentAnswer>;
  readonly readLive: () => Promise<LiveVersion>;
  readonly publishContent: (
    content: ContentDocument,
    checkedAgainst: number,
  ) => Promise<PublishAnswer>;
}

type ContentAnswer =
  | { readonly kind: 'found'; readonly content: ContentDocument }
  | { readonly kind: 'not-found' };

export type PublishAnswer =
  | { readonly kind: 'published'; readonly version: string }
  | { readonly kind: 'replaced'; readonly live: LiveVersion }
  | { readonly kind: 'stale'; readonly live: string };

export interface LiveVersion {
  readonly number: number;
  readonly fileHash: string;
  readonly contentVersion: string;
}
