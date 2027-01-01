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
    nodeID: '0_0',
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
    nodeID: '0_0',
    xp: null,
    entryID: 'close',
    state: row.state,
  });
});

test('it gives no outcome to a fight that goes on, or that the player left', () => {
  const avatar = buildMockAvatar();

  const outcomes = [buildMockFrame(), buildMockFrame({ end: 'won', closeID: null }), null].map(
    (shown) => pickFightOutcome(avatar, shown),
  );

  expect(outcomes).toStrictEqual([null, null, null]);
});
