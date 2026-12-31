import { expect, onTestFinished, test } from 'bun:test';
import { createPageAddress } from './create-page-address';

function setupTest() {
  const before = globalThis.location.href;

  onTestFinished(() => {
    globalThis.history.replaceState(null, '', before);
  });

  globalThis.history.replaceState(null, '', '/play/explore');

  const address = createPageAddress('/play', globalThis.window);
  const seen: Array<string> = [];

  const unsubscribe = address.subscribe(() => {
    seen.push(address.read());
  });

  onTestFinished(unsubscribe);

  return { address, seen, unsubscribe };
}

test('it reads the path inside the prefix', () => {
  const ctx = setupTest();

  expect(ctx.address.read()).toBe('/explore');
});

test('it reads the prefix alone as the root', () => {
  const ctx = setupTest();

  globalThis.history.replaceState(null, '', '/play');

  expect(ctx.address.read()).toBe('/');
});

test('it opens a path under the prefix, and tells who listens', () => {
  const ctx = setupTest();

  ctx.address.open('/stash');

  expect({ path: globalThis.location.pathname, seen: ctx.seen }).toStrictEqual({
    path: '/play/stash',
    seen: ['/stash'],
  });
});

test('it replaces the path with no step back, and tells who listens', () => {
  const ctx = setupTest();
  const steps = globalThis.history.length;

  ctx.address.replace('/stash');

  expect({
    path: globalThis.location.pathname,
    seen: ctx.seen,
    added: globalThis.history.length - steps,
  }).toStrictEqual({ path: '/play/stash', seen: ['/stash'], added: 0 });
});

test('it adds no step back for the path that is open already', () => {
  const ctx = setupTest();
  const steps = globalThis.history.length;

  ctx.address.open('/explore');

  expect(globalThis.history.length).toBe(steps);
});

test('it tells who listens when the player goes back', () => {
  const ctx = setupTest();

  globalThis.dispatchEvent(new Event('popstate'));

  expect(ctx.seen).toStrictEqual(['/explore']);
});

test('it tells nobody who has stopped listening', () => {
  const ctx = setupTest();

  ctx.unsubscribe();
  ctx.address.open('/stash');

  expect(ctx.seen).toStrictEqual([]);
});
