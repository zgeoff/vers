import type { ShownAvatar } from '@vers/device-contract';

interface AvatarOverrides {
  readonly identity?: Partial<ShownAvatar['identity']>;
  readonly play?: Partial<ShownAvatar['play']>;
  readonly summary?: Partial<ShownAvatar['summary']>;
  readonly sent?: Partial<ShownAvatar['sent']>;
  readonly gear?: Partial<ShownAvatar['gear']>;
  readonly build?: ShownAvatar['build'];
}

// an avatar that stands still on this device
export function buildMockAvatar(overrides: AvatarOverrides = {}): ShownAvatar {
  return {
    identity: {
      avatarID: 'sage',
      accountID: 'ada',
      name: 'Sage',
      way: 'trade',
      mapSeed: 7,
      historyID: 'history',
      historyAfterID: null,
      ...overrides.identity,
    },
    play: {
      lastLinkID: null,
      tipEntryID: null,
      openStage: null,
      core: { shape: 2, xp: 0, playedMs: 0, openStage: null, runBreak: null },
      plan: null,
      playedUntilMs: 0,
      ...overrides.play,
    },
    summary: { absence: null, generation: 0, closes: [], levelUps: [], ...overrides.summary },
    sent: {
      lastStoredID: null,
      settledID: null,
      marks: [],
      planNumber: 0,
      newsAtMs: 0,
      endedBy: null,
      ...overrides.sent,
    },
    gear: {
      worn: {},
      skillID: null,
      ready: [],
      ...overrides.gear,
    },
    build: overrides.build === undefined ? { level: 1, lines: [], skills: [] } : overrides.build,
  };
}
