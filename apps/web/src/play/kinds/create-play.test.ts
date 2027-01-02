import { expect, mock, test } from 'bun:test';
import type { PlayKind } from '@vers/game-client/game';
import { createStubStorage } from '../../test-utils/create-stub-storage';
import { createAvatarChoice } from '../create-avatar-choice';
import { createPlay } from './create-play';
import { createTrouble } from './create-trouble';
import { readPlayKind } from './read-play-kind';

function setupTest() {
  const local = createStubStorage();
  const session = createStubStorage();
  const openPage = mock((_: string) => {});

  const openKind = (kind: PlayKind) =>
    createPlay({
      kind,
      local,
      session,
      clock: { now: () => 1000 },
      canPlayOffline: true,
      localSave: null,
      trouble: { ...createTrouble(), retry: () => {} },
      openPage,
    });

  return { local, openPage, openKind };
}

test('it opens the map with an avatar of the other kind', () => {
  const ctx = setupTest();

  ctx.openKind('account').openOther('egret');

  const chosen = createAvatarChoice(ctx.local, 'offline').read();

  expect(ctx.openPage.mock.calls).toStrictEqual([['/play/explore']]);
  expect(readPlayKind(ctx.local)).toBe('offline');
  expect(chosen).toBe('egret');
});

test('it leads to the form while this browser knows no completely offline avatar', () => {
  const ctx = setupTest();

  ctx.openKind('account').openOther(null);

  expect(ctx.openPage.mock.calls).toStrictEqual([['/play/avatars/create']]);
});

// an account can have avatars that this browser never listed
test('it leads from the offline game to the list of an account', () => {
  const ctx = setupTest();

  ctx.openKind('offline').openOther(null);

  expect(ctx.openPage.mock.calls).toStrictEqual([['/play/avatars']]);
  expect(readPlayKind(ctx.local)).toBe('account');
});

test('it hands a filled form to the page of the other kind', () => {
  const ctx = setupTest();

  ctx.openKind('account').createOther({ name: 'Egret', way: 'offline' });

  const taken = ctx.openKind('offline').takeNewAvatar();

  expect(taken).toStrictEqual({ name: 'Egret', way: 'offline' });
  expect(readPlayKind(ctx.local)).toBe('offline');
  expect(ctx.openPage.mock.calls).toStrictEqual([['/play/avatars/create']]);
});

test('it shows each kind the avatars that the other one listed', () => {
  const ctx = setupTest();
  const egret = { avatarID: 'egret', name: 'Egret', way: 'self-found', level: 3 } as const;

  ctx.openKind('offline').writeKnown([egret]);

  expect(ctx.openKind('account').others).toStrictEqual([egret]);
  expect(ctx.openKind('offline').others).toStrictEqual([]);
});
