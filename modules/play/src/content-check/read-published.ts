import invariant from 'tiny-invariant';
import type { ContentStore } from '../types';
import type { PublishedContent } from './types';

// every version up to the live one, because the game numbers its content from 1
export async function readPublished(
  store: Pick<ContentStore, 'readContent'>,
  liveVersion: string,
): Promise<PublishedContent> {
  const readStored = async (version: string) => {
    const answer = await store.readContent(version);

    invariant(answer.kind === 'found', `The game has no content ${version}`);

    return answer.content;
  };

  const versions = Array.from({ length: Number(liveVersion) - 1 }, (_, index) => index + 1);

  const earlier = await Promise.all(versions.map((version) => readStored(String(version))));
  const live = await readStored(liveVersion);

  return { live, earlier };
}
