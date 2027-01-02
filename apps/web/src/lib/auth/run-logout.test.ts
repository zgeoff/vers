import { expect, test } from 'bun:test';
import { createTestAccessToken } from '@vers/mock-services';
import * as db from '@vers/mock-services/db';
import { HttpResponse, http } from 'msw';
import invariant from 'tiny-invariant';
import { network } from '../../mocks/network';
import { NEW_SIGN_IN_COOKIE } from '../../play/constants';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { withRequestContext } from '../../test-utils/with-request-context';
import { loadSessionActor } from '../rpc/load-session-actor';
import { SERVICE_URLS } from '../rpc/service-urls';
import { readAuthSession } from './read-auth-session';
import { runLogout } from './run-logout';
import { updateAuthSession } from './update-auth-session';

test('it clears the auth session cookie before redirecting home by default', async () => {
  const outcome = await withRequestContext(
    { cookies: { en_session: { accessToken: 'a', refreshToken: 'r', sessionID: 's' } } },
    async () => {
      const promise = runLogout();

      await expect(promise).rejects.toMatchObject({ options: { href: '/' } });

      return readAuthSession();
    },
  );

  expect(outcome.value).toStrictEqual({});
});

test('it forgets that the browser signed in, so the next game page stays offline', async () => {
  const outcome = await withRequestContext({ cookies: {} }, async () => {
    await updateAuthSession({ sessionID: 'new', userID: 'u' });

    await expect(runLogout()).rejects.toMatchObject({ options: { href: '/' } });
  });

  expect(outcome.cookies[NEW_SIGN_IN_COOKIE]).toBeUndefined();
});

test('it fails and keeps the player signed in when the session cannot be deleted', async () => {
  const signedIn = await createSignedInUser();

  network.use(
    http.post(`${SERVICE_URLS.accounts}/services/session/deleteSession`, () =>
      HttpResponse.error(),
    ),
  );

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, async () => {
    await expect(runLogout({ deleteSession: true })).rejects.toBeInstanceOf(Error);

    return readAuthSession();
  });

  expect(outcome.value).toStrictEqual(signedIn.cookies['en_session']!);
});

test('it signs out when the session is already gone', async () => {
  const signedIn = await createSignedInUser();

  db.sessionCollection.delete((query) => query.where({ id: signedIn.sessionID }));

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, async () => {
    await expect(runLogout({ deleteSession: true })).rejects.toMatchObject({
      options: { href: '/' },
    });

    return readAuthSession();
  });

  expect(outcome.value).toStrictEqual({});
});

test('it stays signed out when a call sent before the sign-out answers after it', async () => {
  const session = await db.sessionCollection.create({ refreshToken: 'refresh-1' });
  const staleAccessToken = await createTestAccessToken(session.userID, '-1s');

  const cookies = {
    en_session: {
      accessToken: staleAccessToken,
      refreshToken: 'refresh-1',
      sessionID: session.id,
      userID: session.userID,
    },
  };

  // its answer carries new tokens, and reaches the browser after the sign-out's answer
  const lateCall = await withRequestContext({ cookies }, () => loadSessionActor());

  invariant(lateCall.setCookies.has('en_session'));

  await withRequestContext({ cookies }, async () => {
    await expect(runLogout({ deleteSession: true })).rejects.toMatchObject({
      options: { href: '/' },
    });
  });

  const nextCall = await withRequestContext(
    { cookies: { en_session: lateCall.cookies['en_session']! } },
    () => loadSessionActor(),
  );

  expect(nextCall.value).toStrictEqual({ kind: 'signed-out' });
  expect(nextCall.cookies['en_session']).toBeUndefined();
});

test('it redirects to a caller-supplied same-origin path', async () => {
  const promise = withRequestContext({}, () => runLogout({ redirectTo: '/goodbye' }));

  await expect(promise).rejects.toMatchObject({ options: { href: '/goodbye' } });
});

test('it falls back to the home page for an unsafe redirect target', async () => {
  const promise = withRequestContext({}, () => runLogout({ redirectTo: '//evil.example' }));

  await expect(promise).rejects.toMatchObject({ options: { href: '/' } });
});
