import { expect } from '@playwright/test';
import { test } from './test';

test.use({ baseURL: 'http://127.0.0.1:23168' });

test('the trial page comes without the header that stalls WebKit', async ({ request }) => {
  const response = await request.get('/trial.html');

  expect({
    status: response.status(),
    opener: response.headers()['cross-origin-opener-policy'],
  }).toStrictEqual({ status: 200, opener: undefined });
});

test('the next tab checks all answered writes after the first closes during a save', async ({
  page,
  context,
}) => {
  await page.goto('/trial.html');
  await page.getByRole('button', { name: 'Arm' }).click();

  await expect(page.getByRole('status')).toHaveText('Kill now');

  const next = await context.newPage();

  await next.goto(page.url());

  await expect(next.getByRole('status')).toHaveText('Waiting for other tab');

  await page.close();
  await next.getByRole('button', { name: 'Recover' }).click();

  await expect(next.getByRole('status')).toHaveText('Recovered 100');
});

test('a replacement worker reopens the same trial immediately', async ({ page }) => {
  await page.goto('/trial.html');
  await page.getByRole('button', { name: 'Run suite' }).click();

  await expect(page.getByRole('status')).toHaveText('Suite passed');

  await page.getByRole('button', { name: 'Arm' }).click();

  await expect(page.getByRole('status')).toHaveText('Kill now');

  await page.getByRole('button', { name: 'Restart worker' }).click();

  await expect(page.getByRole('status')).toHaveText('Recovered 100');
});

test('it fails recovery without the matching writes', async ({ page }) => {
  await page.goto('/trial.html');
  await page.getByRole('button', { name: 'Recover' }).click();

  await expect(page.getByRole('status')).toHaveText('Failed');
});

for (const [elapsedMs, expected] of [
  [599_999, 'Under 10 minutes'],
  [600_000, 'Recovered after background'],
] as const) {
  test(`it reports a simulated background interval of ${elapsedMs} ms`, async ({ page }) => {
    await page.clock.setFixedTime(1_000_000);
    await page.goto('/trial.html');
    await page.getByRole('button', { name: 'Background' }).click();

    await expect(page.getByRole('status')).toHaveText(
      'Move Safari to the background for 10 minutes',
    );

    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: true, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await page.clock.setFixedTime(1_000_000 + elapsedMs);

    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: false, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    await expect(page.getByRole('status')).toHaveText(expected);
  });
}

test('a tab can start without Promise.withResolvers', async ({ page }) => {
  await page.addInitScript(() => {
    Reflect.deleteProperty(Promise, 'withResolvers');
  });

  await page.goto('/trial.html');

  await expect(page.getByRole('status')).toHaveText('Ready');
});

test('a restored tab waits again if another tab took the lock', async ({ page, context }) => {
  await page.goto('/trial.html');

  await expect(page.getByRole('status')).toHaveText('Ready');

  const next = await context.newPage();

  await next.goto(page.url());

  await expect(next.getByRole('status')).toHaveText('Waiting for other tab');

  await page.evaluate(() => {
    globalThis.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  });

  await expect(next.getByRole('status')).toHaveText('Ready');

  await page.evaluate(() => {
    globalThis.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  });

  await expect(page.getByRole('status')).toHaveText('Waiting for other tab');
  await expect(page.getByRole('button', { name: 'Arm' })).toBeDisabled();

  await next.close();

  await expect(page.getByRole('status')).toHaveText('Ready');
});

test('a background reply cannot enable a tab after it gave up the lock', async ({ page }) => {
  await page.goto('/trial.html');
  await page.getByRole('button', { name: 'Background' }).click();

  await expect(page.getByRole('status')).toHaveText('Move Safari to the background for 10 minutes');

  await page.evaluate(() => {
    globalThis.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));

    for (const hidden of [true, false]) {
      Object.defineProperty(document, 'hidden', { value: hidden, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    }
  });

  await expect(page.getByRole('button', { name: 'Arm' })).toBeDisabled();
});
