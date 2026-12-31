import { expect, test } from 'bun:test';
import { buildSignIn } from './build-sign-in';

function setupTest() {
  const news = {
    settledID: null,
    isHeld: false,
    marks: [],
    versions: [],
    timeLeftMs: null,
    askAgainMs: null,
  };

  const buildAvatar = (historyID: string, endedBy: string | null = null) => ({
    identity: {
      accountID: 'owner',
      avatarID: 'a',
      historyID,
      historyAfterID: null,
      name: 'one',
      way: 'trade' as const,
      mapSeed: 1,
    },
    play: {
      lastLinkID: 'stored',
      tipEntryID: null,
      core: null,
      openStage: null,
      plan: null,
      playedUntilMs: 5,
    },
    sent: { lastStoredID: 'stored', news, newsAtMs: 5, planNumber: 0, endedBy },
    summary: { absence: null, generation: 1, closes: [] },
  });

  const buildAnswer = (historyID: string, storedIDs: ReadonlyArray<string> = []) => {
    const { summary: _summary, ...parts } = buildAvatar(historyID);
    const base = { ...parts, storedIDs, nowMs: 5, steps: [], records: [], timeLeftMs: null };

    return { kind: 'opened' as const, base, clears: [] };
  };

  const fights = [
    { entryID: 'first', playedMs: 100 },
    { entryID: 'second', playedMs: 20 },
  ];

  const restore = { accountID: 'owner', restoredToMs: null, isLeaving: false };

  return { buildAvatar, buildAnswer, fights, restore };
}

test('it keeps the play of a history that goes on', () => {
  const ctx = setupTest();

  const saved = {
    avatar: ctx.buildAvatar('h'),
    fights: ctx.fights,
    canSendOn: true,
    answer: ctx.buildAnswer('h'),
  };

  expect(buildSignIn([saved], ctx.restore)).toStrictEqual({
    bases: [],
    kept: [{ avatarID: 'a', historyID: 'h', lastStoredID: 'stored' }],
    removed: [],
    notices: [],
  });
});

test('it takes the state of a new history, and counts only the fights that the game never stored', () => {
  const ctx = setupTest();
  const answer = ctx.buildAnswer('new', ['first']);
  const saved = { avatar: ctx.buildAvatar('h'), fights: ctx.fights, canSendOn: true, answer };

  expect(buildSignIn([saved], ctx.restore)).toStrictEqual({
    bases: [
      {
        ...answer.base,
        notices: [
          {
            id: 'h',
            accountID: 'owner',
            avatarID: 'a',
            reason: 'taken-over',
            lost: { fights: 1, playedMs: 20 },
          },
        ],
      },
    ],
    kept: [],
    removed: [],
    notices: [],
  });
});

test('it says nothing of a new history that lost no play', () => {
  const ctx = setupTest();
  const answer = ctx.buildAnswer('new', ['first', 'second']);
  const saved = { avatar: ctx.buildAvatar('h'), fights: ctx.fights, canSendOn: true, answer };

  expect(buildSignIn([saved], ctx.restore)).toStrictEqual({
    bases: [{ ...answer.base, notices: [] }],
    kept: [],
    removed: [],
    notices: [],
  });
});

test('it takes the state of a refused history that goes on, under the first lost fight', () => {
  const ctx = setupTest();
  const answer = ctx.buildAnswer('h');

  const saved = {
    avatar: ctx.buildAvatar('h', 'malformed'),
    fights: ctx.fights,
    canSendOn: true,
    answer,
  };

  expect(buildSignIn([saved], ctx.restore)).toStrictEqual({
    bases: [
      {
        ...answer.base,
        notices: [
          {
            id: 'first',
            accountID: 'owner',
            avatarID: 'a',
            reason: 'malformed',
            lost: { fights: 2, playedMs: 120 },
          },
        ],
      },
    ],
    kept: [],
    removed: [],
    notices: [],
  });
});

test('it takes the state of a history that goes on when links after the last stored one are gone', () => {
  const ctx = setupTest();
  const answer = ctx.buildAnswer('h');
  const saved = { avatar: ctx.buildAvatar('h'), fights: [], canSendOn: false, answer };

  expect(buildSignIn([saved], ctx.restore)).toStrictEqual({
    bases: [
      {
        ...answer.base,
        notices: [
          { id: 'h', accountID: 'owner', avatarID: 'a', reason: 'missing-link', lost: null },
        ],
      },
    ],
    kept: [],
    removed: [],
    notices: [],
  });
});

test('it removes an avatar that the game no longer has, and tells of a restore once', () => {
  const ctx = setupTest();
  const answer = { kind: 'not-found' as const };
  const saved = { avatar: ctx.buildAvatar('h'), fights: [], canSendOn: true, answer };

  expect(
    buildSignIn([saved], { accountID: 'owner', restoredToMs: 1000, isLeaving: false }),
  ).toStrictEqual({
    bases: [],
    kept: [],
    removed: ['a'],
    notices: [
      { id: 'owner/1000', accountID: 'owner', avatarID: null, reason: 'restored', lost: null },
      { id: 'h', accountID: 'owner', avatarID: 'a', reason: 'avatar-deleted', lost: null },
    ],
  });
});
