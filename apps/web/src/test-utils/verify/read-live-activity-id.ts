import type { Page } from '@playwright/test';
import invariant from 'tiny-invariant';
import { readWorkerSnapshot } from './read-worker-snapshot';

export async function readLiveActivityID(page: Page): Promise<string> {
  const started = await readWorkerSnapshot(page);

  invariant(started?.liveRun, 'the worker started the run');

  return started.liveRun.activityID;
}
