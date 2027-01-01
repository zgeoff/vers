import { expect, test } from 'bun:test';
import * as db from '@vers/mock-services/db';
import { http } from 'msw';
import { SERVICE_URLS } from '../../lib/rpc/service-urls';
import { network } from '../../mocks/network';
import { buildFormData } from '../../test-utils/build-form-data';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { withRequestContext } from '../../test-utils/with-request-context';
import { runChangePassword } from './run-change-password';

test('it reports a field error when the new passwords do not match', async () => {
  const signedIn = await createSignedInUser({ password: 'original-password' });

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    runChangePassword(
      buildFormData({
        confirmPassword: 'different',
        currentPassword: 'original-password',
        password: 'new-password123',
      }),
    ),
  );

  expect(outcome.value).toStrictEqual({
    fieldErrors: { confirmPassword: 'The passwords must match' },
    status: 'invalid-fields',
  });
});

test('it reports invalid credentials for the wrong current password', async () => {
  const signedIn = await createSignedInUser({ password: 'original-password' });

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    runChangePassword(
      buildFormData({
        confirmPassword: 'new-password123',
        currentPassword: 'not-the-real-password',
        password: 'new-password123',
      }),
    ),
  );

  expect(outcome.value).toStrictEqual({
    formError: 'Current password is incorrect',
    status: 'invalid-credentials',
  });
});

test('it reports invalid credentials for the wrong current password before gating on step-up', async () => {
  const signedIn = await createSignedInUser();

  await db.verificationCollection.create({ target: signedIn.userID, type: '2fa' });

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    runChangePassword(
      buildFormData({
        confirmPassword: 'new-password123',
        currentPassword: 'not-the-real-password',
        password: 'new-password123',
      }),
    ),
  );

  expect(outcome.value).toStrictEqual({
    formError: 'Current password is incorrect',
    status: 'invalid-credentials',
  });

  expect(
    db.pendingTransactionCollection.findFirst((query) => query.where({ target: signedIn.userID })),
  ).toBeUndefined();
});

test('it changes the password and redirects to settings for a caller with no 2FA', async () => {
  const signedIn = await createSignedInUser({ password: 'original-password' });

  const promise = withRequestContext({ cookies: signedIn.cookies }, () =>
    runChangePassword(
      buildFormData({
        confirmPassword: 'new-password123',
        currentPassword: 'original-password',
        password: 'new-password123',
      }),
    ),
  );

  await expect(promise).rejects.toMatchObject({ options: { to: '/account' } });

  expect(
    db.userCollection.findFirst((query) => query.where({ id: signedIn.userID })),
  ).toMatchObject({
    password: 'new-password123',
  });
});

test("it signs out the player's other devices and keeps the caller signed in", async () => {
  const signedIn = await createSignedInUser({ password: 'original-password' });

  await db.sessionCollection.create({ userID: signedIn.userID });

  const promise = withRequestContext({ cookies: signedIn.cookies }, () =>
    runChangePassword(
      buildFormData({
        confirmPassword: 'new-password123',
        currentPassword: 'original-password',
        password: 'new-password123',
      }),
    ),
  );

  await expect(promise).rejects.toMatchObject({ options: { to: '/account' } });

  const sessions = db.sessionCollection.findMany((query) =>
    query.where({ userID: signedIn.userID }),
  );

  expect(sessions.map((session) => session.id)).toStrictEqual([signedIn.sessionID]);
});

test('it keeps a password that was reset after the current one was checked', async () => {
  const signedIn = await createSignedInUser({ password: 'original-password' });

  // a handler that returns nothing hands the request on to the mock service
  network.use(
    http.post(`${SERVICE_URLS.accounts}/services/user/changePassword`, async () => {
      await db.userCollection.update((query) => query.where({ id: signedIn.userID }), {
        data(record) {
          record.password = 'reset-password';
          record.passwordVersion += 1;
        },
      });
    }),
  );

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    runChangePassword(
      buildFormData({
        confirmPassword: 'new-password123',
        currentPassword: 'original-password',
        password: 'new-password123',
      }),
    ),
  );

  expect(outcome.value).toStrictEqual({
    formError: 'Current password is incorrect',
    status: 'invalid-credentials',
  });

  expect(
    db.userCollection.findFirst((query) => query.where({ id: signedIn.userID }))?.password,
  ).toBe('reset-password');
});

test("it refuses another account's password when the caller's email moves to that account", async () => {
  const signedIn = await createSignedInUser({
    email: 'moving@vers.test',
    password: 'original-password',
  });

  const nextOwner = await db.userCollection.create({
    email: 'before-the-move@vers.test',
    password: 'next-password',
  });

  network.use(
    http.post(`${SERVICE_URLS.accounts}/services/user/verifyPassword`, async () => {
      await db.userCollection.update((query) => query.where({ id: signedIn.userID }), {
        data(record) {
          record.email = 'after-the-move@vers.test';
        },
      });

      await db.userCollection.update(nextOwner, {
        data(record) {
          record.email = 'moving@vers.test';
        },
      });
    }),
  );

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    runChangePassword(
      buildFormData({
        confirmPassword: 'new-password123',
        currentPassword: 'next-password',
        password: 'new-password123',
      }),
    ),
  );

  expect(outcome.value).toStrictEqual({
    formError: 'Current password is incorrect',
    status: 'invalid-credentials',
  });
});

test('it reports step-up-required for a 2FA-enabled caller with no transaction token', async () => {
  const signedIn = await createSignedInUser({ password: 'original-password' });

  await db.verificationCollection.create({ target: signedIn.userID, type: '2fa' });

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    runChangePassword(
      buildFormData({
        confirmPassword: 'new-password123',
        currentPassword: 'original-password',
        password: 'new-password123',
      }),
    ),
  );

  expect(outcome.value).toMatchObject({ status: 'step-up-required', target: signedIn.userID });
});

test('it changes the password and redirects to settings once a valid step-up token is attached', async () => {
  const signedIn = await createSignedInUser({ password: 'original-password' });

  await db.verificationCollection.create({ target: signedIn.userID, type: '2fa' });

  await withRequestContext({ cookies: signedIn.cookies }, async () => {
    const grant = await db.stepUpGrantCollection.create({
      action: 'ChangePassword',
      sessionID: signedIn.sessionID,
      target: signedIn.userID,
    });

    const promise = runChangePassword(
      buildFormData({
        confirmPassword: 'new-password123',
        currentPassword: 'original-password',
        password: 'new-password123',
        stepUpToken: grant.token,
      }),
    );

    await expect(promise).rejects.toMatchObject({ options: { to: '/account' } });
  });
});
