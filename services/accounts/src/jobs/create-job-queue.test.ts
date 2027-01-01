import { expect, expectTypeOf, mock, onTestFinished, test } from 'bun:test';
import { findTraceContext, withRootSpan } from '@vers/telemetry-otel/trace';
import { waitFor } from '@zgeoff/testing';
import { createFakeClock } from '@zgeoff/testing/clock';
import invariant from 'tiny-invariant';
import * as z from 'zod';
import { openTestFile } from '../test-utils/open-test-file';
import { createJobQueue } from './create-job-queue';
import type { JobQueue } from './create-job-queue';
import { defineJobs } from './define-jobs';

function setupTest() {
  const file = openTestFile();

  onTestFinished(() => {
    file.close();
  });

  return {
    clock: createFakeClock({ startMs: 1000 }),
    file,
    runInTrace: withRootSpan,
    schema: z.object({ to: z.string() }),
  };
}

test('it hands a sent job and its id to the handler without waiting for the next check', async () => {
  const ctx = setupTest();
  const received = mock((_payload: unknown, _context: unknown) => Promise.resolve());

  const queue = createJobQueue(
    defineJobs({
      email: { retryDelayMs: 1000, retryLimit: 0, schema: ctx.schema },
    }),
    {
      ...ctx,
      handlers: { email: received },
      onError: mock<() => void>(),
      onJobFailed: mock<() => void>(),
    },
  );

  queue.start();

  const jobID = queue.send('email', { to: 'a@example.com' });

  await queue.stop(1000);

  expect(received.mock.calls).toStrictEqual([[{ to: 'a@example.com' }, { jobID }]]);
});

test('it never sends a delivered job again', async () => {
  const ctx = setupTest();
  const received = mock(() => Promise.resolve());

  const queue = createJobQueue(
    defineJobs({
      email: { retryDelayMs: 1000, retryLimit: 5, schema: ctx.schema },
    }),
    {
      ...ctx,
      handlers: { email: received },
      onError: mock<() => void>(),
      onJobFailed: mock<() => void>(),
    },
  );

  queue.start();
  queue.send('email', { to: 'a@example.com' });

  await queue.stop(1000);

  queue.start();
  ctx.clock.advance(60_000);

  await queue.stop(1000);

  expect(received).toHaveBeenCalledOnce();
});

test('it starts one attempt for a job that is still running at the next checks', async () => {
  const ctx = setupTest();
  const sending = Promise.withResolvers<void>();
  const received = mock(() => sending.promise);

  const queue = createJobQueue(
    defineJobs({
      email: { retryDelayMs: 1000, retryLimit: 5, schema: ctx.schema },
    }),
    {
      ...ctx,
      handlers: { email: received },
      onError: mock<() => void>(),
      onJobFailed: mock<() => void>(),
    },
  );

  queue.start();
  queue.send('email', { to: 'a@example.com' });
  ctx.clock.advance(20_000);
  sending.resolve();

  await queue.stop(1000);

  expect(received).toHaveBeenCalledOnce();
});

test('it sends a job that was stored before the queue started', async () => {
  const ctx = setupTest();
  const received = mock((_payload: unknown) => Promise.resolve());

  const defs = defineJobs({
    email: { retryDelayMs: 1000, retryLimit: 0, schema: ctx.schema },
  });

  const stopped = createJobQueue(defs, {
    ...ctx,
    handlers: { email: () => Promise.reject(new Error('the stopped queue sends nothing')) },
    onError: mock<() => void>(),
    onJobFailed: mock<() => void>(),
  });

  stopped.send('email', { to: 'a@example.com' });

  const queue = createJobQueue(defs, {
    ...ctx,
    handlers: { email: received },
    onError: mock<() => void>(),
    onJobFailed: mock<() => void>(),
  });

  queue.start();

  await queue.stop(1000);

  expect(received).toHaveBeenCalledExactlyOnceWith({ to: 'a@example.com' }, expect.toBeObject());
});

test('it throws on a payload that fails its schema', () => {
  const ctx = setupTest();

  const queue = createJobQueue(
    defineJobs({
      email: { retryDelayMs: 1000, retryLimit: 0, schema: ctx.schema },
    }),
    {
      ...ctx,
      handlers: { email: () => Promise.resolve() },
      onError: mock<() => void>(),
      onJobFailed: mock<() => void>(),
    },
  );

  expect(() => {
    Reflect.apply(queue.send, queue, ['email', { to: 42 }]);
  }).toThrow(z.ZodError);
});

test('it refuses a payload that its schema rejects at compile time', () => {
  type Send = JobQueue<{ email: { to: string } }>['send'];

  expectTypeOf<{ to: number }>().not.toExtend<Parameters<Send>[1]>();
  expectTypeOf<{ to: string }>().toExtend<Parameters<Send>[1]>();
});

test('it doubles the wait before each retry of a failed job, then gives up', async () => {
  const ctx = setupTest();
  const attemptedAtMs: Array<number> = [];
  const failures: Array<unknown> = [];

  const queue = createJobQueue(
    defineJobs({
      email: { retryDelayMs: 10_000, retryLimit: 2, schema: ctx.schema },
    }),
    {
      ...ctx,
      handlers: {
        email: () => {
          attemptedAtMs.push(ctx.clock.now());

          return Promise.reject(new Error('always fails'));
        },
      },
      onError: mock<() => void>(),
      onJobFailed: (_error, context) => {
        failures.push(context);
      },
    },
  );

  queue.start();

  const jobID = queue.send('email', { to: 'a@example.com' });

  await waitFor(() => {
    expect(failures).toHaveLength(1);
  });

  ctx.clock.advance(10_000);

  await waitFor(() => {
    expect(failures).toHaveLength(2);
  });

  ctx.clock.advance(20_000);

  await waitFor(() => {
    expect(failures).toHaveLength(3);
  });

  ctx.clock.advance(600_000);

  await queue.stop(1000);

  expect(attemptedAtMs).toStrictEqual([1000, 11_000, 31_000]);

  expect(failures).toStrictEqual([
    { jobID, name: 'email', retriesExhausted: false },
    { jobID, name: 'email', retriesExhausted: false },
    { jobID, name: 'email', retriesExhausted: true },
  ]);
});

test('it fails an attempt that has no answer after a minute', async () => {
  const ctx = setupTest();
  const onJobFailed = mock<(error: unknown, context: unknown) => void>();

  const queue = createJobQueue(
    defineJobs({
      email: { retryDelayMs: 1000, retryLimit: 0, schema: ctx.schema },
    }),
    {
      ...ctx,
      handlers: { email: () => new Promise(() => {}) },
      onError: mock<() => void>(),
      onJobFailed,
    },
  );

  queue.start();

  const jobID = queue.send('email', { to: 'a@example.com' });

  ctx.clock.advance(60_000);

  await queue.stop(1000);

  expect(onJobFailed).toHaveBeenCalledExactlyOnceWith(new Error('no answer within 60000 ms'), {
    jobID,
    name: 'email',
    retriesExhausted: true,
  });
});

test('it fails a job whose stored payload no longer parses, and never calls its handler', async () => {
  const ctx = setupTest();
  const received = mock(() => Promise.resolve());
  const onJobFailed = mock<(error: unknown, context: unknown) => void>();

  const writer = createJobQueue(
    defineJobs({
      email: { retryDelayMs: 1000, retryLimit: 0, schema: ctx.schema },
    }),
    {
      ...ctx,
      handlers: { email: () => Promise.resolve() },
      onError: mock<() => void>(),
      onJobFailed: mock<() => void>(),
    },
  );

  const jobID = writer.send('email', { to: 'a@example.com' });
  const laterSchema = z.object({ retries: z.number(), to: z.string() });

  const reader = createJobQueue(
    defineJobs({ email: { retryDelayMs: 1000, retryLimit: 0, schema: laterSchema } }),
    { ...ctx, handlers: { email: received }, onError: mock<() => void>(), onJobFailed },
  );

  reader.start();

  await reader.stop(1000);

  expect(received).not.toHaveBeenCalled();

  expect(onJobFailed).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ message: 'job "email" payload failed schema validation' }),
    { jobID, name: 'email', retriesExhausted: true },
  );
});

test('it names the job that is still running when a stop times out', async () => {
  const ctx = setupTest();

  const queue = createJobQueue(
    defineJobs({
      email: { retryDelayMs: 1000, retryLimit: 0, schema: ctx.schema },
    }),
    {
      ...ctx,
      handlers: { email: () => new Promise(() => {}) },
      onError: mock<() => void>(),
      onJobFailed: mock<() => void>(),
    },
  );

  queue.start();

  const jobID = queue.send('email', { to: 'a@example.com' });
  const stopping = queue.stop(10);

  ctx.clock.advance(10);

  await expect(stopping).resolves.toStrictEqual({ unfinished: [`email ${jobID}`] });
});

test('it runs each job inside its own trace context', async () => {
  const ctx = setupTest();
  const traceIDs: Array<string | undefined> = [];

  const queue = createJobQueue(
    defineJobs({
      email: { retryDelayMs: 1000, retryLimit: 0, schema: ctx.schema },
    }),
    {
      ...ctx,
      handlers: {
        email: () => {
          traceIDs.push(findTraceContext()?.traceID);

          return Promise.resolve();
        },
      },
      onError: mock<() => void>(),
      onJobFailed: mock<() => void>(),
    },
  );

  queue.start();
  queue.send('email', { to: 'a@example.com' });
  queue.send('email', { to: 'b@example.com' });

  await queue.stop(1000);

  const [firstTraceID, secondTraceID] = traceIDs;

  invariant(firstTraceID !== undefined, 'the first job ran inside a trace context');
  invariant(secondTraceID !== undefined, 'the second job ran inside a trace context');

  expect(firstTraceID).not.toBe(secondTraceID);
});
