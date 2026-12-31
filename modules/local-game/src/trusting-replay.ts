import { unbuilt } from '@vers/caller';
import type { GameParts } from '@vers/play/contract';

export const trustingReplay: GameParts['replay'] = {
  fightsAtOnce: 1,
  play: unbuilt,
  playChains: () => Promise.resolve({ kind: 'match' }),
};
