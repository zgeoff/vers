import { expect, test } from 'bun:test';
import { VERIFY_SESSION_KEYS } from '../../lib/auth/verify-session-keys';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { withRequestContext } from '../../test-utils/with-request-context';
import { requireOnboardingSession } from './require-onboarding-session';

test('it returns the pending onboarding email', async () => {
  const outcome = await withRequestContext(
    {
      cookies: { en_verification: { [VERIFY_SESSION_KEYS.onboarding.email]: 'pending@vers.test' } },
    },
    () => requireOnboardingSession(),
  );

  expect(outcome.value).toStrictEqual({ email: 'pending@vers.test' });
});

test('it redirects to signup with no reason when the session is missing', async () => {
  const promise = withRequestContext({}, () => requireOnboardingSession());

  await expect(promise).rejects.toMatchObject({ options: { href: '/signup' } });
});

test('it redirects to signup with the given reason when the session is missing', async () => {
  const promise = withRequestContext({}, () =>
    requireOnboardingSession({ missingSessionReason: 'verification-lapsed' }),
  );

  await expect(promise).rejects.toMatchObject({
    options: { href: '/signup?reason=verification-lapsed' },
  });
});

test('it hands the return address on to signup when the session is missing', async () => {
  const promise = withRequestContext({}, () =>
    requireOnboardingSession({ missingSessionReason: 'verification-lapsed', redirectTo: '/play' }),
  );

  await expect(promise).rejects.toMatchObject({
    options: { href: '/signup?reason=verification-lapsed&redirect=%2Fplay' },
  });
});

test('it sends a signed-in caller to the return address before reading the onboarding session', async () => {
  const signedIn = await createSignedInUser();

  const promise = withRequestContext(
    {
      cookies: {
        ...signedIn.cookies,
        en_verification: { [VERIFY_SESSION_KEYS.onboarding.email]: 'pending@vers.test' },
      },
    },
    () => requireOnboardingSession({ redirectTo: '/play' }),
  );

  await expect(promise).rejects.toMatchObject({ options: { href: '/play' } });
});
