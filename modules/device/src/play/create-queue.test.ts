import { expect, test } from 'bun:test';
import { createQueue } from './create-queue';

test('it runs a task only once the one before it has ended', async () => {
  const queue = createQueue();
  const first = Promise.withResolvers<void>();
  const ran: Array<string> = [];

  const running = queue.enqueue(async () => {
    await first.promise;

    ran.push('first');
  });

  const next = queue.enqueue(() => {
    ran.push('second');

    return Promise.resolve();
  });

  first.resolve();

  await Promise.all([running, next]);

  expect(ran).toStrictEqual(['first', 'second']);
});

test('it goes on after a task that failed', async () => {
  const queue = createQueue();
  const failing = queue.enqueue(() => Promise.reject(new Error('The disk is full')));
  const next = queue.enqueue(() => Promise.resolve('played'));

  const results = await Promise.allSettled([failing, next]);

  expect(results).toStrictEqual([
    { status: 'rejected', reason: new Error('The disk is full') },
    { status: 'fulfilled', value: 'played' },
  ]);
});
