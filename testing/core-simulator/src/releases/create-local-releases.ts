import type { ContentInput, RunningGame } from '@vers/play';
import type { BuiltRulesFile } from '@vers/play/contract';

interface LocalReleaseParts {
  // what the app was built with
  readonly built: { rulesFile: BuiltRulesFile; content: ContentInput['document'] };
  readonly restartGame: () => Promise<void>;
  readonly readContentStore: () => Pick<RunningGame['content'], 'readLive'>;
}

// Updates the app that holds the local game: the next start of the game opens the save with the new
// build.
export function createLocalReleases(parts: LocalReleaseParts) {
  return {
    releaseContent: async (next: ContentInput['document']) => {
      parts.built.content = { ...next, contentVersion: parts.built.content.contentVersion };

      await parts.restartGame();
    },
    releaseRules: async (rulesFile: BuiltRulesFile) => {
      parts.built.rulesFile = rulesFile;

      await parts.restartGame();

      const live = await parts.readContentStore().readLive();

      return live.fileHash === rulesFile.hash
        ? { kind: 'added' as const, number: live.number }
        : { kind: 'unchanged' as const, number: live.number };
    },
  };
}
