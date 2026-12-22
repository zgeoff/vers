import { expect, mock, test } from 'bun:test';
import { buildContractMock } from '@vers/client-test-utils/orpc';
import { verificationContract } from '@vers/contract-verification';
import * as db from '@vers/mock-services/db';
import { SERVICE_URLS } from '../../lib/rpc/service-urls';
import { network } from '../../mocks/network';
import { buildFormData } from '../../test-utils/build-form-data';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { withRequestContext } from '../../test-utils/with-request-context';
import { verifyTwoFactorSetupHandler } from './verify-two-factor-setup-handler';

test('it reports invalid code for a malformed submission', async () => {
  const signedIn = await createSignedInUser();

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyTwoFactorSetupHandler(buildFormData({ code: 'abc', target: signedIn.userID })),
  );

  expect(outcome.value).toStrictEqual({ formError: 'Invalid code', status: 'invalid-fields' });
});

test('it reports invalid code for an incorrect code', async () => {
  const signedIn = await createSignedInUser();

  await db.verificationCollection.create({
    code: '654321',
    target: signedIn.userID,
    type: '2fa-setup',
  });

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyTwoFactorSetupHandler(buildFormData({ code: '000000', target: signedIn.userID })),
  );

  expect(outcome.value).toStrictEqual({
    formError: 'Invalid or expired code',
    status: 'invalid-fields',
  });
});

test('it flips the verification to 2fa and redirects to settings for a correct code', async () => {
  const signedIn = await createSignedInUser();

  await db.verificationCollection.create({ target: signedIn.userID, type: '2fa-setup' });

  const promise = withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyTwoFactorSetupHandler(buildFormData({ code: '123456', target: signedIn.userID })),
  );

  // the db read below must observe the rejected call's verification-flip step settled
  await promise.catch(() => {});

  await expect(promise).rejects.toMatchObject({ options: { to: '/settings' } });

  expect(
    db.verificationCollection.findFirst((query) => query.where({ target: signedIn.userID })),
  ).toMatchObject({ type: '2fa' });
});

test('it throws when the code check fails, rather than reporting the code as wrong', async () => {
  const signedIn = await createSignedInUser();

  const mockVerification = buildContractMock({
    baseUrl: SERVICE_URLS.verification,
    contract: verificationContract,
    resolveContext: () => ({ actingUserID: null }),
  });

  network.use(
    mockVerification.verifyCode.handler(() => {
      throw new Error('the verification service is unreachable');
    }),
  );

  const promise = withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyTwoFactorSetupHandler(buildFormData({ code: '123456', target: signedIn.userID })),
  );

  await expect(promise).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });
});

test('it tells the player to wait for a new code when the code was already used', async () => {
  const signedIn = await createSignedInUser();

  const mockVerification = buildContractMock({
    baseUrl: SERVICE_URLS.verification,
    contract: verificationContract,
    resolveContext: () => ({ actingUserID: null }),
  });

  network.use(
    mockVerification.verifyCode.handler((opts) => {
      throw opts.errors.CODE_ALREADY_USED({ data: {} });
    }),
  );

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyTwoFactorSetupHandler(buildFormData({ code: '123456', target: signedIn.userID })),
  );

  expect(outcome.value).toStrictEqual({
    formError: 'That code was already used. Wait for your authenticator app to show a new one.',
    status: 'invalid-fields',
  });
});

test("it leaves 2FA setup pending for a target other than the caller's own", async () => {
  const signedIn = await createSignedInUser();
  const other = await db.userCollection.create({});

  await db.verificationCollection.create({ target: other.id, type: '2fa-setup' });

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyTwoFactorSetupHandler(buildFormData({ code: '123456', target: other.id })),
  );

  expect(outcome.value).toStrictEqual({
    formError: 'Invalid or expired code',
    status: 'invalid-fields',
  });

  expect(
    db.verificationCollection.findFirst((query) => query.where({ target: other.id })),
  ).toMatchObject({ type: '2fa-setup' });
});

test("it checks no code for a target other than the caller's own", async () => {
  const signedIn = await createSignedInUser();
  const other = await db.userCollection.create({});

  const mockVerification = buildContractMock({
    baseUrl: SERVICE_URLS.verification,
    contract: verificationContract,
    resolveContext: () => ({ actingUserID: null }),
  });

  const onVerifyCode = mock(() => {});

  network.use(
    mockVerification.verifyCode.handler((opts) => {
      onVerifyCode();
      throw opts.errors.CODE_ALREADY_USED({ data: {} });
    }),
  );

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyTwoFactorSetupHandler(buildFormData({ code: '123456', target: other.id })),
  );

  expect(outcome.value).toStrictEqual({
    formError: 'Invalid or expired code',
    status: 'invalid-fields',
  });

  expect(onVerifyCode).not.toHaveBeenCalled();
});
