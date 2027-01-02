import { expect, test } from 'bun:test';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { pickRunOutcome } from './pick-run-outcome';

// 70
test('it shows a defeat that ended the run, with how far its pay has come', () => {
  const avatar = buildMockAvatar({
    play: { tipEntryID: 'close' },
    summary: {
      closes: [
        {
          entryID: 'close',
          historyID: 'history',
          position: 2,
          absenceID: null,
          xp: 30,
          kills: 1,
          seen: true,
          state: 'unsent',
        },
      ],
    },
  });

  const outcome = pickRunOutcome(
    avatar,
    buildMockFrame({ end: 'defeated', closeID: 'close', stageID: '3_1:0:0' }),
  );

  expect(outcome).toStrictEqual({
    kind: 'fell',
    ending: '0 of 2 waves cleared',
    nodeID: '3_1',
    activityID: 'map-fight',
    xp: 30,
    entryID: 'close',
    state: 'unsent',
  });
});

// 70
test('it takes a fight that the save no longer lists as paid', () => {
  const avatar = buildMockAvatar({ play: { tipEntryID: 'close' } });
  const outcome = pickRunOutcome(avatar, buildMockFrame({ end: 'won', closeID: 'close' }));

  expect(outcome).toStrictEqual({
    kind: 'cleared',
    ending: '0 of 2 waves cleared',
    nodeID: '0_0',
    activityID: 'map-fight',
    xp: null,
    entryID: 'close',
    state: 'paid',
  });
});

test('it has no outcome for a fight that the player left', () => {
  const avatar = buildMockAvatar({ play: { tipEntryID: 'close' } });

  expect(pickRunOutcome(avatar, buildMockFrame({ end: 'running', closeID: 'close' }))).toBeNull();
});

test('it has no outcome for a fight that a repeat follows', () => {
  const avatar = buildMockAvatar({
    play: {
      tipEntryID: 'close',
      plan: {
        number: 1,
        afterDefeat: 'retry',
        atBreak: 'go-on',
        repeats: { kind: 'start', activityID: 'map-fight', nodeID: '0_0' },
      },
    },
  });

  expect(pickRunOutcome(avatar, buildMockFrame({ end: 'defeated', closeID: 'close' }))).toBeNull();
});

test('it has no outcome once another tab has played a later fight', () => {
  const avatar = buildMockAvatar({ play: { tipEntryID: 'later-leave' } });

  expect(pickRunOutcome(avatar, buildMockFrame({ end: 'defeated', closeID: 'close' }))).toBeNull();
});

test('it has no outcome before the page has shown a fight', () => {
  const avatar = buildMockAvatar({ play: { tipEntryID: 'close' } });

  expect(pickRunOutcome(avatar, null)).toBeNull();
});
