import { expect, mock, test } from 'bun:test';
import { createId } from '@paralleldrive/cuid2';
import { accountsContract } from '@vers/accounts-contract';
import { buildContractMock } from '@vers/client-test-utils/orpc';
import * as db from '@vers/mock-services/db';
import { network } from '../../mocks/network';
import { createSignedInUser } from '../../test-utils/create-signed-in-user';
import { withRequestContext } from '../../test-utils/with-request-context';
import { SERVICE_URLS } from '../rpc/service-urls';
import { verifyStepUpHandler } from './verify-step-up-handler';

test('it records a failed attempt and reports the remaining count for an incorrect code', async () => {
  const signedIn = await createSignedInUser();

  const target = signedIn.userID;
  const transactionID = createId();

  await db.verificationCollection.create({ target, type: '2fa' });
  await db.pendingTransactionCollection.create({ action: 'ChangeEmail', id: transactionID });

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyStepUpHandler({ action: 'ChangeEmail', code: '000000', target, transactionID }),
  );

  expect(outcome.value).toStrictEqual({ attemptsRemaining: 4, status: 'invalid-code' });
});

test('it checks no further code once attempts run out', async () => {
  const signedIn = await createSignedInUser();

  const target = signedIn.userID;
  const transactionID = createId();

  await db.verificationCollection.create({ target, type: '2fa' });

  await db.pendingTransactionCollection.create({
    action: 'ChangeEmail',
    attempts: 4,
    id: transactionID,
  });

  const last = await withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyStepUpHandler({ action: 'ChangeEmail', code: '000000', target, transactionID }),
  );

  const next = await withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyStepUpHandler({ action: 'ChangeEmail', code: '123456', target, transactionID }),
  );

  expect(last.value).toStrictEqual({ attemptsRemaining: 0, status: 'invalid-code' });
  expect(next.value).toStrictEqual({ status: 'transaction-gone' });
});

test('it verifies a correct code on the last attempt', async () => {
  const signedIn = await createSignedInUser();

  const target = signedIn.userID;
  const transactionID = createId();

  await db.verificationCollection.create({ target, type: '2fa' });

  await db.pendingTransactionCollection.create({
    action: 'ChangeEmail',
    attempts: 4,
    id: transactionID,
    ipAddress: '127.0.0.1',
    sessionID: signedIn.sessionID,
    target,
  });

  const outcome = await withRequestContext({ cookies: signedIn.cookies, ip: '127.0.0.1' }, () =>
    verifyStepUpHandler({ action: 'ChangeEmail', code: '123456', target, transactionID }),
  );

  expect(outcome.value).toStrictEqual({ status: 'verified', token: expect.toBeString() });
});

test('it consumes the pending transaction and returns a grant for its action, target, and session', async () => {
  const signedIn = await createSignedInUser();

  const target = signedIn.userID;
  const transactionID = createId();

  await db.verificationCollection.create({ target, type: '2fa' });

  await db.pendingTransactionCollection.create({
    action: 'ChangePassword',
    id: transactionID,
    ipAddress: '127.0.0.1',
    sessionID: signedIn.sessionID,
    target,
  });

  const outcome = await withRequestContext(
    {
      cookies: signedIn.cookies,
      ip: '127.0.0.1',
    },
    () => verifyStepUpHandler({ action: 'ChangePassword', code: '123456', target, transactionID }),
  );

  if (outcome.value.status !== 'verified') {
    throw new Error('expected a verified result');
  }

  const token = outcome.value.token;

  expect(db.stepUpGrantCollection.findFirst((query) => query.where({ token }))).toMatchObject({
    action: 'ChangePassword',
    sessionID: signedIn.sessionID,
    target,
  });

  expect(
    db.pendingTransactionCollection.findFirst((query) => query.where({ id: transactionID })),
  ).toBeUndefined();
});

test('it reports the transaction gone for a correct code once it has expired', async () => {
  const signedIn = await createSignedInUser();

  const target = signedIn.userID;
  const transactionID = createId();

  await db.verificationCollection.create({ target, type: '2fa' });

  await db.pendingTransactionCollection.create({
    action: 'ChangeEmail',
    expiresAt: new Date(Date.now() - 1000),
    id: transactionID,
    ipAddress: '127.0.0.1',
    sessionID: signedIn.sessionID,
    target,
  });

  const outcome = await withRequestContext({ cookies: signedIn.cookies, ip: '127.0.0.1' }, () =>
    verifyStepUpHandler({ action: 'ChangeEmail', code: '123456', target, transactionID }),
  );

  expect(outcome.value).toStrictEqual({ status: 'transaction-gone' });
});

test('it reports the transaction gone for a wrong code once it no longer exists', async () => {
  const signedIn = await createSignedInUser();

  const target = signedIn.userID;

  await db.verificationCollection.create({ target, type: '2fa' });

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyStepUpHandler({ action: 'ChangeEmail', code: '000000', target, transactionID: 'gone' }),
  );

  expect(outcome.value).toStrictEqual({ status: 'transaction-gone' });
});

test('it reports the transaction gone when the request no longer matches it', async () => {
  const signedIn = await createSignedInUser();

  const target = signedIn.userID;
  const transactionID = createId();

  await db.verificationCollection.create({ target, type: '2fa' });

  await db.pendingTransactionCollection.create({
    action: 'ChangeEmail',
    id: transactionID,
    ipAddress: '10.0.0.1',
    sessionID: signedIn.sessionID,
    target,
  });

  const outcome = await withRequestContext({ cookies: signedIn.cookies, ip: '127.0.0.1' }, () =>
    verifyStepUpHandler({ action: 'ChangeEmail', code: '123456', target, transactionID }),
  );

  expect(outcome.value).toStrictEqual({ status: 'transaction-gone' });
});

test('it throws and counts the attempt when the code check fails to run', async () => {
  const signedIn = await createSignedInUser();

  const transactionID = createId();

  await db.pendingTransactionCollection.create({ action: 'ChangeEmail', id: transactionID });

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
    verifyStepUpHandler({
      action: 'ChangeEmail',
      code: '123456',
      target: signedIn.userID,
      transactionID,
    }),
  );

  await expect(promise).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });

  expect(
    db.pendingTransactionCollection.findFirst((query) => query.where({ id: transactionID })),
  ).toMatchObject({ attempts: 1 });
});

test('it reports a used code apart from a wrong one, with the remaining count', async () => {
  const signedIn = await createSignedInUser();

  const transactionID = createId();

  await db.pendingTransactionCollection.create({ action: 'ChangeEmail', id: transactionID });

  const mockVerification = buildContractMock({
    baseUrl: SERVICE_URLS.accounts,
    contract: accountsContract,
    prefix: '/services',
    resolveContext: () => ({ actingUserID: null }),
  }).verification;

  network.use(
    mockVerification.verifyCode.handler((opts) => {
      throw opts.errors.CODE_ALREADY_USED({ data: {} });
    }),
  );

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    verifyStepUpHandler({
      action: 'ChangeEmail',
      code: '123456',
      target: signedIn.userID,
      transactionID,
    }),
  );

  expect(outcome.value).toStrictEqual({ attemptsRemaining: 4, status: 'code-already-used' });
});

test("it answers a target other than the caller's own as a wrong code", async () => {
  const signedIn = await createSignedInUser();
  const other = await db.userCollection.create({});

  const transactionID = createId();

  await db.verificationCollection.create({ target: other.id, type: '2fa' });

  await db.pendingTransactionCollection.create({
    action: 'ChangeEmail',
    id: transactionID,
    ipAddress: '127.0.0.1',
    sessionID: signedIn.sessionID,
    target: signedIn.userID,
  });

  const outcome = await withRequestContext({ cookies: signedIn.cookies, ip: '127.0.0.1' }, () =>
    verifyStepUpHandler({
      action: 'ChangeEmail',
      code: '123456',
      target: other.id,
      transactionID,
    }),
  );

  expect(outcome.value).toStrictEqual({ attemptsRemaining: 4, status: 'invalid-code' });
});

test("it checks no code for a target other than the caller's own", async () => {
  const signedIn = await createSignedInUser();
  const other = await db.userCollection.create({});

  const transactionID = createId();

  await db.verificationCollection.create({ target: other.id, type: '2fa' });

  await db.pendingTransactionCollection.create({
    action: 'ChangeEmail',
    id: transactionID,
    ipAddress: '127.0.0.1',
    sessionID: signedIn.sessionID,
    target: signedIn.userID,
  });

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
      throw opts.errors.CODE_ALREADY_USED({ data: {} });
    }),
  );

  const outcome = await withRequestContext({ cookies: signedIn.cookies, ip: '127.0.0.1' }, () =>
    verifyStepUpHandler({
      action: 'ChangeEmail',
      code: '123456',
      target: other.id,
      transactionID,
    }),
  );

  expect(outcome.value).toStrictEqual({ attemptsRemaining: 4, status: 'invalid-code' });
  expect(onVerifyCode).not.toHaveBeenCalled();
});

test('it checks at most five codes for ten submissions sent at once', async () => {
  const signedIn = await createSignedInUser();

  const transactionID = createId();

  await db.pendingTransactionCollection.create({ action: 'ChangeEmail', id: transactionID });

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

  const outcome = await withRequestContext({ cookies: signedIn.cookies }, () =>
    Promise.all(
      Array.from({ length: 10 }, (_, index) =>
        verifyStepUpHandler({
          action: 'ChangeEmail',
          code: `00000${index}`,
          target: signedIn.userID,
          transactionID,
        }),
      ),
    ),
  );

  expect(onVerifyCode).toHaveBeenCalledTimes(5);

  expect(outcome.value).toIncludeSameMembers([
    { attemptsRemaining: 4, status: 'invalid-code' },
    { attemptsRemaining: 3, status: 'invalid-code' },
    { attemptsRemaining: 2, status: 'invalid-code' },
    { attemptsRemaining: 1, status: 'invalid-code' },
    { attemptsRemaining: 0, status: 'invalid-code' },
    ...Array.from({ length: 5 }, () => ({ status: 'transaction-gone' })),
  ]);
});
