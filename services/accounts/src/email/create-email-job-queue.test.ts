import { expect, mock, onTestFinished, test } from 'bun:test';
import { getLogger } from '@logtape/logtape';
import * as mail from '@vers/mail-resend';
import { RESEND_ENDPOINT_URL, network, sentEmails } from '@vers/mail-resend/mocks';
import { withRootSpan } from '@vers/telemetry-otel/trace';
import { createInMemoryLogs, createInMemoryMetrics } from '@vers/test-utils/bun';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock } from '@zgeoff/testing/clock';
import { HttpResponse, http } from 'msw';
import { openTestFile } from '../test-utils/open-test-file';
import { EMAIL_JOB_DEFS, createEmailJobQueue } from './create-email-job-queue';

function setupTest() {
  const file = openTestFile();

  onTestFinished(() => {
    file.close();
  });

  const clock = createFakeClock();
  const onJobFailed = mock<(error: unknown, context: unknown) => void>();

  const queue = createEmailJobQueue({
    clock,
    emailClient: mail.createEmailClient({ apiKey: 'test-api-key', from: 'test@example.com' }),
    file,
    logger: getLogger(['test-email-job-queue']),
    onError: mock<() => void>(),
    onJobFailed,
    runInTrace: withRootSpan,
    templates: mail,
  });

  queue.start();

  return { clock, onJobFailed, queue };
}

test('it reports a failed email delivery, then delivers it on the retry', async () => {
  const ctx = setupTest();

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

  const jobID = ctx.queue.send('send-welcome', {
    to: 'player@example.com',
    usefulUntil: new Date(ctx.clock.now() + 60_000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify',
  });

  await waitFor(() => {
    expect(ctx.onJobFailed).toHaveBeenCalledExactlyOnceWith(expect.any(Error), {
      jobID,
      name: 'send-welcome',
      retriesExhausted: false,
    });
  });

  ctx.clock.advance(15_000);

  await ctx.queue.stop(1000);

  expect(sentEmails.get('player@example.com')).toMatchObject({ idempotencyKey: jobID });
});

test('it sends a welcome email whose deadline is in the future', async () => {
  const ctx = setupTest();

  ctx.queue.send('send-welcome', {
    to: 'deadline-future@example.com',
    usefulUntil: new Date(ctx.clock.now() + 60_000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify',
  });

  await ctx.queue.stop(1000);

  expect(sentEmails.get('deadline-future@example.com')).toBeDefined();
});

test('it skips a welcome email whose deadline has passed', async () => {
  const metrics = createInMemoryMetrics();
  const ctx = setupTest();

  ctx.queue.send('send-welcome', {
    to: 'deadline-past@example.com',
    usefulUntil: new Date(ctx.clock.now() - 1000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify',
  });

  await ctx.queue.stop(1000);

  expect(ctx.onJobFailed).not.toHaveBeenCalled();
  expect(sentEmails.get('deadline-past@example.com')).toBeUndefined();

  const expiredSends = await metrics.readCounterDataPoints('vers.email.expired_sends');

  expect(expiredSends).toIncludeAllPartialMembers([
    { attributes: { template: 'send-welcome' }, value: 1 },
  ]);
});

test('it skips a change-email verification whose deadline has passed', async () => {
  const metrics = createInMemoryMetrics();
  const ctx = setupTest();

  ctx.queue.send('send-change-email-verification', {
    newEmail: 'deadline-past-new@example.com',
    to: 'deadline-past@example.com',
    usefulUntil: new Date(ctx.clock.now() - 1000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify',
  });

  await ctx.queue.stop(1000);

  expect(ctx.onJobFailed).not.toHaveBeenCalled();
  expect(sentEmails.get('deadline-past@example.com')).toBeUndefined();

  const expiredSends = await metrics.readCounterDataPoints('vers.email.expired_sends');

  expect(expiredSends).toIncludeAllPartialMembers([
    { attributes: { template: 'send-change-email-verification' }, value: 1 },
  ]);
});

test('it logs a warn line for an email skipped past its deadline', async () => {
  const logs = createInMemoryLogs({ lowestLevel: 'warning' });
  const ctx = setupTest();

  ctx.queue.send('send-welcome', {
    to: 'deadline-past@example.com',
    usefulUntil: new Date(ctx.clock.now() - 1000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify',
  });

  await ctx.queue.stop(1000);

  expect(logs.records).toHaveLength(1);

  expect(logs.records[0]).toMatchObject({
    level: 'warning',
    properties: { queue: 'send-welcome' },
    rawMessage: 'email skipped past its deadline',
  });
});

test('it keeps a logger below warn quiet for an email skipped past its deadline', async () => {
  const logs = createInMemoryLogs({ lowestLevel: 'error' });
  const ctx = setupTest();

  ctx.queue.send('send-welcome', {
    to: 'deadline-past@example.com',
    usefulUntil: new Date(ctx.clock.now() - 1000),
    verificationCode: '123456',
    verificationURL: 'https://versidle.com/verify',
  });

  await ctx.queue.stop(1000);

  expect(logs.records).toBeEmpty();
});

test('it defines the deadline-bearing jobs with the timely retry schedule', () => {
  const deadlineSchedule = { retryDelayMs: 15_000, retryLimit: 4 };

  expect(EMAIL_JOB_DEFS['send-welcome']).toMatchObject(deadlineSchedule);
  expect(EMAIL_JOB_DEFS['send-change-email-verification']).toMatchObject(deadlineSchedule);
});
