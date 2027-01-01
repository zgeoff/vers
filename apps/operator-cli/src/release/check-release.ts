import { mergeContent } from '@vers/play/content-check';
import invariant from 'tiny-invariant';
import type { Checked, ReleaseParts } from './types';

// Plays the content that the game will have once it takes this release: the live one, with what the
// repo changed since the last release.
export async function checkRelease(
  parts: Omit<ReleaseParts, 'addVersion' | 'waitForRetry'>,
): Promise<Checked> {
  const live = await parts.readLive();
  const last = await parts.readReleasedContent();

  invariant(last.kind === 'found', 'Expected the content of the last release');

  const base = last.content;
  const isCarried = Bun.deepEquals(base, parts.content);
  const isLive = isCarried && live.fileHash === parts.rulesFile.hash;

  const published = await parts.readPublished(live.contentVersion);

  const merged = mergeContent({ base, live: published.live, released: parts.content });

  // A game with a new PLAY_FORMAT adds its first version as it starts, over whatever was published
  // since the check before the deploy. So content that is live gets its check too.
  const failures = parts.checkContent(published, merged);

  if (failures.length > 0) {
    return { kind: 'content-fails', failures };
  }

  return { kind: isLive ? 'is-live' : 'passed', live };
}
