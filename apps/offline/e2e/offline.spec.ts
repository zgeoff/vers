import { expect } from '@playwright/test';
import { test } from './test';

test('both workers answer after one visit with the network off', async ({ page, context }) => {
  const errors: Array<string> = [];

  page.on('pageerror', (error) => errors.push(error.message));

  await page.goto('/');

  await expect(page.getByRole('status')).toHaveText('Game and features ready');

  await context.setOffline(true);
  await page.reload();

  await expect(page.getByRole('status')).toHaveText('Game and features ready');

  const online = await page.evaluate(() => navigator.onLine);

  expect(online).toBe(false);
  expect(errors).toStrictEqual([]);
});

test('the browser engine passes the shared file contract and reopens a checkpoint', async ({
  page,
}) => {
  // A new Playwright context with a blank document never registers the app service worker.
  await page.route('**/sqlite-test.html', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<!doctype html>' }),
  );

  await page.goto('/sqlite-test.html');

  const answer = await page.evaluate(
    () =>
      new Promise<string>((resolve, reject) => {
        const worker = new Worker('/sqlite-worker.js', { type: 'module' });

        worker.addEventListener('message', (event: MessageEvent<string>) => {
          resolve(event.data);

          worker.terminate();
        });

        worker.addEventListener('error', (event) => {
          reject(new Error(event.message));
        });
      }),
  );

  expect(answer).toBe('passed');
});
