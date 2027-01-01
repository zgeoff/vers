import { z } from 'zod';
import { expect, test } from '../src/test-utils/test';

test('it loads the tracker once and records one pageview per client navigation', async ({
  codeSource,
  page,
}) => {
  test.skip(codeSource === 'mock', 'the mock-mode build has no tracker tag');

  const trackerRequests: Array<string> = [];
  const pageviewPaths: Array<string> = [];

  // routing the requests bypasses the memory cache, so a re-appended tracker tag counts even when
  // the browser could reuse the cached script
  await page.route('**/site.js', async (route) => {
    trackerRequests.push(route.request().url());

    await route.continue();
  });

  page.on('request', (request) => {
    if (new URL(request.url()).pathname !== '/site/api/send') {
      return;
    }

    // a pageview is the tracker's one event that carries no name
    const pageview = z
      .object({
        payload: z.object({ name: z.undefined().optional(), url: z.string() }),
        type: z.literal('event'),
      })
      .safeParse(request.postDataJSON());

    if (pageview.success) {
      pageviewPaths.push(new URL(pageview.data.payload.url).pathname);
    }
  });

  await page.goto('/');

  // a click before React commits loads the next page whole
  await page.locator('html[data-hydrated]').waitFor();

  await expect.poll(() => pageviewPaths).toStrictEqual(['/']);

  await page.getByRole('link', { name: 'Log in' }).click();

  await expect.poll(() => pageviewPaths).toStrictEqual(['/', '/login']);

  await page.getByRole('link', { name: 'Create an account' }).click();

  await expect.poll(() => pageviewPaths).toStrictEqual(['/', '/login', '/signup']);

  expect(trackerRequests).toHaveLength(1);
});
