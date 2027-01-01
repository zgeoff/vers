import type { ShownFrame } from '@vers/device-contract';
import type { FrameItem } from '../device/types';
import { buildMockFighter } from './build-mock-fighter';

interface FrameOverrides extends Partial<Omit<FrameItem, 'frame' | 'kind'>> {
  readonly frame?: Partial<ShownFrame>;
}

export function buildMockFrame(overrides: FrameOverrides = {}): FrameItem {
  const { frame, ...item } = overrides;

  return {
    kind: 'frame',
    stageID: '0_0:0:0',
    activityID: 'map-fight',
    end: 'running',
    cause: item.end === 'defeated' ? 'death' : null,
    closeID: null,
    hits: [],
    ...item,
    frame: {
      atMs: 1000,
      encounter: { progress: '0 of 2 waves cleared', enemiesLeft: 4, win: null },
      fighters: [
        buildMockFighter(),
        buildMockFighter({
          id: 'group-0-enemy-0',
          kind: 'wolf',
          lifeMilli: 30_000,
          maxLifeMilli: 40_000,
        }),
      ],
      total: { xp: 5, drops: [], figures: [] },
      ...frame,
    },
  };
}
