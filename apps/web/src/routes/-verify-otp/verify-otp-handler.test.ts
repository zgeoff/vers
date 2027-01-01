import { expect, mock, test } from 'bun:test';
import { ORPCError } from '@orpc/client';
import { accountsContract } from '@vers/accounts-contract';
import { buildContractMock } from '@vers/client-test-utils/orpc';
import * as db from '@vers/mock-services/db';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { HONEYPOT_FIELD_NAME } from '../../lib/auth/honeypot-field-names';
import { VERIFY_SESSION_KEYS } from '../../lib/auth/verify-session-keys';
import { SERVICE_URLS } from '../../lib/rpc/service-urls';
import { network } from '../../mocks/network';
import { buildFormData } from '../../test-utils/build-form-data';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { withRequestContext } from '../../test-utils/with-request-context';
import { verifyOTPHandler } from './verify-otp-handler';

test('it rejects a submission with a filled-in honeypot field', async () => {
  const formData = buildFormData({ code: '123456', target: 'x', type: 'onboarding' });

  formData.set(HONEYPOT_FIELD_NAME, 'filled in by a bot');

  const outcome = await withRequestContext({}, () => verifyOTPHandler(formData));

  invariant(outcome.value instanceof Response, 'expected a Response');

  expect(outcome.value.status).toBe(400);
});

test('it reports a form error for a code with the wrong length', async () => {
  const outcome = await withRequestContext({}, () =>
    verifyOTPHandler(buildFormData({ code: '123', target: 'x', type: 'onboarding' })),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.error).toStrictEqual({ '': ['Invalid code'] });
});

test('it reports a form error for a code that fails verification', async () => {
  await db.verificationCollection.create({
    code: '654321',
    target: 'verify-otp-wrong-code@vers.test',
    type: 'onboarding',
  });

  const outcome = await withRequestContext({}, () =>
    verifyOTPHandler(
      buildFormData({
        code: '111111',
        target: 'verify-otp-wrong-code@vers.test',
        type: 'onboarding',
      }),
    ),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.error).toStrictEqual({ '': ['Invalid or expired code'] });
});

test('it throws when the code check fails to run, rather than reporting the code as wrong', async () => {
  const signedIn = await createSignedInUser();

  const mockVerification = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: () => ({ actingUserID: null }),
  }).verification;

  network.use(
    mockVerification.verifyCode.handler(() => {
      throw new Error('the accounts service is unreachable');
    }),
  );

  const promise = withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyOTPHandler(
      buildFormData({ code: '123456', target: 'wren@vers.test', type: 'change-email' }),
    ),
  );

  await expect(promise).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
});

test('it records the verified email and redirects to onboarding', async () => {
  await db.verificationCollection.create({
    code: '222222',
    target: 'verify-otp-onboarding@vers.test',
    type: 'onboarding',
  });

  const outcome = await withRequestContext({}, async () => {
    const promise = verifyOTPHandler(
      buildFormData({
        code: '222222',
        target: 'verify-otp-onboarding@vers.test',
        type: 'onboarding',
      }),
    );

    await expect(promise).rejects.toMatchObject({ options: { href: '/onboarding' } });
  });

  expect(outcome.cookies['en_verification']).toStrictEqual({
    [VERIFY_SESSION_KEYS.onboarding.email]: 'verify-otp-onboarding@vers.test',
  });
});

test('it hands the return address on to onboarding', async () => {
  await db.verificationCollection.create({
    code: '222223',
    target: 'verify-otp-play@vers.test',
    type: 'onboarding',
  });

  const promise = withRequestContext({}, () =>
    verifyOTPHandler(
      buildFormData({
        code: '222223',
        redirect: '/play',
        target: 'verify-otp-play@vers.test',
        type: 'onboarding',
      }),
    ),
  );

  await expect(promise).rejects.toMatchObject({
    options: { href: '/onboarding?redirect=%2Fplay' },
  });
});

test('it keeps the return address when a 2FA verify has no pending session', async () => {
  const promise = withRequestContext({}, () =>
    verifyOTPHandler(
      buildFormData({
        code: '333333',
        redirect: '/play',
        target: 'user_no_pending_session',
        type: '2fa',
      }),
    ),
  );

  await expect(promise).rejects.toMatchObject({ options: { href: '/login?redirect=%2Fplay' } });
});

test('it bounces back to login when a 2FA verify has no pending session', async () => {
  await db.verificationCollection.create({
    code: '333333',
    target: 'user_no_pending_session',
    type: '2fa',
  });

  const promise = withRequestContext({}, () =>
    verifyOTPHandler(
      buildFormData({
        code: '333333',
        target: 'user_no_pending_session',
        type: '2fa',
      }),
    ),
  );

  await expect(promise).rejects.toMatchObject({ options: { href: '/login' } });
});

test('it completes a pending 2FA login and clears the redirect target', async () => {
  const user = await db.userCollection.create({});

  await db.verificationCollection.create({ code: '444444', target: user.id, type: '2fa' });

  const pendingSession = await db.sessionCollection.create({ userID: user.id, verified: false });

  const outcome = await withRequestContext(
    {
      cookies: {
        en_verification: {
          [VERIFY_SESSION_KEYS.login2FA.sessionID]: pendingSession.id,
          [VERIFY_SESSION_KEYS.login2FA.target]: user.id,
        },
      },
    },
    async () => {
      const promise = verifyOTPHandler(
        buildFormData({
          code: '444444',
          redirect: '/nexus',
          target: user.id,
          type: '2fa',
        }),
      );

      await expect(promise).rejects.toMatchObject({ options: { href: '/nexus' } });
    },
  );

  expect(outcome.cookies['en_session']).toContainKeys(['accessToken', 'refreshToken', 'sessionID']);
  expect(outcome.cookies['en_verification']).toStrictEqual({});
});

test('it settles the pending session read before it fails on a user read refusal', async () => {
  const user = await db.userCollection.create({});

  await db.verificationCollection.create({ code: '888888', target: user.id, type: '2fa' });

  const pendingSession = await db.sessionCollection.create({ userID: user.id, verified: false });

  const mockUser = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: () => ({ actingUserID: null }),
  }).user;

  const mockSession = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: () => ({ actingUserID: user.id }),
  }).session;

  const answered: Array<string> = [];

  network.use(
    mockUser.getUser.handler(() => {
      answered.push('user');
      throw new ORPCError('BAD_REQUEST');
    }),
    mockSession.getSession.handler(async () => {
      await waitFor(() => {
        invariant(answered.includes('user'));
      });

      answered.push('session');

      return null;
    }),
  );

  const promise = withRequestContext(
    {
      cookies: {
        en_verification: {
          [VERIFY_SESSION_KEYS.login2FA.sessionID]: pendingSession.id,
          [VERIFY_SESSION_KEYS.login2FA.target]: user.id,
        },
      },
    },
    () => verifyOTPHandler(buildFormData({ code: '888888', target: user.id, type: '2fa' })),
  );

  await expect(promise).rejects.toMatchObject({ code: 'BAD_REQUEST' });

  expect(answered).toStrictEqual(['user', 'session']);
});

test('it fails with the first refusal when both pending 2FA reads are refused', async () => {
  const user = await db.userCollection.create({});

  await db.verificationCollection.create({ code: '999999', target: user.id, type: '2fa' });

  const pendingSession = await db.sessionCollection.create({ userID: user.id, verified: false });

  const mockUser = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: () => ({ actingUserID: null }),
  }).user;

  const mockSession = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: () => ({ actingUserID: user.id }),
  }).session;

  const answered: Array<string> = [];

  network.use(
    mockUser.getUser.handler(async () => {
      await waitFor(() => {
        invariant(answered.includes('session'));
      });

      throw new ORPCError('FORBIDDEN');
    }),
    mockSession.getSession.handler(() => {
      answered.push('session');
      throw new ORPCError('BAD_REQUEST');
    }),
  );

  const promise = withRequestContext(
    {
      cookies: {
        en_verification: {
          [VERIFY_SESSION_KEYS.login2FA.sessionID]: pendingSession.id,
          [VERIFY_SESSION_KEYS.login2FA.target]: user.id,
        },
      },
    },
    () => verifyOTPHandler(buildFormData({ code: '999999', target: user.id, type: '2fa' })),
  );

  await expect(promise).rejects.toMatchObject({ code: 'BAD_REQUEST' });
});

test('it rejects a 2FA login carrying a target other than the pending session owner', async () => {
  const victim = await db.userCollection.create({});
  const attacker = await db.userCollection.create({});

  await db.verificationCollection.create({ code: '777777', target: attacker.id, type: '2fa' });

  const victimSession = await db.sessionCollection.create({ userID: victim.id, verified: false });

  const outcome = await withRequestContext(
    {
      cookies: {
        en_verification: {
          [VERIFY_SESSION_KEYS.login2FA.sessionID]: victimSession.id,
          [VERIFY_SESSION_KEYS.login2FA.target]: victim.id,
        },
      },
    },
    () => verifyOTPHandler(buildFormData({ code: '777777', target: attacker.id, type: '2fa' })),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.error).toStrictEqual({ '': ['Invalid or expired code'] });
});

test('it answers a 2fa-setup submission as an invalid code and runs no code check', async () => {
  const mockVerification = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: () => ({ actingUserID: null }),
  }).verification;

  const onVerifyCode = mock(() => {});

  network.use(
    mockVerification.verifyCode.handler((opts) => {
      onVerifyCode();
      throw opts.errors.INVALID_CODE({ data: {} });
    }),
  );

  const outcome = await withRequestContext({}, () =>
    verifyOTPHandler(
      buildFormData({ code: '555555', target: 'user_2fa_setup', type: '2fa-setup' }),
    ),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.error).toStrictEqual({ '': ['Invalid code'] });
  expect(onVerifyCode).not.toHaveBeenCalled();
});

test('it sends a signed-out caller to login on a change-email submission and keeps the code', async () => {
  await db.verificationCollection.create({
    code: '888888',
    target: 'verify-otp-signed-out@vers.test',
    type: 'change-email',
  });

  const promise = withRequestContext({}, () =>
    verifyOTPHandler(
      buildFormData({
        code: '888888',
        target: 'verify-otp-signed-out@vers.test',
        type: 'change-email',
      }),
    ),
  );

  await expect(promise).rejects.toMatchObject({ options: { href: '/login?redirect=%2F' } });

  expect(
    db.verificationCollection.findFirst((query) =>
      query.where({ target: 'verify-otp-signed-out@vers.test' }),
    ),
  ).toMatchObject({ type: 'change-email' });
});

test('it applies a confirmed email change for the signed-in caller', async () => {
  const signedIn = await createSignedInUser({ email: 'verify-otp-change-email-old@vers.test' });

  await db.verificationCollection.create({
    code: '666666',
    target: 'verify-otp-change-email-new@vers.test',
    type: 'change-email',
  });

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyOTPHandler(
      buildFormData({
        code: '666666',
        target: 'verify-otp-change-email-new@vers.test',
        type: 'change-email',
      }),
    ),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.status).toBe('success');

  const updated = db.userCollection.findFirst((query) => query.where({ id: signedIn.userID }));

  expect(updated?.email).toBe('verify-otp-change-email-new@vers.test');

  const notificationEmail = db.sentEmailCollection.findFirst((query) =>
    query.where({ template: 'send-change-email-notification' }),
  );

  expect(notificationEmail?.payload).toStrictEqual({ to: 'verify-otp-change-email-old@vers.test' });
});
