import { expect, test } from 'bun:test';
import { createAppState } from './create-app-state';

function setupTest() {
  return createAppState({ trouble: null, signInID: null, hasUpdate: false });
}

test('it gives the state now, and again after a change', async () => {
  const state = setupTest();
  const items = state.watch();

  const first = await items.next();

  state.write({ trouble: 'failed' });

  const second = await items.next();

  expect([first.value, second.value]).toStrictEqual([
    { trouble: null, signInID: null, hasUpdate: false },
    { trouble: 'failed', signInID: null, hasUpdate: false },
  ]);
});

test('it gives the last state after changes that nobody waited for', async () => {
  const state = setupTest();
  const items = state.watch();

  await items.next();

  state.write({ signInID: 'first' });
  state.write({ signInID: 'second' });

  const next = await items.next();

  expect(next.value).toStrictEqual({ trouble: null, signInID: 'second', hasUpdate: false });
});

test('it ends with its signal', async () => {
  const state = setupTest();

  const leaving = new AbortController();

  const items = state.watch(leaving.signal);

  await items.next();

  const waiting = items.next();

  leaving.abort();

  const last = await waiting;

  expect(last.done).toBeTrue();
});
