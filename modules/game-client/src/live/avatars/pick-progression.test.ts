import { expect, test } from 'bun:test';
import { buildMockAvatar } from '../../test-utils/build-mock-avatar';
import { pickProgression } from './pick-progression';

// 72
test('it counts a fight that waits for its pay once', () => {
  const avatar = buildMockAvatar({
    play: { core: { shape: 2, xp: 45, playedMs: 0, openStage: null } },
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

  expect(pickProgression(avatar)).toStrictEqual({ level: 1, xp: 45 });
});

test('it starts a new avatar at no XP', () => {
  const avatar = buildMockAvatar({ play: { core: null } });

  expect(pickProgression(avatar)).toStrictEqual({ level: 1, xp: 0 });
});

test('it says nothing before this device has the rules that read the avatar', () => {
  const avatar = buildMockAvatar({ build: null });

  expect(pickProgression(avatar)).toBeNull();
});
