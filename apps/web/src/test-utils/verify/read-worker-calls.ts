import type { Browser } from '@playwright/test';
import * as z from 'zod';
import { openWorkerSessions } from './open-worker-sessions';

const CallSchema = z.object({ path: z.string(), status: z.int() });
const WorkersSchema = z.array(z.array(CallSchema));

const CALLS_EXPRESSION = `performance.getEntriesByType('resource')
  .map((entry) => ({
    path: new URL(entry.name).pathname,
    status: entry.responseStatus,
  }))
  .filter((call) => call.path.startsWith('/api/'))`;

type WorkerCall = z.infer<typeof CallSchema>;

// The calls that each worker of every context has made to the site. A worker keeps its first 250.
export async function readWorkerCalls(
  browser: Browser,
): Promise<ReadonlyArray<ReadonlyArray<WorkerCall>>> {
  const workers = await openWorkerSessions(browser);

  try {
    const calls = await workers.evaluate(CALLS_EXPRESSION);

    return WorkersSchema.parse(calls);
  } finally {
    await workers.detach();
  }
}
