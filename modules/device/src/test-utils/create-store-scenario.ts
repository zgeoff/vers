import type { PlayStore, SavedAvatar, SignInWrite } from '../types';

export function createStoreScenario(store: PlayStore) {
  const signIn: SignInWrite = {
    accountID: 'owner',
    signInNumber: 1,
    timeLeftMs: null,
    nowMs: 10,
    notices: [],
    kept: [],
    bases: ['a', 'b'].map((avatarID) => ({
      identity: {
        accountID: 'owner',
        avatarID,
        historyID: avatarID,
        name: avatarID,
        way: 'trade',
        mapSeed: 1,
        historyAfterID: null,
      },
      play: {
        lastLinkID: null,
        tipEntryID: null,
        openStage: null,
        core: null,
        plan: null,
        playedUntilMs: 10,
      },
      sent: { lastStoredID: null, planNumber: 0, news: null, newsAtMs: 10, endedBy: null },
      records: [],
      steps: [],
      notices: [],
    })),
  };

  const read = async (avatarID = 'a'): Promise<SavedAvatar> => {
    const avatar = await store.readAvatar(avatarID);

    if (!avatar) {
      throw new Error('missing avatar');
    }

    return avatar;
  };

  const point = (avatar: SavedAvatar) => ({
    ...avatar.identity,
    accountID: signIn.accountID,
    lastLinkID: avatar.play.lastLinkID,
  });

  const close = (avatar: SavedAvatar, id: string, nowMs: number) => {
    const core = { xp: nowMs };

    return store.writeLinks(point(avatar), {
      nowMs,
      puts: [],
      play: {
        ...avatar.play,
        core,
        lastLinkID: id,
        tipEntryID: id,
        playedUntilMs: avatar.play.playedUntilMs + 3,
      },
      links: [
        {
          kind: 'entry',
          entry: {
            id,
            avatarID: avatar.identity.avatarID,
            historyID: avatar.identity.historyID,
            previousID: avatar.play.lastLinkID ?? '',
            version: 1,
            kind: 'close-stage',
            role: 'closes',
            body: null,
            facts: [],
            playedMs: 3,
            result: 'ok',
            deviceAtMs: nowMs,
            stated: {
              core,
              puts: [],
              pay: { figures: [{ name: 'fight/kills', subject: 'enemy', amount: 2 }] },
            },
          },
        },
      ],
    });
  };

  // a repeat that starts after the time that the account doesn't cover, with 5 ms of cost
  const skip = (avatar: SavedAvatar, skippedMs: number) => {
    const playedUntilMs = avatar.play.playedUntilMs + skippedMs + 5;

    return store.writeLinks(point(avatar), {
      nowMs: playedUntilMs + 5,
      skippedMs,
      puts: [],
      play: { ...avatar.play, lastLinkID: 'open', tipEntryID: 'open', playedUntilMs },
      links: [
        {
          kind: 'entry',
          entry: {
            id: 'open',
            avatarID: avatar.identity.avatarID,
            historyID: avatar.identity.historyID,
            previousID: avatar.play.lastLinkID ?? '',
            version: 1,
            kind: 'open-stage',
            role: 'opens',
            body: null,
            facts: [],
            playedMs: 5,
            result: 'ok',
            deviceAtMs: playedUntilMs + 5,
            stated: { core: null, puts: [], pay: null },
          },
        },
      ],
    });
  };

  const reply = (lastStoredID: string | null, nowMs: number, resend = false) =>
    store.writeReply({
      avatarID: 'a',
      historyID: 'a',
      nowMs,
      reply: {
        lastStoredID,
        planNumber: 0,
        news: {
          settledID: null,
          marks: [],
          isHeld: false,
          versions: [],
          timeLeftMs: null,
          askAgainMs: null,
        },
        outcome: { kind: resend ? 'resend' : 'landed' },
      },
    });

  const scan = async () => {
    const avatar = await read();

    return {
      accountID: 'owner',
      avatarID: 'a',
      historyID: 'a',
      generation: avatar.summary.generation,
      paidEntryIDs: ['z'],
    };
  };

  return { store, signIn, read, point, close, skip, reply, scan };
}
