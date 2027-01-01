import { expect, test } from 'bun:test';
import { readThroughRestart } from './read-through-restart';

test('it reads again after the service that ended is back', async () => {
  let isRunning = false;

  const read = () =>
    isRunning ? Promise.resolve('live') : Promise.reject(new Error('The service ended'));

  const recover = () => {
    isRunning = true;

    return Promise.resolve(true);
  };

  const answer = await readThroughRestart(read, recover);

  expect(answer).toBe('live');
});

test('it passes on a failure that no restart explains', async () => {
  const answer = readThroughRestart(
    () => Promise.reject(new Error('The game refused')),
    () => Promise.resolve(false),
  );

  await expect(answer).rejects.toThrow('The game refused');
});
