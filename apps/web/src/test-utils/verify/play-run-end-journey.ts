import type { Browser, Page, TestInfo } from '@playwright/test';
import { expect } from '@playwright/test';
import invariant from 'tiny-invariant';
import { createNetworkCut } from './create-network-cut';
import { expectNoRefusalShown } from './expect-no-refusal-shown';
import { expectRunEndUnderCut } from './expect-run-end-under-cut';
import { expectServerHolds } from './expect-server-holds';
import { markOutcomeRenders } from './mark-outcome-renders';
import { navigateClientRoute } from './navigate-client-route';
import { openWarmedMap } from './open-warmed-map';
import { readLiveActivityID } from './read-live-activity-id';
import { readStoppedActivityIDs } from './read-stopped-activity-ids';
import { readWorkerSnapshot } from './read-worker-snapshot';
import { writeSnapshot } from './write-snapshot';

interface RunEndFixtures {
  readonly browser: Browser;
  readonly mockActivityURL: string | undefined;
  readonly page: Page;
}

interface RunEndJourney {
  readonly cutAt: 'before-start' | 'mid-run';
  readonly email: string;
  readonly transport: 'shared-worker' | 'web-locks';
}

export async function playRunEndJourney(
  fixtures: Readonly<RunEndFixtures>,
  testInfo: TestInfo,
  journey: Readonly<RunEndJourney>,
): Promise<void> {
  const browser = fixtures.browser;
  const mockActivityURL = fixtures.mockActivityURL;
  const page = fixtures.page;

  invariant(mockActivityURL !== undefined, 'the mock activity service holds the delivered run');

  // Android Chrome has no SharedWorker, so the tabs elect a dedicated worker through Web Locks
  if (journey.transport === 'web-locks') {
    await page.context().addInitScript(() => {
      Reflect.deleteProperty(globalThis, 'SharedWorker');
    });
  }

  await openWarmedMap(page, journey.email);
  await markOutcomeRenders(page);

  let cut =
    journey.cutAt === 'before-start' ? await createNetworkCut(browser, page.context()) : null;

  await navigateClientRoute(page, '/explore/node/0_0');

  await page.getByRole('link', { name: 'Click to start' }).click();

  await expect(page.getByRole('button', { name: 'END RUN' })).toBeVisible();

  const activityID = await readLiveActivityID(page);

  if (journey.cutAt === 'mid-run') {
    await expect
      .poll(async () => {
        const response = await fetch(`${mockActivityURL}/test/activity?id=${activityID}`);

        return response.status;
      })
      .toBe(200);
  }

  cut ??= await createNetworkCut(browser, page.context());

  const cutAt = Date.now();

  await page.evaluate(() => globalThis.__versQA?.setSpeed(20));

  await expectRunEndUnderCut(page, activityID);

  const workerFetches = await cut.readWorkerFetches();
  const ended = await readWorkerSnapshot(page);

  await writeSnapshot(page, testInfo, 'run-end-snapshot.json');

  const expectedWorkerFetches = journey.transport === 'shared-worker' ? ['failed TypeError'] : [];

  expect(workerFetches).toStrictEqual(expectedWorkerFetches);

  const exchanges = (ended?.events ?? [])
    .filter((event) => event.type === 'rpc' && event.at >= cutAt)
    .map((event) => event.detail.split(' ')[1]);

  expect(exchanges).toContain('unanswered');
  expect(exchanges).not.toContain('answered');

  await expectNoRefusalShown(page);

  await cut.end();

  await expectServerHolds(mockActivityURL, activityID);

  const endedDuringCut = (ended?.events ?? [])
    .filter((event) => event.type === 'run' && / (?:completed|failed) /u.test(event.detail))
    .map((event) => event.detail.split(' ')[0]);

  // soft, so the snapshot that explains a failure is still written
  await expect
    .configure({ soft: true })
    .poll(() => readStoppedActivityIDs(mockActivityURL), { timeout: 30 * 1000 })
    .toStrictEqual(expect.arrayContaining(endedDuringCut));

  await writeSnapshot(page, testInfo, 'reconnect-snapshot.json');
  await expectNoRefusalShown(page);
}
