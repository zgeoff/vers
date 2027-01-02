import { expect, test } from 'bun:test';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { buildMockFrame } from '../../test-utils/build-mock-frame';
import { pickProgression } from './pick-progression';

// 72
test('it counts a fight that waits for its pay once', () => {
  const avatar = buildMockAvatar({
    play: { core: { shape: 2, xp: 45, playedMs: 0, openStage: null, runBreak: null } },
    summary: {
      closes: [
        {
          entryID: 'close',
          historyID: 'history',
          position: 2,
          absenceID: null,
          xp: 45,
          kills: 9,
          seen: true,
          state: 'unsent',
        },
      ],
    },
  });

  expect(pickProgression(avatar, null)).toStrictEqual({ level: 1, xp: 45 });
});

test('it adds what the open fight has won so far', () => {
  const avatar = buildMockFightingAvatar({
    core: { xp: 40, openStage: { id: '0_0:0:1', activityID: 'map-fight' } },
  });

  const watched = buildMockFrame({
    stageID: '0_0:0:1',
    frame: { total: { xp: 5, drops: [], figures: [] } },
  });

  expect(pickProgression(avatar, watched)).toStrictEqual({ level: 1, xp: 45 });
});

test('it leaves out the last frame of a fight that the save has closed', () => {
  const avatar = buildMockFightingAvatar({
    core: { xp: 45, openStage: { id: '0_0:0:2', activityID: 'map-fight' } },
  });

  const watched = buildMockFrame({
    stageID: '0_0:0:1',
    end: 'won',
    frame: { total: { xp: 5, drops: [], figures: [] } },
  });

  expect(pickProgression(avatar, watched)).toStrictEqual({ level: 1, xp: 45 });
});

test('it starts a new avatar at no XP', () => {
  const avatar = buildMockAvatar({ play: { core: null } });

  expect(pickProgression(avatar, null)).toStrictEqual({ level: 1, xp: 0 });
});

test('it says nothing before this device has the rules that read the avatar', () => {
  const avatar = buildMockAvatar({ build: null });

  expect(pickProgression(avatar, null)).toBeNull();
});
