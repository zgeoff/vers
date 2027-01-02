import { expect, test } from 'bun:test';
import * as db from '@vers/mock-services/db';
import { HttpResponse, http } from 'msw';
import { network } from '../../mocks/network';
import { NEW_SIGN_IN_COOKIE } from '../../play/constants';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { withRequestContext } from '../../test-utils/with-request-context';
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

test('it records the session a sign-out deletes, and records nothing for a plain redirect', async () => {
  const cookie = { accessToken: 'a', refreshToken: 'r', sessionID: 's', userID: 'u' };

  const signOut = await withRequestContext({ cookies: { en_session: cookie } }, async () => {
    await expect(runLogout({ deleteSession: true })).rejects.toMatchObject({
      options: { href: '/' },
    });
  });

  const redirect = await withRequestContext({ cookies: { en_session: cookie } }, async () => {
    await expect(runLogout()).rejects.toMatchObject({ options: { href: '/' } });
  });

  expect(signOut.cookies['en_signed_out']).toStrictEqual({ sessionID: 's' });
  expect(redirect.cookies['en_signed_out']).toBeUndefined();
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
  expect(outcome.cookies['en_signed_out']).toBeUndefined();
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

test("it keeps a takeover's marker, so the worker still hears of the takeover after the logout", async () => {
  const marker = { supersededSessionID: 'session-taken-over' };

  const outcome = await withRequestContext({ cookies: { en_session: marker } }, async () => {
    await expect(runLogout()).rejects.toMatchObject({ options: { href: '/' } });

    return readAuthSession();
  });

  expect(outcome.value).toStrictEqual(marker);
});

test('it redirects to a caller-supplied same-origin path', async () => {
  const promise = withRequestContext({}, () => runLogout({ redirectTo: '/goodbye' }));

  await expect(promise).rejects.toMatchObject({ options: { href: '/goodbye' } });
});

test('it falls back to the home page for an unsafe redirect target', async () => {
  const promise = withRequestContext({}, () => runLogout({ redirectTo: '//evil.example' }));

  await expect(promise).rejects.toMatchObject({ options: { href: '/' } });
});
