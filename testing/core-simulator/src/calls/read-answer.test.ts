import { expect, test } from 'bun:test';
import { createGameClient } from '@vers/device-http';
import { statNames } from '@vers/stats/names';
import { createClock } from '../create-clock';
import { LateCallError } from './late-call-error';
import { readAnswer } from './read-answer';

function setupTest() {
  const clock = createClock(0);
  const sent = Promise.withResolvers<void>();
  const reply = Promise.withResolvers<Response>();

  const answer = readAnswer(
    {
      origin: 'http://127.0.0.1:1',
      clock,
      createToken: () => Promise.resolve('token'),
      send: () => {
        sent.resolve();

        return reply.promise;
      },
    },
    (options) => createGameClient({ ...options, statNames }).listAvatars(),
  );

  return { clock, sent: sent.promise, reply, answer };
}

test('it throws a late call as one', async () => {
  const ctx = setupTest();

  await ctx.sent;

  ctx.clock.jump(15_000);

  await expect(ctx.answer).rejects.toBeInstanceOf(LateCallError);
});

test('it never calls a failed call late, even when time runs out as the failure arrives', async () => {
  const ctx = setupTest();

  await ctx.sent;

  ctx.reply.resolve(new Response(null, { status: 500 }));

  // the failure has arrived, and the client's timer still runs
  await Promise.resolve();
  await Promise.resolve();

  ctx.clock.jump(15_000);

  await expect(ctx.answer).rejects.not.toBeInstanceOf(LateCallError);
});
