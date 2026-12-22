import { expect, test } from 'bun:test';
import * as db from '@vers/mock-services/db';
import invariant from 'tiny-invariant';
import { HONEYPOT_FIELD_NAME } from '../../lib/auth/honeypot-field-names';
import { VERIFY_SESSION_KEYS } from '../../lib/auth/verify-session-keys';
import { buildFormData } from '../../test-utils/build-form-data';
import { withRequestContext } from '../../test-utils/with-request-context';
import { runLogin } from './run-login';

test('it redirects home for an already signed-in caller', async () => {
  const promise = withRequestContext({ cookies: { en_session: { sessionID: 'session-1' } } }, () =>
    runLogin(buildFormData({ email: 'x@vers.test', password: 'password123' })),
  );

  await expect(promise).rejects.toMatchObject({ options: { href: '/' } });
});

test('it rejects a submission with a filled-in honeypot field', async () => {
  const formData = buildFormData({ email: 'x@vers.test', password: 'password123' });

  formData.set(HONEYPOT_FIELD_NAME, 'filled in by a bot');

  const outcome = await withRequestContext({}, () => runLogin(formData));

  invariant(outcome.value instanceof Response, 'expected a Response');

  expect(outcome.value.status).toBe(400);
});

test('it reports field errors for an invalid email and a too-short password', async () => {
  const outcome = await withRequestContext({}, () =>
    runLogin(buildFormData({ email: 'not-an-email', password: 'short' })),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.error).toStrictEqual({
    email: ['Email is invalid'],
    password: ['Password must be 8+ characters'],
  });
});

test('it reports a single form-level error for an unknown email', async () => {
  const outcome = await withRequestContext({}, () =>
    runLogin(buildFormData({ email: 'unknown@vers.test', password: 'password123' })),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.error).toStrictEqual({ '': ['Invalid email or password'] });
});

test('it reports a single form-level error for the wrong password', async () => {
  await db.userCollection.create({
    email: 'wrong-password@vers.test',
    password: 'the-real-password',
  });

  const outcome = await withRequestContext({}, () =>
    runLogin(buildFormData({ email: 'wrong-password@vers.test', password: 'not-it-either' })),
  );

  invariant(!(outcome.value instanceof Response), 'expected a submission result');

  expect(outcome.value.error).toStrictEqual({ '': ['Invalid email or password'] });
});

test('it redirects to verify-otp and stores the pending session for a 2FA-enabled account', async () => {
  const user = await db.userCollection.create({
    email: 'two-factor@vers.test',
    password: 'password123',
  });

  await db.verificationCollection.create({ target: user.id, type: '2fa' });

  const outcome = await withRequestContext({}, async () => {
    const promise = runLogin(
      buildFormData({ email: 'two-factor@vers.test', password: 'password123' }),
    );

    // the outer cookie reads must observe the rejected call's session side effects settled
    await promise.catch(() => {});

    await expect(promise).rejects.toMatchObject({
      options: {
        href: `/verify-otp?${new URLSearchParams({ target: user.id, type: '2fa' }).toString()}`,
      },
    });
  });

  expect(outcome.cookies['en_verification']).toContainKey(VERIFY_SESSION_KEYS.login2FA.sessionID);

  expect(outcome.cookies['en_verification']).toContainEntry([
    VERIFY_SESSION_KEYS.login2FA.target,
    user.id,
  ]);
});

test('it redirects to force-logout and stores the pending session when another session is live', async () => {
  const user = await db.userCollection.create({
    email: 'force-logout@vers.test',
    password: 'password123',
  });

  await db.sessionCollection.create({ userID: user.id });

  const outcome = await withRequestContext({}, async () => {
    const promise = runLogin(
      buildFormData({ email: 'force-logout@vers.test', password: 'password123' }),
    );

    // the outer cookie read must observe the rejected call's session side effects settled
    await promise.catch(() => {});

    await expect(promise).rejects.toMatchObject({ options: { href: '/login/force-logout' } });
  });

  expect(outcome.cookies['en_verification']).toStrictEqual({
    [VERIFY_SESSION_KEYS.loginLogout.email]: 'force-logout@vers.test',
    [VERIFY_SESSION_KEYS.loginLogout.sessionID]: expect.toBeString(),
    [VERIFY_SESSION_KEYS.loginLogout.userID]: user.id,
  });
});

test('it stashes the redirect target alongside the pending force-logout session', async () => {
  const user = await db.userCollection.create({
    email: 'force-logout-redirect@vers.test',
    password: 'password123',
  });

  await db.sessionCollection.create({ userID: user.id });

  const outcome = await withRequestContext({}, async () => {
    const promise = runLogin(
      buildFormData({
        email: 'force-logout-redirect@vers.test',
        password: 'password123',
        redirectTo: '/nexus',
      }),
    );

    // the outer cookie read must observe the rejected call's session side effects settled
    await promise.catch(() => {});

    await expect(promise).rejects.toMatchObject({ options: { href: '/login/force-logout' } });
  });

  expect(outcome.cookies['en_verification']).toContainEntry([
    VERIFY_SESSION_KEYS.loginLogout.redirect,
    '/nexus',
  ]);
});

test('it signs a first-time caller in directly and clears their redirect target', async () => {
  await db.userCollection.create({ email: 'first-login@vers.test', password: 'password123' });

  const outcome = await withRequestContext({}, async () => {
    const promise = runLogin(
      buildFormData({
        email: 'first-login@vers.test',
        password: 'password123',
        redirectTo: '/nexus',
      }),
    );

    // the outer cookie read must observe the rejected call's session side effects settled
    await promise.catch(() => {});

    await expect(promise).rejects.toMatchObject({ options: { href: '/nexus' } });
  });

  expect(outcome.cookies['en_session']).toContainKeys(['accessToken', 'refreshToken', 'sessionID']);
});

test('it lands a caller with no redirect target on the avatar roster', async () => {
  await db.userCollection.create({ email: 'default-landing@vers.test', password: 'password123' });

  await withRequestContext({}, async () => {
    const promise = runLogin(
      buildFormData({ email: 'default-landing@vers.test', password: 'password123' }),
    );

    // nothing follows, but the callback must still settle the promise it constructs
    await promise.catch(() => {});

    await expect(promise).rejects.toMatchObject({ options: { href: '/respite' } });
  });
});
