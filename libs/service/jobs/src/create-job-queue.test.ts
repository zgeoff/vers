import { expect, expectTypeOf, onTestFinished, test } from 'bun:test';
import { createDatabaseFromTemplate } from '@vers/service-test-utils/bun';
import { findTraceContext } from '@vers/service-utils';
import { waitFor } from '@zgeoff/testing';
import { Kysely, PostgresDialect } from 'kysely';
import { Pool } from 'pg';
import { PgBoss } from 'pg-boss';
import invariant from 'tiny-invariant';
import * as z from 'zod';
import { createJobQueue } from './create-job-queue';
import type { JobQueue } from './create-job-queue';
import { defineJobs } from './define-jobs';

test('it delivers a sent job to its handler via drain', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const defs = defineJobs({ email: { schema: z.object({ to: z.string() }) } });
  const received: Array<{ to: string }> = [];

  const queue = createJobQueue(defs, {
    connectionString,
    handlers: {
      email: (payload) => {
        received.push(payload);

        return Promise.resolve();
      },
    },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  await queue.send('email', { to: 'a@example.com' });

  const result = await queue.drain();

  expect(result).toStrictEqual({ completed: 1, failed: 0 });
  expect(received).toStrictEqual([{ to: 'a@example.com' }]);
});

test('it returns the job id drain hands the handler', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const defs = defineJobs({ email: { schema: z.object({ to: z.string() }) } });
  const receivedJobIDs: Array<string> = [];

  const queue = createJobQueue(defs, {
    connectionString,
    handlers: {
      email: (_payload, context) => {
        receivedJobIDs.push(context.jobID);

        return Promise.resolve();
      },
    },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  const jobID = await queue.send('email', { to: 'a@example.com' });

  await queue.drain();

  expect(receivedJobIDs).toStrictEqual([jobID]);
});

test('it enqueues transactionally: a committed send drains and a rolled-back send never appears', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const defs = defineJobs({ email: { schema: z.object({ to: z.string() }) } });

  const queue = createJobQueue(defs, {
    connectionString,
    handlers: { email: () => Promise.resolve() },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  const pool = new Pool({ connectionString });
  const db = new Kysely<Record<string, never>>({ dialect: new PostgresDialect({ pool }) });

  onTestFinished(() => db.destroy());

  await db.transaction().execute(async (trx) => {
    await queue.send('email', { to: 'committed@example.com' }, { trx });
  });

  const committed = await queue.drain();

  expect(committed).toStrictEqual({ completed: 1, failed: 0 });

  await db
    .transaction()
    .execute(async (trx) => {
      await queue.send('email', { to: 'rolled-back@example.com' }, { trx });

      throw new Error('rollback');
    })
    .catch((error: unknown) => {
      if (!(error instanceof Error) || error.message !== 'rollback') {
        throw error;
      }
    });

  const rolledBack = await queue.drain();

  expect(rolledBack).toStrictEqual({ completed: 0, failed: 0 });
});

test('it rejects a send whose payload fails the schema', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const defs = defineJobs({ email: { schema: z.object({ to: z.string() }) } });

  const queue = createJobQueue(defs, {
    connectionString,
    handlers: { email: () => Promise.resolve() },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  const sent: unknown = Reflect.apply(queue.send, queue, ['email', { to: 42 }]);

  await expect(sent).rejects.toMatchObject({ name: 'ZodError' });
});

test('it refuses a payload that its schema rejects at compile time', () => {
  type Send = JobQueue<{ email: { to: string } }>['send'];

  expectTypeOf<{ to: number }>().not.toExtend<Parameters<Send>[1]>();
  expectTypeOf<{ to: string }>().toExtend<Parameters<Send>[1]>();
});

test('it retries a failed job after its retry delay', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const defs = defineJobs({
    email: { retryDelay: 2, retryLimit: 2, schema: z.object({ to: z.string() }) },
  });

  let attempts = 0;

  const queue = createJobQueue(defs, {
    connectionString,
    handlers: {
      email: () => {
        attempts += 1;

        if (attempts === 1) {
          return Promise.reject(new Error('first attempt fails'));
        }

        return Promise.resolve();
      },
    },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  await queue.send('email', { to: 'a@example.com' });

  const firstDrain = await queue.drain();

  expect(firstDrain).toStrictEqual({ completed: 0, failed: 1 });

  const beforeDelay = await queue.drain();

  expect(beforeDelay).toStrictEqual({ completed: 0, failed: 0 });

  // the failed job sits out its retry delay before a drain can fetch it again
  const afterDelay = await waitFor(
    async () => {
      const drained = await queue.drain();

      expect(drained).toStrictEqual({ completed: 1, failed: 0 });

      return drained;
    },
    { timeoutMs: 3000 },
  );

  expect(afterDelay).toStrictEqual({ completed: 1, failed: 0 });
  expect(attempts).toBe(2);
});

test('it retries a failed job on an exponential backoff schedule when the definition opts in', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const defs = defineJobs({
    email: {
      retryBackoff: true,
      retryDelay: 1,
      retryLimit: 2,
      schema: z.object({ to: z.string() }),
    },
  });

  let attempts = 0;

  const queue = createJobQueue(defs, {
    connectionString,
    handlers: {
      email: () => {
        attempts += 1;

        if (attempts === 1) {
          return Promise.reject(new Error('first attempt fails'));
        }

        return Promise.resolve();
      },
    },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  await queue.send('email', { to: 'a@example.com' });

  const firstDrain = await queue.drain();

  expect(firstDrain).toStrictEqual({ completed: 0, failed: 1 });

  // the failed job sits out its exponential backoff delay before a drain can fetch it again
  const afterBackoff = await waitFor(
    async () => {
      const drained = await queue.drain();

      expect(drained).toStrictEqual({ completed: 1, failed: 0 });

      return drained;
    },
    { timeoutMs: 3000 },
  );

  expect(afterBackoff).toStrictEqual({ completed: 1, failed: 0 });
  expect(attempts).toBe(2);
});

test('it dead-letters a job that exhausts its retry limit when the definition opts in', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const schema = z.object({ to: z.string() });

  const defs = defineJobs({
    'email.dead': { schema },
    email: { deadLetter: true, retryLimit: 0, schema },
  });

  const deadLettered: Array<{ to: string }> = [];

  const queue = createJobQueue(defs, {
    connectionString,
    handlers: {
      'email.dead': (payload) => {
        deadLettered.push(payload);

        return Promise.resolve();
      },
      email: () => Promise.reject(new Error('always fails')),
    },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  await queue.send('email', { to: 'a@example.com' });

  const drained = await queue.drain('email');

  expect(drained).toStrictEqual({ completed: 0, failed: 1 });

  const drainedDead = await queue.drain('email.dead');

  expect(drainedDead).toStrictEqual({ completed: 1, failed: 0 });
  expect(deadLettered).toStrictEqual([{ to: 'a@example.com' }]);
});

test('it applies a changed definition policy to a queue an earlier start created', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const schema = z.object({ to: z.string() });

  const earlier = createJobQueue(
    defineJobs({
      email: { deadLetter: true, retryBackoff: true, retryDelay: 30, retryLimit: 5, schema },
    }),
    { connectionString, handlers: { email: () => Promise.resolve() } },
  );

  await earlier.start();
  await earlier.stop();

  const queue = createJobQueue(
    defineJobs({
      email: {
        deadLetter: true,
        expireInSeconds: 60,
        retryBackoff: true,
        retryDelay: 15,
        retryLimit: 4,
        schema,
      },
    }),
    { connectionString, handlers: { email: () => Promise.resolve() } },
  );

  await queue.start();

  onTestFinished(() => queue.stop());

  const pool = new Pool({ connectionString });

  onTestFinished(() => pool.end());

  const email = await pool.query(
    `SELECT dead_letter, expire_seconds, retry_backoff, retry_delay, retry_limit
     FROM pgboss.queue WHERE name = 'email'`,
  );

  expect(email.rows).toStrictEqual([
    {
      dead_letter: 'email.dead',
      expire_seconds: 60,
      retry_backoff: true,
      retry_delay: 15,
      retry_limit: 4,
    },
  ]);
});

test('it restores the pg-boss default policy to an existing queue whose definition drops its options', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const schema = z.object({ to: z.string() });

  const earlier = createJobQueue(
    defineJobs({
      email: { expireInSeconds: 60, retryBackoff: true, retryDelay: 15, retryLimit: 4, schema },
    }),
    { connectionString, handlers: { email: () => Promise.resolve() } },
  );

  await earlier.start();
  await earlier.stop();

  const queue = createJobQueue(defineJobs({ email: { schema } }), {
    connectionString,
    handlers: { email: () => Promise.resolve() },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  const boss = new PgBoss(connectionString);

  await boss.start();

  onTestFinished(() => boss.stop());

  await boss.createQueue('bare');

  const pool = new Pool({ connectionString });

  onTestFinished(() => pool.end());

  const policyQuery = `SELECT expire_seconds, retry_backoff, retry_delay, retry_limit
     FROM pgboss.queue WHERE name = $1`;

  const bare = await pool.query(policyQuery, ['bare']);
  const email = await pool.query(policyQuery, ['email']);

  expect(email.rows).toStrictEqual(bare.rows);
  expect(bare.rows).toHaveLength(1);
});

test('it fails a job whose stored payload no longer parses', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const looseDefs = defineJobs({ email: { retryLimit: 0, schema: z.object({ to: z.string() }) } });

  const writer = createJobQueue(looseDefs, {
    connectionString,
    handlers: { email: () => Promise.resolve() },
  });

  await writer.start();

  onTestFinished(() => writer.stop());

  await writer.send('email', { to: 'a@example.com' });

  const strictDefs = defineJobs({
    email: { retryLimit: 0, schema: z.object({ retries: z.number(), to: z.string() }) },
  });

  const received: Array<unknown> = [];

  const reader = createJobQueue(strictDefs, {
    connectionString,
    handlers: {
      email: (payload) => {
        received.push(payload);

        return Promise.resolve();
      },
    },
  });

  await reader.start();

  onTestFinished(() => reader.stop());

  const result = await reader.drain();

  expect(result).toStrictEqual({ completed: 0, failed: 1 });
  expect(received).toBeEmpty();
});

test('it invokes onJobFailed with retriesExhausted reflecting whether this attempt dead-letters', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const defs = defineJobs({
    email: { retryDelay: 1, retryLimit: 1, schema: z.object({ to: z.string() }) },
  });

  const failures: Array<{ jobID: string; name: string; retriesExhausted: boolean }> = [];

  const queue = createJobQueue(defs, {
    connectionString,
    handlers: { email: () => Promise.reject(new Error('always fails')) },
    onJobFailed: (_error, context) => {
      failures.push({
        jobID: context.jobID,
        name: context.name,
        retriesExhausted: context.retriesExhausted,
      });
    },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  const jobID = await queue.send('email', { to: 'a@example.com' });

  await queue.drain();

  // the failed job sits out its one-second retry delay before a drain can fetch it again
  await waitFor(
    async () => {
      await queue.drain();

      expect(failures).toHaveLength(2);
    },
    { timeoutMs: 3000 },
  );

  expect(failures).toStrictEqual([
    { jobID, name: 'email', retriesExhausted: false },
    { jobID, name: 'email', retriesExhausted: true },
  ]);
});

test('it invokes onJobFailed with a descriptive error when a stored payload no longer parses', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const looseDefs = defineJobs({ email: { retryLimit: 0, schema: z.object({ to: z.string() }) } });

  const writer = createJobQueue(looseDefs, {
    connectionString,
    handlers: { email: () => Promise.resolve() },
  });

  await writer.start();

  onTestFinished(() => writer.stop());

  const jobID = await writer.send('email', { to: 'a@example.com' });

  const strictDefs = defineJobs({
    email: { retryLimit: 0, schema: z.object({ retries: z.number(), to: z.string() }) },
  });

  const failures: Array<{ jobID: string; message: string; retriesExhausted: boolean }> = [];

  const reader = createJobQueue(strictDefs, {
    connectionString,
    handlers: { email: () => Promise.resolve() },
    onJobFailed: (error, context) => {
      invariant(error instanceof Error, 'the schema-parse-failure branch reports an Error');

      failures.push({
        jobID: context.jobID,
        message: error.message,
        retriesExhausted: context.retriesExhausted,
      });
    },
  });

  await reader.start();

  onTestFinished(() => reader.stop());

  await reader.drain();

  expect(failures).toStrictEqual([
    { jobID, message: 'job "email" payload failed schema validation', retriesExhausted: true },
  ]);
});

test('it runs each drained job inside its own trace context', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const defs = defineJobs({ email: { schema: z.object({ to: z.string() }) } });
  const traceIDs: Array<string | undefined> = [];

  const queue = createJobQueue(defs, {
    connectionString,
    handlers: {
      email: () => {
        traceIDs.push(findTraceContext()?.traceID);

        return Promise.resolve();
      },
    },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  await queue.send('email', { to: 'a@example.com' });
  await queue.send('email', { to: 'b@example.com' });
  await queue.drain();

  expect(traceIDs).toHaveLength(2);

  const [firstTraceID, secondTraceID] = traceIDs;

  invariant(firstTraceID !== undefined, 'the first job ran inside a trace context');
  invariant(secondTraceID !== undefined, 'the second job ran inside a trace context');

  expect(firstTraceID).not.toBe(secondTraceID);
});

test('it reports created for a sent job before any drain touches it', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const defs = defineJobs({ email: { schema: z.object({ to: z.string() }) } });

  const queue = createJobQueue(defs, {
    connectionString,
    handlers: { email: () => Promise.resolve() },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  const jobID = await queue.send('email', { to: 'a@example.com' });

  await expect(queue.readJobState('email', jobID)).resolves.toBe('created');
});

test('it reports completed for a job a drain finished', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const defs = defineJobs({ email: { schema: z.object({ to: z.string() }) } });

  const queue = createJobQueue(defs, {
    connectionString,
    handlers: { email: () => Promise.resolve() },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  const jobID = await queue.send('email', { to: 'a@example.com' });

  await queue.drain();

  await expect(queue.readJobState('email', jobID)).resolves.toBe('completed');
});

test('it reports retry for a job sitting out its retry delay', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const defs = defineJobs({
    email: { retryDelay: 30, retryLimit: 1, schema: z.object({ to: z.string() }) },
  });

  const queue = createJobQueue(defs, {
    connectionString,
    handlers: { email: () => Promise.reject(new Error('always fails')) },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  const jobID = await queue.send('email', { to: 'a@example.com' });

  await queue.drain();

  await expect(queue.readJobState('email', jobID)).resolves.toBe('retry');
});

test('it reports undefined for a job id no queue holds', async () => {
  const connectionString = await createDatabaseFromTemplate();

  const defs = defineJobs({ email: { schema: z.object({ to: z.string() }) } });

  const queue = createJobQueue(defs, {
    connectionString,
    handlers: { email: () => Promise.resolve() },
  });

  await queue.start();

  onTestFinished(() => queue.stop());

  await expect(
    queue.readJobState('email', '00000000-0000-0000-0000-000000000000'),
  ).resolves.toBeUndefined();
});
