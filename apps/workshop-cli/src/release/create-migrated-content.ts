import type { ContentStore } from '@vers/play/contract';
import { addGearContent } from '@vers/play/tables';

// The live game's content, as it is once the game that is being released has started. Each
// migration that changes the shape of published content adds its own change here.
export function createMigratedContent(live: ContentStore): ContentStore {
  return {
    ...live,
    readContent: async (version) => {
      const answer = await live.readContent(version);

      return answer.kind === 'found'
        ? { kind: 'found', content: addGearContent(answer.content) }
        : answer;
    },
  };
}
