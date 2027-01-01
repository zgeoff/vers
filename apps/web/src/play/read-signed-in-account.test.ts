import { expect, test } from 'bun:test';
import { readSignedInAccount } from './read-signed-in-account';

test('it reads the account that the site has signed in', async () => {
  const answer = Response.json({ kind: 'token', token: 't', accountID: 'alice', expiresAtMs: 1 });

  const site = await readSignedInAccount(() => Promise.resolve(answer), 1000);

  expect(site).toStrictEqual({ kind: 'signed-in', accountID: 'alice' });
});

test('it says that nobody is signed in', async () => {
  const answer = Response.json({ kind: 'signed-out' });

  const site = await readSignedInAccount(() => Promise.resolve(answer), 1000);

  expect(site).toStrictEqual({ kind: 'signed-out' });
});

test('it says that no answer came when the service is down', async () => {
  const answer = new Response(null, { status: 503 });

  const site = await readSignedInAccount(() => Promise.resolve(answer), 1000);

  expect(site).toStrictEqual({ kind: 'no-answer' });
});

test('it says that no answer came when a token answer holds an empty token', async () => {
  const answer = Response.json({ kind: 'token', token: '', accountID: 'alice', expiresAtMs: 1 });

  const site = await readSignedInAccount(() => Promise.resolve(answer), 1000);

  expect(site).toStrictEqual({ kind: 'no-answer' });
});

test('it says that no answer came with no connection', async () => {
  const failure = new TypeError('Failed to fetch');

  const site = await readSignedInAccount(() => Promise.reject(failure), 1000);

  expect(site).toStrictEqual({ kind: 'no-answer' });
});

test('it stops waiting at the limit', async () => {
  const site = await readSignedInAccount(
    (_path, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          reject(new Error('aborted'));
        });
      }),
    1,
  );

  expect(site).toStrictEqual({ kind: 'no-answer' });
});
