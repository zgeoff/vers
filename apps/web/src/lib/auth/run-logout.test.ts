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

test('it keeps the record of a taken-over session through the redirect to login', async () => {
  const outcome = await withRequestContext(
    { cookies: { en_session: { supersededSessionID: 'evicted-session' } } },
    async () => {
      await expect(runLogout({ redirectTo: '/login' })).rejects.toMatchObject({
        options: { href: '/login' },
      });

      return readAuthSession();
    },
  );

  expect(outcome.value).toStrictEqual({ supersededSessionID: 'evicted-session' });
});

test('it clears the record of a taken-over session on a deliberate sign-out', async () => {
  const outcome = await withRequestContext(
    { cookies: { en_session: { supersededSessionID: 'evicted-session' } } },
    async () => {
      await expect(runLogout({ deleteSession: true })).rejects.toMatchObject({
        options: { href: '/' },
      });

      return readAuthSession();
    },
  );

  expect(outcome.value).toStrictEqual({});
});

test('it redirects to a caller-supplied same-origin path', async () => {
  const promise = withRequestContext({}, () => runLogout({ redirectTo: '/goodbye' }));

  await expect(promise).rejects.toMatchObject({ options: { href: '/goodbye' } });
});

test('it falls back to the home page for an unsafe redirect target', async () => {
  const promise = withRequestContext({}, () => runLogout({ redirectTo: '//evil.example' }));

  await expect(promise).rejects.toMatchObject({ options: { href: '/' } });
});
