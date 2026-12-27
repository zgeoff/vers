import { openLink, unbuilt } from '@vers/caller';
import type { ReplayParts } from './types';

export async function startReplay(parts: ReplayParts) {
  const running = await openLink(parts.link, { play: unbuilt, playChains: unbuilt });

  return running;
}
