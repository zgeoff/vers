import type { RulesSource } from '@vers/play/contract';
import startingContent from '@vers/play/starting-content.json';
import { isContentDocument } from '@vers/rules/contract';
import invariant from 'tiny-invariant';
import { createWorkshopRouter } from '../create-workshop-router';
import { hashText } from '../fights/hash-text';
import type { Code, Drafts, Game } from '../types';
import { createLocalContent } from './create-local-content';
import type { LocalContentParts } from './types';

interface StartParts {
  readonly code: Code;
  readonly drafts: Drafts;
  readonly runRulesBuild: () => Promise<RulesSource>;
  readonly importRules: (source: string) => Promise<unknown>;

  // the game that content goes to unless a call asks for the live one. By default, it is a local one
  // on these parts
  readonly game: Game | undefined;
  readonly liveGame: Game;
  readonly writeNote: (text: string) => void;
  readonly local: Omit<LocalContentParts, 'buildRulesFile' | 'startingContent'>;
}

// Both apps start the workshop here, so that the page and the commands read the same drafts and
// publish to the same game.
export function startWorkshop(parts: StartParts) {
  let building: Promise<RulesSource> | undefined;

  // only a command that reaches the game needs the file that a release would ship
  const readOwnRules = () => {
    building ??= parts.runRulesBuild();

    return building;
  };

  const document: object = startingContent;

  invariant(isContentDocument(document));

  const game =
    parts.game ??
    createLocalContent({
      ...parts.local,
      buildRulesFile: readOwnRules,
      startingContent: document,
    });

  const router = createWorkshopRouter({
    code: parts.code,
    drafts: parts.drafts,
    game,
    liveGame: parts.liveGame,
    writeNote: parts.writeNote,
    readFileHash: async () => {
      const own = await readOwnRules();

      return own.hash;
    },
    loadRulesFile: async (hash, from) => {
      // a publish asks for the released file alone, so a checkout whose rules don't build can still
      // publish
      const own = await building;

      const source = own?.hash === hash ? own.source : await from.readRulesFile(hash);

      invariant(hashText(source) === hash, 'The rules file differs from its hash');

      return parts.importRules(source);
    },
  });

  return { code: parts.code, router };
}
