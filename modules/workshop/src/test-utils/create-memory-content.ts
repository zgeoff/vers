import type { ContentDocument } from '@vers/rules';
import type { ContentStore, LiveVersion } from '../types';

export function createMemoryContent(starting: ContentDocument) {
  const contents = [starting];
  let live: LiveVersion = { number: 1, fileHash: 'released', contentVersion: '1' };

  const store: ContentStore = {
    readLive: () => Promise.resolve(live),
    async readContent(version) {
      const content = contents[Number(version ?? live.contentVersion) - 1];

      await Promise.resolve();

      return content ? { kind: 'found', content } : { kind: 'not-found' };
    },
    async publishContent(content, checkedAgainst) {
      await Promise.resolve();

      if (content.contentVersion !== live.contentVersion) {
        return { kind: 'stale', live: live.contentVersion };
      }

      if (checkedAgainst !== live.number) {
        return { kind: 'replaced', live };
      }

      const version = String(contents.length + 1);

      contents.push({ ...content, contentVersion: version });

      live = { ...live, number: live.number + 1, contentVersion: version };

      return { kind: 'published', version };
    },
  };

  const releaseRules = () => {
    live = { ...live, number: live.number + 1 };
  };

  return { store, releaseRules };
}
