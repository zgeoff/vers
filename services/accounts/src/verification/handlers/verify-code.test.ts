import { expect, onTestFinished, setSystemTime, test } from 'bun:test';
import type { AccountsContract } from '@vers/accounts-contract';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../../test-utils/create-test-accounts';
import { readStoredVerifications } from '../../test-utils/read-stored-verifications';
import { seedLastVerification } from '../../test-utils/seed-last-verification';
import { seedVerification } from '../test-utils/seed-verification';

function setupTest() {
  return createTestAccounts();
}

test('it verifies a valid code', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const created = await client.createVerification({
    target: 'onboard@example.com',
    type: 'onboarding',
  });

  const result = await client.verifyCode({
    code: created.otp,
    target: 'onboard@example.com',
    type: 'onboarding',
  });

  expect(result).toStrictEqual({
    id: expect.toBeString(),
    target: 'onboard@example.com',
    type: 'onboarding',
  });

  const row = readStoredVerifications(ctx.file).find((stored) => stored.id === created.id);

  expect(row).toBeUndefined();
});

test('it rejects an invalid code with INVALID_CODE', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  seedVerification(ctx, { target: 'invalid@example.com', type: 'onboarding' });

  await expect(
    client.verifyCode({ code: 'wrong-code', target: 'invalid@example.com', type: 'onboarding' }),
  ).rejects.toMatchObject({ code: 'INVALID_CODE' });
});

test('it rejects an expired code with CODE_EXPIRED and deletes it', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const verification = seedVerification(ctx, {
    expiresAt: new Date(Date.now() - 60_000),
    target: 'expired@example.com',
    type: 'onboarding',
  });

  await expect(
    client.verifyCode({ code: 'wrong-code', target: 'expired@example.com', type: 'onboarding' }),
  ).rejects.toMatchObject({ code: 'CODE_EXPIRED' });

  const row = readStoredVerifications(ctx.file).find((stored) => stored.id === verification.id);

  expect(row).toBeUndefined();
});

test('it does not delete a 2fa setup verification', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const created = await client.createVerification({ target: '+15551234567', type: '2fa-setup' });

  await client.verifyCode({ code: created.otp, target: '+15551234567', type: '2fa-setup' });

  const row = readStoredVerifications(ctx.file).find((stored) => stored.id === created.id);

  expect(row).not.toBeUndefined();
});

test('it does not delete a 2fa verification', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const created = await client.createVerification({ target: '+15551234568', type: '2fa' });

  await client.verifyCode({ code: created.otp, target: '+15551234568', type: '2fa' });

  const row = readStoredVerifications(ctx.file).find((stored) => stored.id === created.id);

  expect(row).not.toBeUndefined();
});

test('it rejects an immediately replayed 2fa code with CODE_ALREADY_USED', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const created = await client.createVerification({ target: '+15551234569', type: '2fa' });

  await client.verifyCode({ code: created.otp, target: '+15551234569', type: '2fa' });

  await expect(
    client.verifyCode({ code: created.otp, target: '+15551234569', type: '2fa' }),
  ).rejects.toMatchObject({ code: 'CODE_ALREADY_USED' });
});

test('it records the verified code and timestamp on a successful 2fa verification', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const created = await client.createVerification({ target: '+15551234570', type: '2fa' });

  await client.verifyCode({ code: created.otp, target: '+15551234570', type: '2fa' });

  const row = readStoredVerifications(ctx.file).find((stored) => stored.id === created.id);

  expect(row?.lastVerifiedCode).toBe(created.otp);
  expect(row?.lastVerifiedAt).toBeValidDate();
});

test('it accepts the same 2fa code again once the replay window has passed', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const created = await client.createVerification({
    period: 300,
    target: '+15551234571',
    type: '2fa',
  });

  await client.verifyCode({ code: created.otp, target: '+15551234571', type: '2fa' });

  seedLastVerification(ctx, created.id, new Date(Date.now() - 300 * 2 * 1000 - 1000));

  await expect(
    client.verifyCode({ code: created.otp, target: '+15551234571', type: '2fa' }),
  ).toResolve();
});

test('it accepts an onboarding code entered five minutes after it was created', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const created = await client.createVerification({
    target: 'slow-reader@example.com',
    type: 'onboarding',
  });

  onTestFinished(() => {
    setSystemTime();
  });

  setSystemTime(new Date(Date.now() + 5 * 60_000));

  // the s2s token lives 60 seconds, so the later call needs one minted on the advanced clock
  const laterViewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const laterClient = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: laterViewer.token,
  }).verification;

  await expect(
    laterClient.verifyCode({
      code: created.otp,
      target: 'slow-reader@example.com',
      type: 'onboarding',
    }),
  ).toResolve();
});

test('it rejects an onboarding code entered after ten minutes with CODE_EXPIRED', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const created = await client.createVerification({
    target: 'late-reader@example.com',
    type: 'onboarding',
  });

  onTestFinished(() => {
    setSystemTime();
  });

  setSystemTime(new Date(Date.now() + 11 * 60_000));

  const laterViewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const laterClient = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: laterViewer.token,
  }).verification;

  await expect(
    laterClient.verifyCode({
      code: created.otp,
      target: 'late-reader@example.com',
      type: 'onboarding',
    }),
  ).rejects.toMatchObject({ code: 'CODE_EXPIRED' });
});

test('it rejects a 2fa code entered five minutes after it was created with INVALID_CODE', async () => {
  await using ctx = await setupTest();

  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: viewer.token,
  }).verification;

  const created = await client.createVerification({ target: '+15551234572', type: '2fa' });

  onTestFinished(() => {
    setSystemTime();
  });

  setSystemTime(new Date(Date.now() + 5 * 60_000));

  const laterViewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const laterClient = buildRPCTestClient<AccountsContract>(ctx.app, {
    token: laterViewer.token,
  }).verification;

  await expect(
    laterClient.verifyCode({ code: created.otp, target: '+15551234572', type: '2fa' }),
  ).rejects.toMatchObject({ code: 'INVALID_CODE' });
});
