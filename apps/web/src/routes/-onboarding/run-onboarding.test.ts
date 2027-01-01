import { expect, test } from 'bun:test';
import { accountsContract } from '@vers/accounts-contract';
import { buildContractMock } from '@vers/client-test-utils/orpc';
import * as db from '@vers/mock-services/db';
import { http } from 'msw';
import invariant from 'tiny-invariant';
import { HONEYPOT_FIELD_NAME } from '../../lib/auth/honeypot-field-names';
import { VERIFY_SESSION_KEYS } from '../../lib/auth/verify-session-keys';
import { SERVICE_URLS } from '../../lib/rpc/service-urls';
import { network } from '../../mocks/network';
import { buildFormData } from '../../test-utils/build-form-data';
import { withRequestContext } from '../../test-utils/with-request-context';
import { runOnboarding } from './run-onboarding';

test('it redirects to signup with the lapse reason when there is no pending onboarding session', async () => {
  const promise = withRequestContext({}, () =>
    runOnboarding(
      buildFormData({
        agreeToTerms: 'on',
        confirmPassword: 'password123',
        name: 'John Smith',
        password: 'password123',
        username: 'john_smith13',
      }),
    ),
  );

  await expect(promise).rejects.toMatchObject({
    options: { href: '/signup?reason=verification-lapsed' },
  });
});

test('it rejects a submission with a filled-in honeypot field', async () => {
  const formData = buildFormData({
    agreeToTerms: 'on',
    confirmPassword: 'password123',
    name: 'John Smith',
    password: 'password123',
    username: 'john_smith13',
  });

  formData.set(HONEYPOT_FIELD_NAME, 'filled in by a bot');

  const outcome = await withRequestContext(
    {
      cookies: {
        en_verification: { [VERIFY_SESSION_KEYS.onboarding.email]: 'onboard-honeypot@vers.test' },
      },
    },
    () => runOnboarding(formData),
  );

  invariant(outcome.value instanceof Response, 'expected a Response');

  expect(outcome.value.status).toBe(400);
});

test('it reports field errors for a mismatched password confirmation', async () => {
  const outcome = await withRequestContext(
    {
      cookies: {
        en_verification: { [VERIFY_SESSION_KEYS.onboarding.email]: 'onboard-mismatch@vers.test' },
      },
    },
    () =>
      runOnboarding(
        buildFormData({
          agreeToTerms: 'on',
          confirmPassword: 'not-the-same-password',
          name: 'John Smith',
          password: 'password123',
          username: 'john_smith13',
        }),
      ),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.error).toStrictEqual({ confirmPassword: ['The passwords must match'] });
});

test('it reports a field error for a username already in use', async () => {
  await db.userCollection.create({ username: 'john_smith13' });

  const outcome = await withRequestContext(
    {
      cookies: {
        en_verification: {
          [VERIFY_SESSION_KEYS.onboarding.email]: 'onboard-username-taken@vers.test',
        },
      },
    },
    () =>
      runOnboarding(
        buildFormData({
          agreeToTerms: 'on',
          confirmPassword: 'password123',
          name: 'John Smith',
          password: 'password123',
          username: 'john_smith13',
        }),
      ),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.error).toStrictEqual({
    username: ['A user with that username already exists'],
  });
});

test('it reports a generic form-level error when account creation fails', async () => {
  const mockUser = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: () => ({ actingUserID: null }),
  }).user;

  network.use(
    mockUser.createUser.handler(() => {
      throw new Error('the accounts service is unreachable');
    }),
  );

  const outcome = await withRequestContext(
    {
      cookies: {
        en_verification: { [VERIFY_SESSION_KEYS.onboarding.email]: 'onboard-failure@vers.test' },
      },
    },
    () =>
      runOnboarding(
        buildFormData({
          agreeToTerms: 'on',
          confirmPassword: 'password123',
          name: 'John Smith',
          password: 'password123',
          username: 'onboard_failure_user',
        }),
      ),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.error).toStrictEqual({ '': ['Something went wrong. Please try again.'] });
});

test('it creates the account, signs the caller in, and clears the onboarding session', async () => {
  const outcome = await withRequestContext(
    {
      cookies: {
        en_verification: { [VERIFY_SESSION_KEYS.onboarding.email]: 'onboard-success@vers.test' },
      },
    },
    async () => {
      const promise = runOnboarding(
        buildFormData({
          agreeToTerms: 'on',
          confirmPassword: 'password123',
          name: 'John Smith',
          password: 'password123',
          username: 'onboard_success_user',
        }),
      );

      await expect(promise).rejects.toMatchObject({
        options: { href: '/play', reloadDocument: true },
      });
    },
  );

  expect(outcome.cookies['en_session']).toContainKeys(['accessToken', 'refreshToken', 'sessionID']);
  expect(outcome.cookies['en_verification']).toStrictEqual({});

  const created = db.userCollection.findFirst((query) =>
    query.where({ email: 'onboard-success@vers.test' }),
  );

  expect(created?.username).toBe('onboard_success_user');
});

test('it ends at the game when the sign-up began there', async () => {
  const promise = withRequestContext(
    {
      cookies: {
        en_verification: { [VERIFY_SESSION_KEYS.onboarding.email]: 'onboard-play@vers.test' },
      },
    },
    () =>
      runOnboarding(
        buildFormData({
          agreeToTerms: 'on',
          confirmPassword: 'password123',
          name: 'John Smith',
          password: 'password123',
          redirectTo: '/play',
          username: 'onboard_play_user',
        }),
      ),
  );

  await expect(promise).rejects.toMatchObject({ options: { href: '/play', reloadDocument: true } });
});

test('it signs in an already-created account when the retry carries its password', async () => {
  await db.userCollection.create({ email: 'onboard-retry@vers.test', password: 'password123' });

  const outcome = await withRequestContext(
    {
      cookies: {
        en_verification: { [VERIFY_SESSION_KEYS.onboarding.email]: 'onboard-retry@vers.test' },
      },
    },
    async () => {
      const promise = runOnboarding(
        buildFormData({
          agreeToTerms: 'on',
          confirmPassword: 'password123',
          name: 'John Smith',
          password: 'password123',
          username: 'onboard_retry_user',
        }),
      );

      await expect(promise).rejects.toMatchObject({
        options: { href: '/play', reloadDocument: true },
      });
    },
  );

  expect(outcome.cookies['en_session']).toContainKeys(['accessToken', 'refreshToken', 'sessionID']);
  expect(outcome.cookies['en_verification']).toStrictEqual({});

  const rows = db.userCollection.findMany((query) =>
    query.where({ email: 'onboard-retry@vers.test' }),
  );

  expect(rows).toHaveLength(1);
});

test('it refuses the old password when a reset lands before the session is created', async () => {
  const user = await db.userCollection.create({
    email: 'onboard-reset@vers.test',
    password: 'password123',
  });

  // a handler that returns nothing hands the request on to the mock service
  network.use(
    http.post(`${SERVICE_URLS.accounts}/services/session/createSession`, async () => {
      await db.userCollection.update(user, {
        data(record) {
          record.password = 'new-password';
          record.passwordVersion += 1;
        },
      });
    }),
  );

  const outcome = await withRequestContext(
    {
      cookies: {
        en_verification: { [VERIFY_SESSION_KEYS.onboarding.email]: 'onboard-reset@vers.test' },
      },
    },
    () =>
      runOnboarding(
        buildFormData({
          agreeToTerms: 'on',
          confirmPassword: 'password123',
          name: 'John Smith',
          password: 'password123',
          username: 'onboard_reset_user',
        }),
      ),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.error).toStrictEqual({
    '': [
      'An account with this email already exists. Enter its password to sign in, or log in instead.',
    ],
  });

  expect(outcome.cookies['en_session']).toBeUndefined();
});

test('it tells the player the account exists when the retry carries a different password', async () => {
  await db.userCollection.create({
    email: 'onboard-retry-mismatch@vers.test',
    password: 'the-original-password',
  });

  const outcome = await withRequestContext(
    {
      cookies: {
        en_verification: {
          [VERIFY_SESSION_KEYS.onboarding.email]: 'onboard-retry-mismatch@vers.test',
        },
      },
    },
    () =>
      runOnboarding(
        buildFormData({
          agreeToTerms: 'on',
          confirmPassword: 'password123',
          name: 'John Smith',
          password: 'password123',
          username: 'onboard_mismatch',
        }),
      ),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.error).toStrictEqual({
    '': [
      'An account with this email already exists. Enter its password to sign in, or log in instead.',
    ],
  });

  expect(outcome.cookies['en_verification']).toStrictEqual({
    [VERIFY_SESSION_KEYS.onboarding.email]: 'onboard-retry-mismatch@vers.test',
  });
});
