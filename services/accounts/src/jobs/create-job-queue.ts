import { createId } from '@paralleldrive/cuid2';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { createBackgroundWork } from '@zgeoff/std';
import invariant from 'tiny-invariant';
import type { AccountsTables } from '../tables/accounts.generated';
import { queries } from '../tables/queries';
import type { JobDef, JobDefMap, JobPayloads } from './types';

const CHECK_INTERVAL_MS = 5000;

export interface JobQueue<TPayloads extends JobPayloads> {
  readonly start: () => void;
  readonly stop: (timeoutMs: number) => Promise<{ readonly unfinished: ReadonlyArray<string> }>;
  readonly send: <TName extends keyof TPayloads & string>(
    name: TName,
    payload: Readonly<TPayloads[TName]>,
  ) => string;
}

interface JobContext {
  readonly jobID: string;
}

export interface JobFailureContext {
  readonly jobID: string;
  readonly name: string;
  readonly retriesExhausted: boolean;
}

type JobHandler<TPayload extends object> = (
  payload: Readonly<TPayload>,
  context: Readonly<JobContext>,
) => Promise<void>;

type JobHandlerMap<TPayloads extends JobPayloads> = {
  readonly [TName in keyof TPayloads]: JobHandler<TPayloads[TName]>;
};

// each attempt is a trace of its own, because no request waits for it
export type RunInTrace = (name: string, run: () => Promise<void>) => Promise<void>;

export interface CreateJobQueueConfig<TPayloads extends JobPayloads> {
  readonly clock: Clock;
  readonly file: SQLiteFile;
  readonly handlers: JobHandlerMap<TPayloads>;
  readonly onError: (error: unknown) => void;
  readonly onJobFailed: (error: unknown, context: Readonly<JobFailureContext>) => void;
  readonly runInTrace: RunInTrace;
}

// the config parameter is a NoInfer site: the job set infers from the definitions alone, so a
// handler that omits its payload parameter cannot widen every job's payload type to object
export function createJobQueue<TPayloads extends JobPayloads>(
  defs: JobDefMap<TPayloads>,
  config: Readonly<CreateJobQueueConfig<NoInfer<TPayloads>>>,
): JobQueue<TPayloads> {
  const jobs = collectJobs(defs, config.handlers);

  const running = new Set<string>();

  const background = createBackgroundWork({ clock: config.clock, onError: config.onError });
  let started = false;
  let cancelCheck: (() => void) | undefined;

  const startDueJobs = (): void => {
    if (!started) {
      return;
    }

    const due = config.file.read(
      queries
        .selectFrom('accounts_emails')
        .selectAll()
        .where('due_at_ms', '<=', config.clock.now())
        .orderBy('created_at_ms'),
    );

    for (const row of due) {
      if (!running.has(row.id)) {
        running.add(row.id);

        background.run(`${row.name} ${row.id}`, async () => {
          try {
            await runJob(config, jobs.get(row.name), row);
          } finally {
            running.delete(row.id);
          }
        });
      }
    }
  };

  const checkAndSchedule = (): void => {
    cancelCheck = config.clock.schedule(checkAndSchedule, CHECK_INTERVAL_MS);

    try {
      startDueJobs();
    } catch (error) {
      config.onError(error);
    }
  };

  return {
    start: () => {
      started = true;

      checkAndSchedule();
    },
    stop: (timeoutMs) => {
      started = false;
      cancelCheck?.();

      return background.stop(timeoutMs);
    },
    send: (name, payload) => {
      const def = defs[name];
      const nowMs = config.clock.now();

      const row = {
        id: createId(),
        name,
        payload_json: JSON.stringify(def.schema.parse(payload)),
        failures: 0,
        due_at_ms: nowMs,
        created_at_ms: nowMs,
      };

      config.file.run((tx) => {
        tx.all(queries.insertInto('accounts_emails').values(row));
      });

      startDueJobs();

      return row.id;
    },
  };
}

interface Job {
  readonly policy: Pick<JobDef, 'retryDelayMs' | 'retryLimit'>;
  readonly run: (payloadJSON: string, context: JobContext) => Promise<void>;
}

function collectJobs<TPayloads extends JobPayloads>(
  defs: JobDefMap<TPayloads>,
  handlers: JobHandlerMap<TPayloads>,
): ReadonlyMap<string, Job> {
  const jobs = new Map<string, Job>();

  for (const name in defs) {
    if (Object.hasOwn(defs, name)) {
      const def = defs[name];
      const handler = handlers[name];

      jobs.set(name, {
        policy: def,
        run: (payloadJSON, context) => {
          const parsed = def.schema.safeParse(JSON.parse(payloadJSON));

          if (!parsed.success) {
            throw new Error(`job "${name}" payload failed schema validation`, {
              cause: parsed.error,
            });
          }

          return handler(parsed.data, context);
        },
      });
    }
  }

  return jobs;
}

function runJob(
  config: Readonly<
    Pick<CreateJobQueueConfig<never>, 'clock' | 'file' | 'onJobFailed' | 'runInTrace'>
  >,
  job: Job | undefined,
  row: Readonly<AccountsTables['accounts_emails']>,
): Promise<void> {
  return config.runInTrace(`job.${row.name}`, async () => {
    try {
      invariant(job, `job "${row.name}" is not defined`);

      await waitWithin(config.clock, job.run(row.payload_json, { jobID: row.id }));
    } catch (error) {
      const delayMs = pickRetryDelay(job?.policy, row.failures);

      // reported before the write so a failing write can never mask the cause
      config.onJobFailed(error, {
        jobID: row.id,
        name: row.name,
        retriesExhausted: delayMs === null,
      });

      const change =
        delayMs === null
          ? queries.deleteFrom('accounts_emails').where('id', '=', row.id)
          : queries
              .updateTable('accounts_emails')
              .set({ failures: row.failures + 1, due_at_ms: config.clock.now() + delayMs })
              .where('id', '=', row.id);

      config.file.run((tx) => {
        tx.all(change);
      });

      return;
    }

    config.file.run((tx) => {
      tx.all(queries.deleteFrom('accounts_emails').where('id', '=', row.id));
    });
  });
}

const ATTEMPT_LIMIT_MS = 60_000;

async function waitWithin(clock: Clock, attempt: Promise<void>): Promise<void> {
  const limit = Promise.withResolvers<never>();

  const cancelLimit = clock.schedule(() => {
    limit.reject(new Error(`no answer within ${ATTEMPT_LIMIT_MS} ms`));
  }, ATTEMPT_LIMIT_MS);

  try {
    await Promise.race([attempt, limit.promise]);
  } finally {
    cancelLimit();
  }
}

function pickRetryDelay(policy: Job['policy'] | undefined, failures: number): number | null {
  return policy === undefined || failures >= policy.retryLimit
    ? null
    : policy.retryDelayMs * 2 ** failures;
}
