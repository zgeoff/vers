import { expect, test } from 'bun:test';
import { VERIFY_SESSION_KEYS } from '../../lib/auth/verify-session-keys';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { withRequestContext } from '../../test-utils/with-request-context';
import { requireForceLogoutPending } from './require-force-logout-pending';

test('it resolves when a pending force-logout is present', async () => {
  const outcome = await withRequestContext(
    {
      cookies: {
        en_verification: {
          [VERIFY_SESSION_KEYS.loginLogout.email]: 'x@vers.test',
          [VERIFY_SESSION_KEYS.loginLogout.sessionID]: 'session-1',
        },
      },
    },
    () => requireForceLogoutPending(),
  );

  expect(outcome.value).toBeUndefined();
});

test('it redirects to login when there is no pending force-logout', async () => {
  const promise = withRequestContext({}, () => requireForceLogoutPending());

  await expect(promise).rejects.toMatchObject({ options: { href: '/login' } });
});

test('it redirects home for an already signed-in caller', async () => {
  const signedIn = await createSignedInUser();

  const promise = withRequestContext({ cookies: signedIn.cookies }, () =>
    requireForceLogoutPending(),
  );

  await expect(promise).rejects.toMatchObject({ options: { href: '/' } });
});
