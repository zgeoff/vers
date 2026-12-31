import { expect, test } from 'bun:test';
import { readSignedInAccount } from './read-signed-in-account';

test('it reads the account that the site has signed in', async () => {
  const answer = Response.json({ kind: 'token', token: 't', accountID: 'alice', expiresAtMs: 1 });

  const accountID = await readSignedInAccount(() => Promise.resolve(answer), 1000);

  expect(accountID).toBe('alice');
});

test('it reads no account when nobody is signed in', async () => {
  const answer = Response.json({ kind: 'signed-out' });

  const accountID = await readSignedInAccount(() => Promise.resolve(answer), 1000);

  expect(accountID).toBeNull();
});

test('it reads no account when the service is down', async () => {
  const answer = new Response(null, { status: 503 });

  const accountID = await readSignedInAccount(() => Promise.resolve(answer), 1000);

  expect(accountID).toBeNull();
});

test('it reads no account with no connection', async () => {
  const failure = new TypeError('Failed to fetch');

  const accountID = await readSignedInAccount(() => Promise.reject(failure), 1000);

  expect(accountID).toBeNull();
});

test('it stops waiting at the limit', async () => {
  const accountID = await readSignedInAccount(
    (_path, init) =>
      new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => {
          reject(new Error('aborted'));
        });
      }),
    1,
  );

  expect(accountID).toBeNull();
});
