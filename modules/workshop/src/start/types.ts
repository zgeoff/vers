import type { ContentStore, GameParts, RulesSource } from '@vers/play/contract';
import type { ContentDocument } from '@vers/rules';
import type { Engine } from '@vers/sqlite';

export interface WorkshopGame {
  readonly content: ContentStore;
  readonly readRulesFile: (hash: string) => Promise<string>;
}

export interface LiveGame {
  readonly url: string;
  readonly operatorKey: string;
}

export interface LocalContentParts {
  readonly openEngine: () => Engine;
  readonly buildRulesFile: () => Promise<RulesSource>;
  readonly startingContent: ContentDocument;
  readonly replay: GameParts['replay'];
  readonly signer: GameParts['signer'];
  readonly random: GameParts['random'];
  readonly clock: GameParts['clock'];
}
