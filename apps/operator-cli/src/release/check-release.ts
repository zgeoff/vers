import { buildUpgradedContent } from '@vers/play/tables';
import type { Checked, ReleaseParts } from './types';

export async function checkRelease(
  parts: Pick<ReleaseParts, 'checkContent' | 'readLive' | 'readPublished' | 'rulesFile'>,
): Promise<Checked> {
  const live = await parts.readLive();

  if (live.fileHash === parts.rulesFile.hash) {
    return { kind: 'is-live', live };
  }

  const published = await parts.readPublished(live.contentVersion);

  // the game migrates its content once the new image starts, after the check before the deploy
  const failures = parts.checkContent(published, buildUpgradedContent(published.live));

  return failures.length > 0 ? { kind: 'content-fails', failures } : { kind: 'passed', live };
}
