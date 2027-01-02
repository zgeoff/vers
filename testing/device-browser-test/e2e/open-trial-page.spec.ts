import { expect } from '@playwright/test';
import { openTrialPage } from './open-trial-page';
import { test } from './test';

test.use({ baseURL: 'http://127.0.0.1:23168' });

test('it opens the trial on a new page when a navigation never answers', async ({ context }) => {
  let requests = 0;

  await context.route('**/trial.html', async (route) => {
    requests += 1;

    if (requests > 1) {
      await route.continue();
    }
  });

  const page = await openTrialPage(context, '/trial.html');

  await expect(page.getByRole('status')).toHaveText('Ready');

  expect(requests).toBe(2);
});
