import { expect, test } from 'bun:test';
import type { AppSession } from '@vers/accounts-contract';
import { createFakeClock, runClockUntil } from '@zgeoff/testing/clock';
import { swapCode } from './swap-code';

function setupTest() {
  const clock = createFakeClock();
  const answers: Array<() => Promise<Response>> = [];
  const session = { accountID: 'ada', sessionID: 'one', refreshToken: 'token', expiresAtMs: 5 };
  let calls = 0;

  const parts = {
    site: 'https://vers.test',
    clock,
    send: () => {
      calls += 1;

      const answer = answers.shift();

      return answer ? answer() : Promise.reject(new TypeError('refused'));
    },
  };

  // swaps the code while its waits pass on the clock
  const swap = async () => {
    const swapped: Array<AppSession | null> = [];

    const keepAnswer = async () => {
      const answer = await swapCode(parts, {
        code: 'code',
        redirectAddress: 'http://127.0.0.1:9/signed-in',
        verifier: 'secret',
      });

      swapped.push(answer);
    };

    await Promise.all([
      keepAnswer(),
      runClockUntil(clock, () => swapped.length > 0, { maxMs: 120_000 }),
    ]);

    return swapped[0];
  };

  return { clock, answers, session, swap, countCalls: () => calls };
}

test('it asks again when the answer was lost', async () => {
  const ctx = setupTest();

  ctx.answers.push(
    () => Promise.reject(new TypeError('the connection broke')),
    () => Promise.resolve(new Response(null, { status: 503 })),
    () => Promise.resolve(Response.json({ kind: 'session', session: ctx.session })),
  );

  const swapped = await ctx.swap();

  expect([swapped, ctx.countCalls()]).toStrictEqual([ctx.session, 3]);
});

test.each([
  ['refuses it', () => Promise.resolve(Response.json({ kind: 'refused' }))],
  ['cannot read it', () => Promise.resolve(new Response(null, { status: 400 }))],
])('it gives up at once when the site %s', async (_title, answer) => {
  const ctx = setupTest();

  ctx.answers.push(answer);

  const swapped = await ctx.swap();

  expect([swapped, ctx.countCalls()]).toStrictEqual([null, 1]);
});

test('it gives up once the code has run out', async () => {
  const ctx = setupTest();

  const swapped = await ctx.swap();

  expect([swapped, ctx.clock.now()]).toStrictEqual([null, 60_000]);
});
