import { expect, test } from 'bun:test';
import type { PlayKind } from '@vers/game-client/game';
import { createStubStorage } from '../test-utils/create-stub-storage';
import { createAvatarChoice } from './create-avatar-choice';

function setupTest() {
  const storage = createStubStorage();

  return { openPage: (kind: PlayKind = 'account') => createAvatarChoice(storage, kind) };
}

test('it gives the next page the avatar that was chosen last', () => {
  const ctx = setupTest();

  ctx.openPage().write('karnak');

  expect(ctx.openPage().read()).toBe('karnak');
});

test('it gives the next page no avatar once none is chosen', () => {
  const ctx = setupTest();

  ctx.openPage().write('karnak');
  ctx.openPage().write(null);

  expect(ctx.openPage().read()).toBeNull();
});

test('it keeps the choice of each kind of play apart', () => {
  const ctx = setupTest();

  ctx.openPage('offline').write('egret');

  expect(ctx.openPage('account').read()).toBeNull();
  expect(ctx.openPage('offline').read()).toBe('egret');
});
