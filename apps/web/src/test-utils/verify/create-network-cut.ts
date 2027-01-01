import type { Browser, BrowserContext } from '@playwright/test';
import * as z from 'zod';
import { openWorkerSessions } from './open-worker-sessions';
import { settleWithin } from './settle-within';

interface NetworkCut {
  readonly end: () => Promise<void>;
  readonly readWorkerFetches: () => Promise<ReadonlyArray<string>>;
  readonly workerCount: number;
}

const WORKER_RESTORE_MS = 2000;

const FETCH_EXPRESSION = `fetch(self.location.origin + '/', { cache: 'no-store' }).then(
  (response) => 'answered ' + response.status,
  (error) => 'failed ' + error.name,
)`;

// Playwright's offline mode never reaches a SharedWorker or a service worker, and Chrome drops a
// DevTools network emulation when the session that set it detaches, so one session holds the cut
// until `end`.
export async function createNetworkCut(
  browser: Browser,
  context: BrowserContext,
): Promise<NetworkCut> {
  await context.setOffline(true);

  const workers = await openWorkerSessions(browser);

  // A worker ends when its last page leaves the game, such as on a page load that fails offline,
  // and then never answers or has its session refused. An ended worker has no network to restore,
  // so each restore is bounded and a refusal is dropped, and `end` still brings the page online.
  const restoreWorkers = (params: object) =>
    Promise.all(
      workers
        .sendEach('Network.emulateNetworkConditions', params)
        .map((sent) => settleWithin(sent, WORKER_RESTORE_MS)),
    );

  const networkConditions = { downloadThroughput: -1, latency: 0, uploadThroughput: -1 };

  await Promise.all(workers.sendEach('Network.enable', {}));

  await Promise.all(
    workers.sendEach('Network.emulateNetworkConditions', { ...networkConditions, offline: true }),
  );

  return {
    end: async () => {
      await restoreWorkers({ ...networkConditions, offline: false });

      await workers.detach();
      await context.setOffline(false);
    },
    readWorkerFetches: async () => {
      const results = await workers.evaluate(FETCH_EXPRESSION);

      return z.array(z.string()).parse(results);
    },
    workerCount: workers.workerCount,
  };
}
