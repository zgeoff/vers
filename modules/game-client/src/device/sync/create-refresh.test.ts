import { expect, test } from 'bun:test';
import { createRefresh } from './create-refresh';

test('it reads once more, however many calls came while it read', async () => {
  const first = Promise.withResolvers<void>();
  let reads = 0;

  const refresh = createRefresh(() => {
    reads += 1;

    return reads === 1 ? first.promise : Promise.resolve();
  });

  const running = refresh();

  await refresh();
  await refresh();

  first.resolve();

  await running;

  expect(reads).toBe(2);
});

test('it reads again after a read that failed', async () => {
  let reads = 0;

  const refresh = createRefresh(() => {
    reads += 1;

    return reads === 1 ? Promise.reject(new Error('gone')) : Promise.resolve();
  });

  await expect(refresh()).rejects.toThrow('gone');

  await refresh();

  expect(reads).toBe(2);
});
