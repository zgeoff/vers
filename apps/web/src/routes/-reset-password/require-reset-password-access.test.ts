import { expect, test } from 'bun:test';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { withRequestContext } from '../../test-utils/with-request-context';
import { requireResetPasswordAccess } from './require-reset-password-access';

test('it sends an already signed-in caller to the return address', async () => {
  const signedIn = await createSignedInUser();

  const promise = withRequestContext({ cookies: signedIn.cookies }, () =>
    requireResetPasswordAccess({ email: 'x@vers.test', redirect: '/play', token: 'a-token' }),
  );

  await expect(promise).rejects.toMatchObject({ options: { href: '/play' } });
});

test('it redirects to login when the email query param is missing', async () => {
  const promise = withRequestContext({}, () => requireResetPasswordAccess({ token: 'a-token' }));

  await expect(promise).rejects.toMatchObject({ options: { href: '/login' } });
});

test('it redirects to login when the token query param is missing', async () => {
  const promise = withRequestContext({}, () =>
    requireResetPasswordAccess({ email: 'x@vers.test' }),
  );

  await expect(promise).rejects.toMatchObject({ options: { href: '/login' } });
});

test('it keeps the return address when the token query param is missing', async () => {
  const promise = withRequestContext({}, () =>
    requireResetPasswordAccess({ email: 'x@vers.test', redirect: '/play' }),
  );

  await expect(promise).rejects.toMatchObject({ options: { href: '/login?redirect=%2Fplay' } });
});

test('it returns the email and reset token from the query params', async () => {
  const outcome = await withRequestContext({}, () =>
    requireResetPasswordAccess({ email: 'x@vers.test', token: 'a-token' }),
  );

  expect(outcome.value).toStrictEqual({ email: 'x@vers.test', resetToken: 'a-token' });
});
