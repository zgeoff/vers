import { expect, test } from 'bun:test';
import { createIdleEmailQueue } from './create-idle-email-queue';

test('it starts and stops without a database', async () => {
  const queue = createIdleEmailQueue();

  await queue.start();

  await expect(queue.stop()).toResolve();
});

test('it refuses a send', async () => {
  const queue = createIdleEmailQueue();

  await queue.start();

  await expect(
    queue.send('send-change-email-notification', { to: 'player@example.com' }),
  ).rejects.toThrow();
});
