import { expect, test } from 'bun:test';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { setActiveAvatar } from './set-active-avatar';
import { setEngagedNode } from './set-engaged-node';
import { setWatchedFrame } from './set-watched-frame';
import { usePlayStore } from './use-play-store';

test('it drops the fight that was shown, and keeps where it ended, when another avatar becomes the active one', () => {
  setActiveAvatar('one');

  setWatchedFrame(
    buildMockFrame({
      closeID: 'close',
      hits: [{ by: 'avatar-0', to: 'group-0-enemy-0', effect: null, lostMilli: 5000 }],
    }),
  );

  setEngagedNode('0_0');
  setActiveAvatar('two');

  expect(usePlayStore.getState()).toStrictEqual({
    activeAvatarID: 'two',
    choice: 'waiting',
    status: null,
    hasClosedStop: false,
    hasLeft: false,
    watched: null,
    ended: null,
    swings: new Map(),
    closedAt: new Map([['close', '0_0']]),
    hits: [],
    askedRun: null,
    rosterNews: null,
    engagedNodeID: null,
    signOut: null,
  });
});

test('it keeps the fight that is shown when the same avatar is set again', () => {
  const watched = buildMockFrame();

  setActiveAvatar('one');
  setWatchedFrame(watched);
  setActiveAvatar('one');

  expect(usePlayStore.getState().watched).toBe(watched);
});
