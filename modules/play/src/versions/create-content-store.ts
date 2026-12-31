import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import type { AddVersion, ContentAnswer, ContentStore, LiveVersion, PublishAnswer } from '../types';
import type { createVersionStore } from './create-version-store';

type VersionStore = Pick<
  ReturnType<typeof createVersionStore>,
  'isSameContent' | 'readContent' | 'readLive'
>;

export function createContentStore(store: VersionStore, addVersion: AddVersion): ContentStore {
  const readLive = (): LiveVersion => {
    const live = store.readLive();

    invariant(live, 'The game has no live version yet');

    return { number: live.number, fileHash: live.file_hash, contentVersion: live.content_version };
  };

  const readConflict = (contentVersion: string, checkedAgainst: number): PublishAnswer | null => {
    const live = readLive();

    if (contentVersion !== live.contentVersion) {
      return { kind: 'stale', live: live.contentVersion };
    }

    return live.number === checkedAgainst ? null : { kind: 'replaced', live };
  };

  return {
    readLive: () => Promise.resolve(readLive()),
    readContent(version) {
      const content = store.readContent(version ?? readLive().contentVersion);
      const answer: ContentAnswer = content ? { kind: 'found', content } : { kind: 'not-found' };

      return Promise.resolve(answer);
    },
    async publishContent(content, checkedAgainst) {
      const current = store.readContent(readLive().contentVersion);

      // a publish whose answer was lost gets the same one when it is sent again
      if (current && store.isSameContent(current, content)) {
        return { kind: 'published', version: current.contentVersion };
      }

      const conflict = readConflict(content.contentVersion, checkedAgainst);

      if (conflict) {
        return conflict;
      }

      const answer = await addVersion({ checkedAgainst, rulesFile: null, content });

      return match(answer)
        .returnType<PublishAnswer>()
        .with({ kind: 'added' }, (added) => ({ kind: 'published', version: added.contentVersion }))
        .with({ kind: 'stale' }, () => {
          const later = readConflict(content.contentVersion, checkedAgainst);

          invariant(later, 'A stale publish has a newer live version');

          return later;
        })
        .with({ kind: 'unchanged' }, { kind: 'chain-differs' }, { kind: 'not-checked' }, () => {
          throw new Error('The game stopped before it added the content');
        })
        .exhaustive();
    },
  };
}
