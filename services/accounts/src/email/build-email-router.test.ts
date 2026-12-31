import { expect, expectTypeOf, onTestFinished, test } from 'bun:test';
import type { ErrorEvent } from '@sentry/bun';
import type { AccountsContract } from '@vers/accounts-contract';
import { sentEmails } from '@vers/mail-resend/mocks';
import { setSentryHandleForTesting, startErrorReporting } from '@vers/service-runtime';
import { createAnonymousViewer } from '@vers/service-test-utils/bun';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTestAccounts } from '../test-utils/create-test-accounts';

async function setupTest() {
  const accounts = await createTestAccounts();
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  accounts.queue.start();

  return {
    client: buildRPCTestClient<AccountsContract>(accounts.app, { token: viewer.token }).email,
    stop: accounts.stop,
    [Symbol.asyncDispose]: accounts.stop,
  };
}

test('#sendWelcome it enqueues and returns a job id', async () => {
  await using ctx = await setupTest();

  const result = await ctx.client.sendWelcome({
    to: 'player@example.com',
    usefulUntil: new Date(Date.now() + 60_000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify',
  });

  expect(result).toStrictEqual({ jobID: expect.toBeString() });
});

test('#sendWelcome it rejects invalid input', async () => {
  await using ctx = await setupTest();

  const sent: unknown = Reflect.apply(ctx.client.sendWelcome, undefined, [
    { to: 'not-an-email', verificationCode: '123456' },
  ]);

  await expect(sent).rejects.toMatchObject({ code: 'BAD_REQUEST' });
});

test('#sendWelcome it refuses input without the expiry and the link at compile time', () => {
  type Input = Parameters<
    ReturnType<typeof buildRPCTestClient<AccountsContract>>['email']['sendWelcome']
  >[0];

  expectTypeOf<{ to: string; verificationCode: string }>().not.toExtend<Input>();
});

test('#sendExistingAccount it delivers with the tried-to-signup address as a prop', async () => {
  await using ctx = await setupTest();

  const result = await ctx.client.sendExistingAccount({
    email: 'existing@example.com',
    to: 'existing@example.com',
  });

  await ctx.stop();

  expect(sentEmails.get('existing@example.com')).toMatchObject({
    idempotencyKey: result.jobID,
    plainText: expect.stringContaining('sign up with existing@example.com'),
    subject: 'You already have a vers account',
    to: 'existing@example.com',
  });
});

test('#sendChangeEmailVerification it delivers to the account s current address', async () => {
  await using ctx = await setupTest();

  const result = await ctx.client.sendChangeEmailVerification({
    newEmail: 'new@example.com',
    to: 'old@example.com',
    usefulUntil: new Date(Date.now() + 60_000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify-email',
  });

  await ctx.stop();

  expect(sentEmails.get('old@example.com')).toMatchObject({
    idempotencyKey: result.jobID,
    plainText: expect.stringContaining('change your email address to new@example.com'),
    subject: 'Verify your new vers email address',
    to: 'old@example.com',
  });
});

test('#sendChangeEmailNotification it delivers with no props beyond the recipient', async () => {
  await using ctx = await setupTest();

  const result = await ctx.client.sendChangeEmailNotification({ to: 'player@example.com' });

  await ctx.stop();

  expect(sentEmails.get('player@example.com')).toMatchObject({
    idempotencyKey: result.jobID,
    plainText: expect.stringContaining('email address has been changed'),
    subject: 'Your vers email address was changed',
    to: 'player@example.com',
  });
});

test('#sendResetPassword it delivers', async () => {
  await using ctx = await setupTest();

  const result = await ctx.client.sendResetPassword({
    resetURL: 'https://versidle.com/reset-password',
    to: 'player@example.com',
  });

  await ctx.stop();

  expect(sentEmails.get('player@example.com')).toMatchObject({
    idempotencyKey: result.jobID,
    plainText: expect.stringContaining('https://versidle.com/reset-password'),
    subject: 'Reset your vers password',
    to: 'player@example.com',
  });
});

test('#sendPasswordChanged it delivers', async () => {
  await using ctx = await setupTest();

  const result = await ctx.client.sendPasswordChanged({
    email: 'player@example.com',
    to: 'player@example.com',
  });

  await ctx.stop();

  expect(sentEmails.get('player@example.com')).toMatchObject({
    idempotencyKey: result.jobID,
    plainText: expect.stringContaining('your account (player@example.com)'),
    subject: 'Your vers password was changed',
    to: 'player@example.com',
  });
});

test('it delivers a send whose service stops at once, with no failure report', async () => {
  const recorded: Array<Readonly<ErrorEvent>> = [];
  const previousHandle = setSentryHandleForTesting(undefined);

  onTestFinished(() => {
    setSentryHandleForTesting(previousHandle);
  });

  await startErrorReporting('https://testpublickey@o0.ingest.sentry.io/1', {
    beforeSend: (event) => {
      recorded.push(event);

      return null;
    },
    disableDefaultIntegrations: true,
  });

  await using ctx = await setupTest();

  const result = await ctx.client.sendWelcome({
    to: 'stopping@example.com',
    usefulUntil: new Date(Date.now() + 60_000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify',
  });

  await ctx.stop();

  expect(sentEmails.get('stopping@example.com')).toMatchObject({
    idempotencyKey: result.jobID,
    to: 'stopping@example.com',
  });

  expect(recorded).toBeEmpty();
});
