import { expect, test } from 'bun:test';
import { createAvatarChoice } from './create-avatar-choice';

function setupTest() {
  const saved = new Map<string, string>();

  const openPage = () =>
    createAvatarChoice({
      getItem: (key) => saved.get(key) ?? null,
      removeItem: (key) => {
        saved.delete(key);
      },
      setItem: (key, value) => {
        saved.set(key, value);
      },
    });

  return { openPage };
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
