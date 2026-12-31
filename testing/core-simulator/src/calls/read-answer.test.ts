import { expect, test } from 'bun:test';
import { createGameClient } from '@vers/device-http';
import { statNames } from '@vers/stats/names';
import { createClock } from '../create-clock';
import { LateCallError } from './late-call-error';
import { readAnswer } from './read-answer';

test('it tells a call that time ran out on from one that the game failed', async () => {
  const clock = createClock(0);
  const sent = Promise.withResolvers<void>();

  const late = readAnswer(
    {
      origin: 'http://127.0.0.1:1',
      clock,
      createToken: () => Promise.resolve('token'),
      send: () => {
        sent.resolve();

        return new Promise(() => {});
      },
    },
    (options) => createGameClient({ ...options, statNames }).listAvatars(),
  );

  await sent.promise;

  clock.jump(15_000);

  const failed = readAnswer(
    {
      origin: 'http://127.0.0.1:1',
      clock,
      createToken: () => Promise.resolve('token'),
      send: () => Promise.resolve(new Response(null, { status: 500 })),
    },
    (options) => createGameClient({ ...options, statNames }).listAvatars(),
  );

  await expect(late).rejects.toBeInstanceOf(LateCallError);
  await expect(failed).rejects.not.toBeInstanceOf(LateCallError);
});
