import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';
import { openTrialPage } from './open-trial-page';
import { test } from './test';

test.use({ baseURL: 'http://127.0.0.1:23168' });

test('it opens the trial on a new page when a navigation never answers', async ({ context }) => {
  let stalled: Page | undefined;

  await context.route('**/trial.html', async (route) => {
    if (stalled === undefined) {
      stalled = route.request().frame().page();

      return;
    }

    await route.continue();
  });

  const page = await openTrialPage(context, '/trial.html');

  await expect(page.getByRole('status')).toHaveText('Ready');

  expect(stalled).toBeDefined();
  expect(page).not.toBe(stalled);
});

test('it gives a stalled navigation its time back', async ({ context }) => {
  const before = test.info().timeout;
  let requests = 0;

  await context.route('**/trial.html', async (route) => {
    requests += 1;

    if (requests > 1) {
      await route.continue();
    }
  });

  await openTrialPage(context, '/trial.html');

  expect(test.info().timeout).toBeGreaterThan(before);
});
