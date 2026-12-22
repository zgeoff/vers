import { expect, test } from 'bun:test';
import { createId } from '@paralleldrive/cuid2';
import { buildContractMock } from '@vers/client-test-utils/orpc';
import { verificationContract } from '@vers/contract-verification';
import * as db from '@vers/mock-services/db';
import { network } from '../../mocks/network';
import { withRequestContext } from '../../test-utils/with-request-context';
import { SERVICE_URLS } from '../rpc/service-urls';
import { verifyStepUpHandler } from './verify-step-up-handler';

test('it records a failed attempt and reports the remaining count for an incorrect code', async () => {
  const target = createId();
  const transactionID = createId();

  await db.verificationCollection.create({ target, type: '2fa' });
  await db.pendingTransactionCollection.create({ action: 'ChangeEmail', id: transactionID });

  const outcome = await withRequestContext({}, () =>
    verifyStepUpHandler({ action: 'ChangeEmail', code: '000000', target, transactionID }),
  );

  expect(outcome.value).toStrictEqual({ attemptsRemaining: 4, status: 'invalid-code' });
});

test('it abandons the pending transaction once attempts run out', async () => {
  const target = createId();
  const transactionID = createId();

  await db.verificationCollection.create({ target, type: '2fa' });

  await db.pendingTransactionCollection.create({
    action: 'ChangeEmail',
    attempts: 4,
    id: transactionID,
  });

  const outcome = await withRequestContext({}, () =>
    verifyStepUpHandler({ action: 'ChangeEmail', code: '000000', target, transactionID }),
  );

  expect(outcome.value).toStrictEqual({ attemptsRemaining: 0, status: 'invalid-code' });

  expect(
    db.pendingTransactionCollection.findFirst((query) => query.where({ id: transactionID })),
  ).toBeUndefined();
});

test('it consumes the pending transaction and returns a grant for its action, target, and session', async () => {
  const target = createId();
  const transactionID = createId();

  await db.verificationCollection.create({ target, type: '2fa' });

  await db.pendingTransactionCollection.create({
    action: 'ChangePassword',
    id: transactionID,
    ipAddress: '127.0.0.1',
    sessionID: 'session-1',
    target,
  });

  const outcome = await withRequestContext(
    {
      cookies: { en_session: { accessToken: 'session-1', sessionID: 'session-1' } },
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
    sessionID: 'session-1',
    target,
  });

  expect(
    db.pendingTransactionCollection.findFirst((query) => query.where({ id: transactionID })),
  ).toBeUndefined();
});

test('it reports the transaction gone for a correct code once it has expired', async () => {
  const target = createId();
  const transactionID = createId();

  await db.verificationCollection.create({ target, type: '2fa' });

  await db.pendingTransactionCollection.create({
    action: 'ChangeEmail',
    expiresAt: new Date(Date.now() - 1000),
    id: transactionID,
  });

  const outcome = await withRequestContext({ ip: '127.0.0.1' }, () =>
    verifyStepUpHandler({ action: 'ChangeEmail', code: '123456', target, transactionID }),
  );

  expect(outcome.value).toStrictEqual({ status: 'transaction-gone' });
});

test('it reports the transaction gone for a wrong code once it no longer exists', async () => {
  const target = createId();

  await db.verificationCollection.create({ target, type: '2fa' });

  const outcome = await withRequestContext({}, () =>
    verifyStepUpHandler({ action: 'ChangeEmail', code: '000000', target, transactionID: 'gone' }),
  );

  expect(outcome.value).toStrictEqual({ status: 'transaction-gone' });
});

test('it reports the transaction gone when the request no longer matches it', async () => {
  const target = createId();
  const transactionID = createId();

  await db.verificationCollection.create({ target, type: '2fa' });

  await db.pendingTransactionCollection.create({
    action: 'ChangeEmail',
    id: transactionID,
    ipAddress: '10.0.0.1',
    target,
  });

  const outcome = await withRequestContext({ ip: '127.0.0.1' }, () =>
    verifyStepUpHandler({ action: 'ChangeEmail', code: '123456', target, transactionID }),
  );

  expect(outcome.value).toStrictEqual({ status: 'transaction-gone' });
});

test('it throws without counting an attempt when the code check fails to run', async () => {
  const transactionID = createId();

  await db.pendingTransactionCollection.create({ action: 'ChangeEmail', id: transactionID });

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

  const promise = withRequestContext({}, () =>
    verifyStepUpHandler({
      action: 'ChangeEmail',
      code: '123456',
      target: 'user-1',
      transactionID,
    }),
  );

  await promise.catch(() => {});

  expect(promise).rejects.toMatchObject({ code: 'INTERNAL_SERVER_ERROR' });

  expect(
    db.pendingTransactionCollection.findFirst((query) => query.where({ id: transactionID })),
  ).toMatchObject({ attempts: 0 });
});

test('it reports a used code apart from a wrong one, with the remaining count', async () => {
  const transactionID = createId();

  await db.pendingTransactionCollection.create({ action: 'ChangeEmail', id: transactionID });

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

  const outcome = await withRequestContext({}, () =>
    verifyStepUpHandler({
      action: 'ChangeEmail',
      code: '123456',
      target: 'user-1',
      transactionID,
    }),
  );

  expect(outcome.value).toStrictEqual({ attemptsRemaining: 4, status: 'code-already-used' });
});
