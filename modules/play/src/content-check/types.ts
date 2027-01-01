import type { ContentDocument } from '@vers/rules';

export interface Issue {
  readonly path: ReadonlyArray<number | string>;
  readonly message: string;
}

export interface PublishedContent {
  readonly live: ContentDocument;

  // every version that was live before it
  readonly earlier: ReadonlyArray<ContentDocument>;
}

export interface Place {
  readonly activity: string;
  readonly pool: string;
  readonly difficulty: number;
}

export interface Failure {
  readonly where: Place | null;
  readonly reason: string;
}
