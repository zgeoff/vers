import { expect, mock, test } from 'bun:test';
import { sendSignOut } from './send-sign-out';

test('it ends the session of the account that signed out', async () => {
  const send = mock((_path: string, _init: RequestInit) =>
    Promise.resolve(new Response(null, { status: 204 })),
  );

  const hasEnded = await sendSignOut(send, 'ada');

  expect(hasEnded).toBeTrue();

  expect(send.mock.calls).toStrictEqual([
    [
      '/api/sign-out',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"accountID":"ada"}',
        signal: expect.any(AbortSignal),
      },
    ],
  ]);
});

test('it says that the session goes on when the server fails', async () => {
  const answer = new Response(null, { status: 500 });

  const hasEnded = await sendSignOut(() => Promise.resolve(answer), 'ada');

  expect(hasEnded).toBeFalse();
});

test('it says that the session goes on with no connection', async () => {
  const failure = new TypeError('Failed to fetch');

  const hasEnded = await sendSignOut(() => Promise.reject(failure), 'ada');

  expect(hasEnded).toBeFalse();
});
