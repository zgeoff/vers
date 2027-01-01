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

test('it tells the next page that a sign-out was asked for', () => {
  const ctx = setupTest();

  ctx.openPage().write();

  expect(ctx.openPage().take()).toBeTrue();
});

test('it tells only one page', () => {
  const ctx = setupTest();

  ctx.openPage().write();
  ctx.openPage().take();

  expect(ctx.openPage().take()).toBeFalse();
});

test('it says that nobody asked when no page has', () => {
  const ctx = setupTest();

  expect(ctx.openPage().take()).toBeFalse();
});
