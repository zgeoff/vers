import { expect, expectTypeOf, mock, onTestFinished, spyOn, test } from 'bun:test';
import { getLogger } from '@logtape/logtape';
import { call } from '@orpc/server';
import type { ErrorEvent } from '@sentry/bun';
import type { AccountsContract } from '@vers/accounts-contract';
import { RESEND_ENDPOINT_URL, network, sentEmails } from '@vers/email/mocks';
import type { JobQueue, JobState } from '@vers/jobs';
import { setSentryHandleForTesting, startErrorReporting } from '@vers/service-runtime';
import { createAnonymousViewer, createDatabaseFromTemplate } from '@vers/service-test-utils/bun';
import { withTraceContext } from '@vers/service-utils';
import { buildRPCTestClient } from '@vers/test-utils';
import { createTraceContext } from '@vers/trace';
import { createBackgroundWork } from '@zgeoff/std';
import { waitFor } from '@zgeoff/testing';
import { HttpResponse, http } from 'msw';
import { createAccountsService } from '../create-accounts-service';
import { buildEmailRouter } from './build-email-router';
import type { EmailJobPayloads } from './create-email-job-queue';

async function setupTest() {
  const queueConnectionString = await createDatabaseFromTemplate();
  const emailService = await createAccountsService({ queueConnectionString });
  const viewer = await createAnonymousViewer({ audience: 'service-accounts' });

  const client = buildRPCTestClient<AccountsContract>(emailService.app, {
    token: viewer.token,
  }).email;

  return {
    client,
    queue: emailService.resources.queue,
    stop: emailService.stop,
    [Symbol.asyncDispose]: emailService.stop,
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

  expect(result.jobID).toBeString();
});

test('#sendWelcome it delivers the email on drain, sending the job id as the idempotency key', async () => {
  await using ctx = await setupTest();

  const result = await ctx.client.sendWelcome({
    to: 'player@example.com',
    usefulUntil: new Date(Date.now() + 60_000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify',
  });

  await ctx.queue.drain('send-welcome');

  await waitFor(
    () => {
      expect(sentEmails.get('player@example.com')).toBeDefined();
    },
    { timeoutMs: 5000 },
  );

  expect(sentEmails.get('player@example.com')).toMatchObject({
    idempotencyKey: result.jobID,
    to: 'player@example.com',
  });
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

test('#sendExistingAccount it enqueues and delivers with the tried-to-signup address as a prop', async () => {
  await using ctx = await setupTest();

  const result = await ctx.client.sendExistingAccount({
    email: 'existing@example.com',
    to: 'existing@example.com',
  });

  await ctx.queue.drain('send-existing-account');

  await waitFor(
    () => {
      expect(sentEmails.get('existing@example.com')).toBeDefined();
    },
    { timeoutMs: 5000 },
  );

  expect(sentEmails.get('existing@example.com')).toMatchObject({
    idempotencyKey: result.jobID,
    to: 'existing@example.com',
  });
});

test('#sendChangeEmailVerification it enqueues and delivers to the account s current address', async () => {
  await using ctx = await setupTest();

  const result = await ctx.client.sendChangeEmailVerification({
    newEmail: 'new@example.com',
    to: 'old@example.com',
    usefulUntil: new Date(Date.now() + 60_000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify-email',
  });

  await ctx.queue.drain('send-change-email-verification');

  await waitFor(
    () => {
      expect(sentEmails.get('old@example.com')).toBeDefined();
    },
    { timeoutMs: 5000 },
  );

  expect(sentEmails.get('old@example.com')).toMatchObject({
    idempotencyKey: result.jobID,
    to: 'old@example.com',
  });
});

test('#sendChangeEmailNotification it enqueues and delivers with no props beyond the recipient', async () => {
  await using ctx = await setupTest();

  const result = await ctx.client.sendChangeEmailNotification({ to: 'player@example.com' });

  await ctx.queue.drain('send-change-email-notification');

  await waitFor(
    () => {
      expect(sentEmails.get('player@example.com')).toBeDefined();
    },
    { timeoutMs: 5000 },
  );

  expect(sentEmails.get('player@example.com')).toMatchObject({
    idempotencyKey: result.jobID,
    to: 'player@example.com',
  });
});

test('#sendResetPassword it enqueues and delivers', async () => {
  await using ctx = await setupTest();

  const result = await ctx.client.sendResetPassword({
    resetURL: 'https://versidle.com/reset-password',
    to: 'player@example.com',
  });

  await ctx.queue.drain('send-reset-password');

  await waitFor(
    () => {
      expect(sentEmails.get('player@example.com')).toBeDefined();
    },
    { timeoutMs: 5000 },
  );

  expect(sentEmails.get('player@example.com')).toMatchObject({
    idempotencyKey: result.jobID,
    to: 'player@example.com',
  });
});

test('#sendPasswordChanged it enqueues and delivers', async () => {
  await using ctx = await setupTest();

  const result = await ctx.client.sendPasswordChanged({
    email: 'player@example.com',
    to: 'player@example.com',
  });

  await ctx.queue.drain('send-password-changed');

  await waitFor(
    () => {
      expect(sentEmails.get('player@example.com')).toBeDefined();
    },
    { timeoutMs: 5000 },
  );

  expect(sentEmails.get('player@example.com')).toMatchObject({
    idempotencyKey: result.jobID,
    to: 'player@example.com',
  });
});

test('it keeps a job left failed by a downstream error for a later sweep', async () => {
  await using ctx = await setupTest();

  network.use(
    http.post(
      RESEND_ENDPOINT_URL,
      () =>
        HttpResponse.json(
          { message: 'rate limited', name: 'rate_limit_exceeded' },
          { status: 429 },
        ),
      { once: true },
    ),
  );

  await ctx.queue.send('send-welcome', {
    to: 'player@example.com',
    usefulUntil: new Date(Date.now() + 60_000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify',
  });

  const firstDrain = await ctx.queue.drain('send-welcome');

  expect(firstDrain).toStrictEqual({ completed: 0, failed: 1 });

  // the failed job is neither delivered nor lost — it sits out its retry delay, invisible to a
  // drain that runs before the delay elapses; delivery after the delay is the queue package's
  // own tested contract
  const backoffDrain = await ctx.queue.drain('send-welcome');

  expect(backoffDrain).toStrictEqual({ completed: 0, failed: 0 });
});

test('it delivers a send whose queue stops at once, with no failure report', async () => {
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
  });

  expect(recorded).toBeEmpty();
});

test('it reports nothing when a send ends after the service has stopped', async () => {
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

  const sending = Promise.withResolvers<string>();
  const send = spyOn(ctx.queue, 'send').mockReturnValue(sending.promise);

  const calling = ctx.client.sendPasswordChanged({
    email: 'player@example.com',
    to: 'player@example.com',
  });

  await waitFor(() => {
    expect(send).toHaveBeenCalledOnce();
  });

  await ctx.stop();

  sending.resolve('job-1');

  await expect(calling).resolves.toStrictEqual({ jobID: 'job-1' });

  expect(recorded).toBeEmpty();
});

test('it reports a fire-and-forget drain failure carrying the active trace id', async () => {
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

  const logger = getLogger(['test-email-router']);

  const stubQueue: JobQueue<EmailJobPayloads> = {
    drain: () => Promise.reject(new Error('drain failed')),
    readJobState: () => Promise.resolve(undefined),
    send: () => Promise.resolve('job-1'),
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
  };

  const router = buildEmailRouter({
    background: createBackgroundWork({ onError: () => {} }),
    logger,
    queue: stubQueue,
    stopSignal: new AbortController().signal,
  });

  const trace = createTraceContext();

  await withTraceContext(trace, () =>
    call(
      router.sendWelcome,
      {
        to: 'player@example.com',
        usefulUntil: new Date(Date.now() + 60_000),
        verificationCode: '123456',
        verificationURL: 'https://versidle.com/verify',
      },
      {
        context: {
          actingSessionID: null,
          actingUserID: null,
          issuer: 'app-web',
          logger,
          scope: null,
          traceID: trace.traceID,
        },
      },
    ),
  );

  await waitFor(() => {
    expect(recorded).toHaveLength(1);
  });

  expect(recorded[0]?.tags).toMatchObject({ traceID: trace.traceID });
});

test('it re-drains a deadline job every few seconds until its job reaches a terminal state', async () => {
  const jobStates: Array<JobState> = ['retry', 'retry', 'completed'];
  const recordedDelays: Array<number> = [];
  let drainCalls = 0;
  let elapsedMs = 0;
  const logger = getLogger(['test-email-router']);

  const stubQueue: JobQueue<EmailJobPayloads> = {
    drain: () => {
      drainCalls += 1;

      return Promise.resolve({ completed: 0, failed: 1 });
    },
    readJobState: () => Promise.resolve(jobStates.shift() ?? 'completed'),
    send: () => Promise.resolve('job-1'),
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
  };

  const router = buildEmailRouter({
    background: createBackgroundWork({ onError: () => {} }),
    logger,
    now: () => elapsedMs,
    queue: stubQueue,
    stopSignal: new AbortController().signal,
    wait: (delayMs) => {
      recordedDelays.push(delayMs);

      elapsedMs += delayMs;

      return Promise.resolve();
    },
  });

  const trace = createTraceContext();

  await withTraceContext(trace, () =>
    call(
      router.sendWelcome,
      {
        to: 'player@example.com',
        usefulUntil: new Date(60_000),
        verificationCode: '123456',
        verificationURL: 'https://versidle.com/verify',
      },
      {
        context: {
          actingSessionID: null,
          actingUserID: null,
          issuer: 'app-web',
          logger,
          scope: null,
          traceID: trace.traceID,
        },
      },
    ),
  );

  await waitFor(() => {
    expect(drainCalls).toBe(3);
  });

  expect(recordedDelays).toStrictEqual([5000, 5000, 5000]);
});

test('it re-drains a deadline job that another request drain failed, though its own drain failed none', async () => {
  const jobStates: Array<JobState> = ['retry', 'completed'];
  let drainCalls = 0;
  let elapsedMs = 0;
  const logger = getLogger(['test-email-router']);

  const stubQueue: JobQueue<EmailJobPayloads> = {
    drain: () => {
      drainCalls += 1;

      return Promise.resolve({ completed: 0, failed: 0 });
    },
    readJobState: () => Promise.resolve(jobStates.shift() ?? 'completed'),
    send: () => Promise.resolve('job-1'),
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
  };

  const router = buildEmailRouter({
    background: createBackgroundWork({ onError: () => {} }),
    logger,
    now: () => elapsedMs,
    queue: stubQueue,
    stopSignal: new AbortController().signal,
    wait: (delayMs) => {
      elapsedMs += delayMs;

      return Promise.resolve();
    },
  });

  const trace = createTraceContext();

  await withTraceContext(trace, () =>
    call(
      router.sendWelcome,
      {
        to: 'player@example.com',
        usefulUntil: new Date(60_000),
        verificationCode: '123456',
        verificationURL: 'https://versidle.com/verify',
      },
      {
        context: {
          actingSessionID: null,
          actingUserID: null,
          issuer: 'app-web',
          logger,
          scope: null,
          traceID: trace.traceID,
        },
      },
    ),
  );

  await waitFor(() => {
    expect(drainCalls).toBe(2);
  });
});

test('it holds a stop of the background work until the drain in flight settles', async () => {
  const drain = Promise.withResolvers<{ completed: number; failed: number }>();
  let drainSettled = false;
  const background = createBackgroundWork({ onError: () => {} });
  const logger = getLogger(['test-email-router']);

  const stubQueue: JobQueue<EmailJobPayloads> = {
    drain: () => drain.promise,
    readJobState: () => Promise.resolve('retry'),
    send: () => Promise.resolve('job-1'),
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
  };

  const router = buildEmailRouter({
    background,
    logger,
    queue: stubQueue,
    stopSignal: new AbortController().signal,
  });

  await call(
    router.sendPasswordChanged,
    { email: 'player@example.com', to: 'player@example.com' },
    {
      context: {
        actingSessionID: null,
        actingUserID: null,
        issuer: 'app-web',
        logger,
        scope: null,
        traceID: createTraceContext().traceID,
      },
    },
  );

  const stopping = background.stop(30_000);

  setImmediate(() => {
    drainSettled = true;

    drain.resolve({ completed: 1, failed: 0 });
  });

  const stopped = await stopping;

  expect(stopped).toStrictEqual({ unfinished: [] });
  expect(drainSettled).toBeTrue();
});

test('it names the job of a hung drain once the stop times out', async () => {
  const background = createBackgroundWork({ onError: () => {} });
  const logger = getLogger(['test-email-router']);

  const stubQueue: JobQueue<EmailJobPayloads> = {
    drain: () => new Promise(() => {}),
    readJobState: () => Promise.resolve('retry'),
    send: () => Promise.resolve('job-1'),
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
  };

  const router = buildEmailRouter({
    background,
    logger,
    queue: stubQueue,
    stopSignal: new AbortController().signal,
  });

  await call(
    router.sendPasswordChanged,
    { email: 'player@example.com', to: 'player@example.com' },
    {
      context: {
        actingSessionID: null,
        actingUserID: null,
        issuer: 'app-web',
        logger,
        scope: null,
        traceID: createTraceContext().traceID,
      },
    },
  );

  const stopped = await background.stop(10);

  expect(stopped).toStrictEqual({ unfinished: ['drain send-password-changed for job job-1'] });
});

test('it ends the wait for a retry as soon as the background work stops', async () => {
  let drainCalls = 0;
  const background = createBackgroundWork({ onError: () => {} });
  const logger = getLogger(['test-email-router']);

  const stubQueue: JobQueue<EmailJobPayloads> = {
    drain: () => {
      drainCalls += 1;

      return Promise.resolve({ completed: 0, failed: 1 });
    },
    readJobState: () => Promise.resolve('retry'),
    send: () => Promise.resolve('job-1'),
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
  };

  const router = buildEmailRouter({
    background,
    logger,
    queue: stubQueue,
    stopSignal: new AbortController().signal,
  });

  await call(
    router.sendWelcome,
    {
      to: 'player@example.com',
      usefulUntil: new Date(Date.now() + 60_000),
      verificationCode: '123456',
      verificationURL: 'https://versidle.com/verify',
    },
    {
      context: {
        actingSessionID: null,
        actingUserID: null,
        issuer: 'app-web',
        logger,
        scope: null,
        traceID: createTraceContext().traceID,
      },
    },
  );

  const stopped = await background.stop(30_000);

  expect(stopped).toStrictEqual({ unfinished: [] });
  expect(drainCalls).toBe(1);
});

test('it stops cleanly after a drain failed', async () => {
  const background = createBackgroundWork({ onError: () => {} });
  const logger = getLogger(['test-email-router']);

  const stubQueue: JobQueue<EmailJobPayloads> = {
    drain: () => Promise.reject(new Error('drain failed')),
    readJobState: () => Promise.resolve('retry'),
    send: () => Promise.resolve('job-1'),
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
  };

  const router = buildEmailRouter({
    background,
    logger,
    queue: stubQueue,
    stopSignal: new AbortController().signal,
  });

  await call(
    router.sendPasswordChanged,
    { email: 'player@example.com', to: 'player@example.com' },
    {
      context: {
        actingSessionID: null,
        actingUserID: null,
        issuer: 'app-web',
        logger,
        scope: null,
        traceID: createTraceContext().traceID,
      },
    },
  );

  const stopped = await background.stop(30_000);

  expect(stopped).toStrictEqual({ unfinished: [] });
});

test('it answers with the job id, and reports nothing, when a send ends after the stop', async () => {
  let drainCalls = 0;
  const sending = Promise.withResolvers<string>();
  const onError = mock();
  const background = createBackgroundWork({ onError });

  const stopping = new AbortController();

  const logger = getLogger(['test-email-router']);

  const stubQueue: JobQueue<EmailJobPayloads> = {
    drain: () => {
      drainCalls += 1;

      return Promise.resolve({ completed: 1, failed: 0 });
    },
    readJobState: () => Promise.resolve('completed'),
    send: () => sending.promise,
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
  };

  const router = buildEmailRouter({
    background,
    logger,
    queue: stubQueue,
    stopSignal: stopping.signal,
  });

  const calling = call(
    router.sendPasswordChanged,
    { email: 'player@example.com', to: 'player@example.com' },
    {
      context: {
        actingSessionID: null,
        actingUserID: null,
        issuer: 'app-web',
        logger,
        scope: null,
        traceID: createTraceContext().traceID,
      },
    },
  );

  stopping.abort();

  await background.stop(30_000);

  sending.resolve('job-1');

  const sent = await calling;

  expect(sent).toStrictEqual({ jobID: 'job-1' });
  expect(drainCalls).toBe(0);
  expect(onError).not.toHaveBeenCalled();
});

test('it answers with the job id, and reports nothing, when a deadline send ends after the stop', async () => {
  let drainCalls = 0;
  const sending = Promise.withResolvers<string>();
  const onError = mock();
  const background = createBackgroundWork({ onError });

  const stopping = new AbortController();

  const logger = getLogger(['test-email-router']);

  const stubQueue: JobQueue<EmailJobPayloads> = {
    drain: () => {
      drainCalls += 1;

      return Promise.resolve({ completed: 1, failed: 0 });
    },
    readJobState: () => Promise.resolve('completed'),
    send: () => sending.promise,
    start: () => Promise.resolve(),
    stop: () => Promise.resolve(),
  };

  const router = buildEmailRouter({
    background,
    logger,
    queue: stubQueue,
    stopSignal: stopping.signal,
  });

  const calling = call(
    router.sendWelcome,
    {
      to: 'player@example.com',
      usefulUntil: new Date(Date.now() + 60_000),
      verificationCode: '123456',
      verificationURL: 'https://versidle.com/verify',
    },
    {
      context: {
        actingSessionID: null,
        actingUserID: null,
        issuer: 'app-web',
        logger,
        scope: null,
        traceID: createTraceContext().traceID,
      },
    },
  );

  stopping.abort();

  await background.stop(30_000);

  sending.resolve('job-1');

  const sent = await calling;

  expect(sent).toStrictEqual({ jobID: 'job-1' });
  expect(drainCalls).toBe(0);
  expect(onError).not.toHaveBeenCalled();
});
