import type { SignInWrite } from '@vers/device';

export function buildSignIn(signInNumber: number, reason = 'restored'): SignInWrite {
  const nowMs = signInNumber * 10;

  const bases = ['a', 'b'].map((avatarID) => ({
    identity: {
      accountID: 'owner',
      avatarID,
      historyID: `${avatarID}${signInNumber}`,
      historyAfterID: null,
      name: avatarID,
      mapSeed: 1,
      way: 'trade' as const,
    },
    play: {
      core: { xp: signInNumber },
      lastLinkID: null,
      tipEntryID: null,
      openStage: null,
      playedUntilMs: nowMs,
      plan: null,
    },
    sent: { lastStoredID: null, planNumber: 0, news: null, newsAtMs: nowMs, endedBy: null },
    steps: [],
    records: [
      { key: { kind: 'node' as const, id: '0_0' }, value: { starts: signInNumber } },
      { key: { kind: 'node' as const, id: '0_1' }, value: { starts: signInNumber } },
    ],
    notices: [
      { id: `${avatarID}${signInNumber}`, accountID: 'owner', avatarID, reason, lost: null },
    ],
  }));

  return {
    accountID: 'owner',
    signInNumber,
    timeLeftMs: null,
    nowMs,
    bases,
    kept: [],
    notices: [],
  };
}
