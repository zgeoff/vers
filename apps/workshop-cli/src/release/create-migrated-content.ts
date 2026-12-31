import type { ContentStore } from '@vers/play/contract';
import { migrateContent } from '@vers/play/tables';

// The live game's content, as it is once the game that is being released has started.
export function createMigratedContent(live: ContentStore): ContentStore {
  return {
    ...live,
    readContent: async (version) => {
      const answer = await live.readContent(version);

      return answer.kind === 'found'
        ? { kind: 'found', content: migrateContent(answer.content) }
        : answer;
    },
  };
}
