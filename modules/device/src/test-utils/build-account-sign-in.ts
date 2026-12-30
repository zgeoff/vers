import type { SignInWrite } from '../types';

interface AccountAvatar {
  readonly accountID: string;
  readonly avatarID: string;
  readonly historyID: string;
}

export function buildAccountSignIn(avatar: AccountAvatar): SignInWrite & {
  readonly bases: readonly [SignInWrite['bases'][number]];
} {
  return {
    accountID: avatar.accountID,
    signInNumber: 1,
    timeLeftMs: null,
    nowMs: 10,
    kept: [],
    notices: [],
    bases: [
      {
        identity: {
          ...avatar,
          name: avatar.avatarID,
          historyAfterID: null,
          mapSeed: 1,
          way: 'trade',
        },
        play: {
          core: null,
          lastLinkID: null,
          tipEntryID: null,
          openStage: null,
          playedUntilMs: 10,
          plan: null,
        },
        sent: { lastStoredID: null, planNumber: 0, news: null, newsAtMs: 10, endedBy: null },
        steps: [],
        records: [],
        notices: [],
      },
    ],
  };
}
