import assert from 'node:assert/strict';
import type { ContentInput, RunningGame } from '@vers/play';
import type { BuiltRulesFile } from '@vers/play/contract';

type Content = ContentInput['document'];

interface ReleaseParts {
  readonly restartGame: () => Promise<void>;
  readonly readContentStore: () => Pick<
    RunningGame['content'],
    'publishContent' | 'readContent' | 'readLive'
  >;

  // adds the rules file beside the content that is live
  readonly addVersion: (
    checkedAgainst: number,
    rulesFile: BuiltRulesFile,
    content: Content,
  ) => ReturnType<RunningGame['addVersion']>;
}

// Releases content and rules to the running services. A release restarts the game before it adds a
// version.
export function createServiceReleases(parts: ReleaseParts) {
  return {
    releaseContent: async (next: Content) => {
      await parts.restartGame();

      const store = parts.readContentStore();

      const live = await store.readLive();

      const document = { ...next, contentVersion: live.contentVersion };

      const answer = await store.publishContent(document, live.number);

      assert.equal(answer.kind, 'published');
    },
    releaseRules: async (rulesFile: BuiltRulesFile) => {
      await parts.restartGame();

      const store = parts.readContentStore();

      const live = await store.readLive();
      const answer = await store.readContent(live.contentVersion);

      assert.ok(answer.kind === 'found');

      return parts.addVersion(live.number, rulesFile, answer.content);
    },
  };
}
