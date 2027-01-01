import type { ContentStore } from '@vers/play/contract';

export interface WorkshopGame {
  readonly content: ContentStore;
  readonly readRulesFile: (hash: string) => Promise<string>;
}

export interface LiveGame {
  readonly url: string;
  readonly operatorKey: string;
}
