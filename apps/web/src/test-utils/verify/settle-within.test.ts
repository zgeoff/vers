import { expect, test } from 'bun:test';
import { settleWithin } from './settle-within';

test('it settles at once when the work is refused', async () => {
  const refused = Promise.reject(new Error('No session with given id'));
  const startedAt = performance.now();

  await settleWithin(refused, 10_000);

  expect(performance.now() - startedAt).toBeLessThan(1000);
});

test('it settles after the timeout when the work never answers', async () => {
  const silent = Promise.withResolvers<never>().promise;
  const startedAt = performance.now();

  await settleWithin(silent, 20);

  expect(performance.now() - startedAt).toBeGreaterThanOrEqual(19);
});
