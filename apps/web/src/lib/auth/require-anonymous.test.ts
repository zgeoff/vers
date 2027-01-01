import { expect, test } from 'bun:test';
import * as db from '@vers/mock-services/db';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { withRequestContext } from '../../test-utils/with-request-context';
import { requireAnonymous } from './require-anonymous';

test('it resolves without redirecting for a signed-out caller', async () => {
  const outcome = await withRequestContext({}, () => requireAnonymous());

  expect(outcome.value).toBeUndefined();
});

test('it redirects home for an already signed-in caller', async () => {
  const signedIn = await createSignedInUser();

  const promise = withRequestContext({ cookies: signedIn.cookies }, () => requireAnonymous());

  await expect(promise).rejects.toMatchObject({ options: { href: '/' } });
});

test('it sends an already signed-in caller back to the game that they came from', async () => {
  const signedIn = await createSignedInUser();

  const promise = withRequestContext({ cookies: signedIn.cookies }, () =>
    requireAnonymous('/play/stash'),
  );

  await expect(promise).rejects.toMatchObject({
    options: { href: '/play/stash', reloadDocument: true },
  });
});

test('it lets a caller through whose session another device has ended', async () => {
  const signedIn = await createSignedInUser();

  db.sessionCollection.delete((query) => query.where({ id: signedIn.sessionID }));

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () => requireAnonymous());

  expect(outcome.value).toBeUndefined();
});
