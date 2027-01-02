import type { ShownAvatar } from '@vers/device-contract';
import { buildMockAvatar } from './build-mock-avatar';

// an avatar in the first fight of a run that repeats on the map's first node
export function buildMockFightingAvatar(overrides: Partial<ShownAvatar['play']> = {}): ShownAvatar {
  return buildMockAvatar({
    play: {
      openStage: {
        entryID: 'open',
        stageID: '0_0:0:0',
        version: {
          number: 1,
          fileHash: 'a'.repeat(64),
          contentVersion: '1',
          lowestAppNumber: 1,
          goodForMs: 1000,
        },
      },
      core: {
        shape: 2,
        xp: 0,
        playedMs: 0,
        openStage: { id: '0_0:0:0', activityID: 'map-fight' },
        runBreak: null,
      },
      plan: {
        number: 1,
        afterDefeat: 'stop',
        atBreak: 'go-on',
        repeats: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' },
      },
      ...overrides,
    },
  });
}
