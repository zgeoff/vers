import { expect, test } from 'bun:test';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockClose } from '../../test-utils/build-mock-close';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { pickFightOutcome } from './pick-fight-outcome';

test('it gives a fight the XP and the state of its close', () => {
  const avatar = buildMockAvatar({
    summary: { closes: [buildMockClose({ xp: -3, state: 'stored' })] },
  });

  const outcome = pickFightOutcome(avatar, buildMockFrame({ end: 'defeated', closeID: 'close' }));

  expect(outcome).toStrictEqual({
    kind: 'fell',
    ending: '0 of 2 waves cleared',
    nodeID: '0_0',
    activityID: 'map-fight',
    xp: -3,
    entryID: 'close',
    state: 'stored',
  });
});

test.each([
  { title: 'paid once the save has dropped its close', avatar: buildMockAvatar(), state: 'paid' },
  {
    title: 'unsent while the save still holds it open',
    avatar: buildMockFightingAvatar(),
    state: 'unsent',
  },
])('it takes a fight with no close as $title', (row) => {
  const outcome = pickFightOutcome(row.avatar, buildMockFrame({ end: 'won', closeID: 'close' }));

  expect(outcome).toStrictEqual({
    kind: 'cleared',
    ending: '0 of 2 waves cleared',
    nodeID: '0_0',
    activityID: 'map-fight',
    xp: null,
    entryID: 'close',
    state: row.state,
  });
});

test.each([
  { cause: 'death', kind: 'fell' },
  { cause: 'time-limit', kind: 'stopped' },
  { cause: 'event-limit', kind: 'stopped' },
] as const)('it says how far a fight came that the $cause ended, as one that $kind', (row) => {
  const frame = buildMockFrame({
    activityID: 'map-holdout',
    end: 'defeated',
    cause: row.cause,
    closeID: 'close',
    frame: { encounter: { progress: '12 s left', enemiesLeft: 3, win: null } },
  });

  const outcome = pickFightOutcome(buildMockAvatar(), frame);

  expect(outcome).toStrictEqual({
    kind: row.kind,
    ending: '12 s left',
    nodeID: '0_0',
    activityID: 'map-holdout',
    xp: null,
    entryID: 'close',
    state: 'paid',
  });
});

test('it gives a win the words of its own kind of fight', () => {
  const frame = buildMockFrame({
    end: 'won',
    closeID: 'close',
    frame: {
      encounter: { progress: '0 s left', enemiesLeft: 3, win: 'You held out for 60 s' },
    },
  });

  expect(pickFightOutcome(buildMockAvatar(), frame)?.ending).toBe('You held out for 60 s');
});

test('it gives no outcome to a fight that goes on, or that the player left', () => {
  const avatar = buildMockAvatar();

  const outcomes = [buildMockFrame(), buildMockFrame({ end: 'won', closeID: null }), null].map(
    (shown) => pickFightOutcome(avatar, shown),
  );

  expect(outcomes).toStrictEqual([null, null, null]);
});
