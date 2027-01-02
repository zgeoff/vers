import type { ContentDocument, Slot, WearFact } from '@vers/rules';

// an item in a slot of the avatar that opens a fight
export interface WornFact {
  readonly slot: Slot;
  readonly fact: WearFact;
}

export interface Issue {
  readonly path: ReadonlyArray<number | string>;
  readonly message: string;
}

export type ParsedContent =
  | { readonly kind: 'parsed'; readonly document: ContentDocument; readonly canonical: string }
  | { readonly kind: 'invalid'; readonly issues: ReadonlyArray<Issue> };

export interface PublishedContent {
  readonly live: ContentDocument;

  // every version that was live before it
  readonly earlier: ReadonlyArray<ContentDocument>;
}

export interface Place {
  readonly activity: string;

  // of the activity's run, from 1
  readonly stage: number;
  readonly pool: string;
  readonly difficulty: number;
}

export interface Failure {
  readonly where: Place | null;
  readonly reason: string;
}
