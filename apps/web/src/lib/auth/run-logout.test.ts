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

test('it keeps a superseded marker through the redirect to login, so the writer worker still hears it', async () => {
  const outcome = await withRequestContext(
    { cookies: { en_session: { supersededSessionID: 'evicted-session' } } },
    async () => {
      const promise = runLogout({ redirectTo: '/login' });

      await expect(promise).rejects.toMatchObject({ options: { href: '/login' } });

      return readAuthSession();
    },
  );

  expect(outcome.value).toStrictEqual({ supersededSessionID: 'evicted-session' });
});

test('it redirects to a caller-supplied same-origin path', async () => {
  const promise = withRequestContext({}, () => runLogout({ redirectTo: '/goodbye' }));

  await expect(promise).rejects.toMatchObject({ options: { href: '/goodbye' } });
});

test('it falls back to the home page for an unsafe redirect target', async () => {
  const promise = withRequestContext({}, () => runLogout({ redirectTo: '//evil.example' }));

  await expect(promise).rejects.toMatchObject({ options: { href: '/' } });
});
