import { expect, test } from 'bun:test';
import { createSignOutRequest } from './create-sign-out-request';

function setupTest() {
  const saved = new Map<string, string>();

  const openPage = () =>
    createSignOutRequest({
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

test('it tells the next page which account asked to sign out', () => {
  const ctx = setupTest();

  ctx.openPage().write('ada');

  expect(ctx.openPage().take()).toBe('ada');
});

test('it tells only one page', () => {
  const ctx = setupTest();

  ctx.openPage().write('ada');
  ctx.openPage().take();

  expect(ctx.openPage().take()).toBeNull();
});

test('it says that nobody asked when no page has', () => {
  const ctx = setupTest();

  expect(ctx.openPage().take()).toBeNull();
});
