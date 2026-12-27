import { openLink, unbuilt } from '@vers/caller';
import type { KeysParts } from './types';

export async function startKeys(parts: KeysParts) {
  const running = await openLink(parts.link, {
    readStageKey: unbuilt,
    readCraftKey: unbuilt,
    readNodeKey: unbuilt,
  });

  return running;
}
