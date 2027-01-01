import type { GameParts, RulesSource } from '@vers/play/contract';
import type { ContentDocument } from '@vers/rules';
import type { Engine } from '@vers/sqlite';

export interface LocalContentParts {
  readonly openEngine: () => Engine;
  readonly buildRulesFile: () => Promise<RulesSource>;
  readonly startingContent: ContentDocument;
  readonly replay: GameParts['replay'];
  readonly signer: GameParts['signer'];
  readonly random: GameParts['random'];
  readonly clock: GameParts['clock'];
}
