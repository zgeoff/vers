import { expect } from '@playwright/test';
import type { Page } from '@playwright/test';

export async function restorePage(
  page: Page,
  origin: string,
  mode: 'open-screen' | 'live' | 'expired' | 'transient',
) {
  await page.evaluate(() => {
    delete document.documentElement.dataset['restored'];
  });

  const visit = await page.locator('meta[name=activity-visit]').getAttribute('content');

  if (mode !== 'open-screen') {
    await page.evaluate((fail) => {
      const send = globalThis.fetch;
      const root = document.documentElement;

      delete root.dataset['checking'];

      Object.defineProperty(globalThis, 'fetch', {
        configurable: true,
        writable: true,
        value: async (input: RequestInfo | URL, init?: RequestInit) => {
          if (input instanceof Request && input.url.endsWith('/api/game/listAvatars')) {
            globalThis.fetch = send;

            const response = await send(input, init);

            root.dataset['checking'] = 'yes';

            await new Promise<void>((resolve) => {
              globalThis.addEventListener(
                'release-status',
                () => {
                  resolve();
                },
                { once: true },
              );
            });

            if (fail) {
              throw new TypeError('Lost reply');
            }

            return response;
          }

          return send(input, init);
        },
      });
    }, mode === 'transient');
  }

  await page.goto(`${origin}health`);

  if (mode === 'expired') {
    const released = await page.request.post(`${origin}release`, {
      headers: { origin: new URL(origin).origin, 'x-activity-visit': visit ?? '' },
    });

    expect(released.status()).toBe(204);
  }

  await page.goBack({ waitUntil: 'commit' });

  await expect(page.locator('html')).toHaveAttribute('data-restored', 'yes');

  if (mode !== 'open-screen') {
    await expect(page.locator('html')).toHaveAttribute('data-checking', 'yes');

    try {
      await expect(page.getByTestId('ledger')).toHaveCount(0);
      await expect(page.getByRole('button')).toHaveCount(0);
      await expect(page.getByText('Checking visit…')).toBeVisible();
    } finally {
      await page.evaluate(() => globalThis.dispatchEvent(new Event('release-status')));
    }

    if (mode === 'transient') {
      const retry = page.getByRole('button', { name: 'Retry connection' });

      await expect(retry).toBeVisible();
      await expect(page.getByRole('link', { name: 'Start fresh' })).toHaveCount(0);
      await expect(page.getByTestId('ledger')).toHaveCount(0);

      await retry.click();
    }
  }
}
