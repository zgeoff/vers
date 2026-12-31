import type { ContentDocument } from '@vers/rules';
import type { Drafts } from '../types';

export function createMemoryDrafts(): Drafts {
  const drafts = new Map<string, { content: ContentDocument; savedAtMs: number }>();

  let savedAtMs = 0;

  return {
    list: () =>
      Promise.resolve(
        Array.from(drafts, ([name, draft]) => ({ name, savedAtMs: draft.savedAtMs })),
      ),
    read(name) {
      const draft = drafts.get(name);
      const content = draft ? { ...draft.content } : null;

      return Promise.resolve(content);
    },
    write(name, content) {
      savedAtMs++;

      drafts.set(name, { content, savedAtMs });

      return Promise.resolve({ name, savedAtMs });
    },
    remove(name) {
      drafts.delete(name);

      return Promise.resolve();
    },
  };
}
