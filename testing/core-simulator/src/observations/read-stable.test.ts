import { expect, test } from 'bun:test';
import { InterruptedCallError } from '../calls/interrupted-call-error';
import { readStable } from './read-stable';

test('it retries a fenced call only after recovery', async () => {
  const failure = new InterruptedCallError('readRewards 503');

  let attempts = 0;

  const read = () =>
    ++attempts === 3 ? Promise.resolve(['goods-wrong']) : Promise.reject(failure);

  await expect(readStable(read, () => Promise.resolve(false))).rejects.toBe(failure);

  await expect(readStable(read, () => Promise.resolve(true))).resolves.toStrictEqual([
    'goods-wrong',
  ]);
});

test('it preserves an unrelated failure even with a restart pending', async () => {
  const failure = new Error('readRewards 503');

  let attempts = 0;
  const read = () => (++attempts === 1 ? Promise.reject(failure) : Promise.resolve([]));

  await expect(readStable(read, () => Promise.resolve(true))).rejects.toBe(failure);

  expect(attempts).toBe(1);
});

test('it fails after ten unstable observations', async () => {
  let attempts = 0;
  const read = () => (++attempts <= 10 ? Promise.resolve(null) : Promise.resolve([]));

  await expect(readStable(read, () => Promise.resolve(false))).rejects.toThrow(
    'No stable observation',
  );

  expect(attempts).toBe(10);
});
