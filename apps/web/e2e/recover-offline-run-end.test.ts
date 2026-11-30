import invariant from 'tiny-invariant';
import { expect, test } from '../src/test-utils/test';
import { createNetworkCut } from '../src/test-utils/verify/create-network-cut';
import { navigateClientRoute } from '../src/test-utils/verify/navigate-client-route';
import { openWarmedMap } from '../src/test-utils/verify/open-warmed-map';
import { playRunEndJourney } from '../src/test-utils/verify/play-run-end-journey';
import { readLiveActivityID } from '../src/test-utils/verify/read-live-activity-id';
import { readStoppedActivityIDs } from '../src/test-utils/verify/read-stopped-activity-ids';
import { readWorkerSnapshot } from '../src/test-utils/verify/read-worker-snapshot';
import { writeSnapshot } from '../src/test-utils/verify/write-snapshot';

test('it keeps a run that ends with the network cut for the page and its shared worker', async ({
  browser,
  mockActivityURL,
  page,
}, testInfo) => {
  // under software GL each click waits seconds on the live renderer, and the run plays to its end
  test.setTimeout(180 * 1000);

  await playRunEndJourney({ browser, mockActivityURL, page }, testInfo, {
    cutAt: 'before-start',
    email: 'e2e-run-end-shared-cut@qa.versidle.com',
    transport: 'shared-worker',
  });
});

test('it keeps a run started online that ends after the network is cut', async ({
  browser,
  mockActivityURL,
  page,
}, testInfo) => {
  // under software GL each click waits seconds on the live renderer, and the run plays to its end
  test.setTimeout(180 * 1000);

  await playRunEndJourney({ browser, mockActivityURL, page }, testInfo, {
    cutAt: 'mid-run',
    email: 'e2e-run-end-shared-midcut@qa.versidle.com',
    transport: 'shared-worker',
  });
});

test('it keeps a run that ends with the network cut where no SharedWorker exists', async ({
  browser,
  mockActivityURL,
  page,
}, testInfo) => {
  // under software GL each click waits seconds on the live renderer, and the run plays to its end
  test.setTimeout(180 * 1000);

  await playRunEndJourney({ browser, mockActivityURL, page }, testInfo, {
    cutAt: 'before-start',
    email: 'e2e-run-end-locks-cut@qa.versidle.com',
    transport: 'web-locks',
  });
});

test('it keeps a run started online that ends after the cut where no SharedWorker exists', async ({
  browser,
  mockActivityURL,
  page,
}, testInfo) => {
  // under software GL each click waits seconds on the live renderer, and the run plays to its end
  test.setTimeout(180 * 1000);

  await playRunEndJourney({ browser, mockActivityURL, page }, testInfo, {
    cutAt: 'mid-run',
    email: 'e2e-run-end-locks-midcut@qa.versidle.com',
    transport: 'web-locks',
  });
});

test('it delivers every run that chained on during the cut soon after the network returns', async ({
  browser,
  mockActivityURL,
  page,
}, testInfo) => {
  // under software GL each click waits seconds on the live renderer, and several runs play out
  test.setTimeout(180 * 1000);

  invariant(mockActivityURL !== undefined, 'the mock activity service holds the delivered runs');

  await openWarmedMap(page, 'e2e-run-end-chain@qa.versidle.com');
  await navigateClientRoute(page, '/explore/node/0_0');

  await page.getByRole('link', { name: 'Click to start' }).click();

  await expect(page.getByRole('button', { name: 'END RUN' })).toBeVisible();

  const activityID = await readLiveActivityID(page);

  // a fallen avatar ends the chain unless the next run starts on its own
  await navigateClientRoute(page, '/explore/current');

  const autoRetry = page.getByLabel('Auto-retry on failure');

  // the styled checkbox keeps its input out of the viewport, so the player taps its label
  await page.getByText('Auto-retry on failure', { exact: true }).click();

  await expect(autoRetry).toBeChecked();

  // the run's start reaches the server before the cut, so every later run chains onto an activity
  // the server holds as still active
  await expect
    .poll(async () => {
      const response = await fetch(`${mockActivityURL}/test/activity?id=${activityID}`);

      return response.status;
    })
    .toBe(200);

  const cut = await createNetworkCut(browser, page.context());

  await page.evaluate(() => globalThis.__versQA?.setSpeed(20));

  await expect
    .poll(
      async () => {
        const snapshot = await readWorkerSnapshot(page);

        return snapshot?.outbox.activityStarts.length ?? 0;
      },
      { intervals: [500], timeout: 120 * 1000 },
    )
    .toBeGreaterThanOrEqual(4);

  // real time again, so no new run ends while the outbox drains
  await page.evaluate(() => globalThis.__versQA?.setSpeed(1));

  const queued = await readWorkerSnapshot(page);

  invariant(queued !== null, 'the worker answers its snapshot during the cut');

  const startedDuringCut = queued.outbox.activityStarts.map((start) => start.activityID);
  const liveActivityID = queued.liveRun?.activityID;
  const endedDuringCut = [activityID, ...startedDuringCut].filter((id) => id !== liveActivityID);

  await cut.end();

  // a run admitted after its predecessor ends waits on no retry timer: the predecessor's last
  // checkpoint landing is what lets the server admit it. Soft, so the snapshot is still written
  await expect
    .configure({ soft: true })
    .poll(() => readStoppedActivityIDs(mockActivityURL), { timeout: 20 * 1000 })
    .toStrictEqual(expect.arrayContaining(endedDuringCut));

  await writeSnapshot(page, testInfo, 'reconnect-snapshot.json');
});
