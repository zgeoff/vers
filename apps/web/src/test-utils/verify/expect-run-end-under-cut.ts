import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { readWorkerSnapshot } from './read-worker-snapshot';

export async function expectRunEndUnderCut(page: Page, activityID: string): Promise<void> {
  await expect
    .poll(
      async () => {
        const snapshot = await readWorkerSnapshot(page);

        return snapshot?.events.find(
          (event) => event.type === 'run' && event.detail.startsWith(`${activityID} `),
        )?.detail;
      },
      { intervals: [500], timeout: 120 * 1000 },
    )
    .toMatch(/ (?:completed|failed) /u);

  // the worker's first delivery attempts after the run's end land within its retry window
  await expect
    .poll(
      async () => {
        const snapshot = await readWorkerSnapshot(page);

        return snapshot?.outbox.checkpoints.find((queued) => queued.activityID === activityID)
          ?.lastFlush?.type;
      },
      { timeout: 20 * 1000 },
    )
    .toBe('transport-failure');

  await expect(page.locator('body')).toHaveAttribute('data-shown-outcome', 'true');
}
