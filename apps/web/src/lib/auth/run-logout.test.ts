import { expect, test } from 'bun:test';
import { withRequestContext } from '../../test-utils/with-request-context';
import { readAuthSession } from './read-auth-session';
import { runLogout } from './run-logout';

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
