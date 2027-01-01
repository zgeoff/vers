import { expect, test } from '@playwright/test';
import { openNativeBrowser } from '../open-native-browser';
import { restorePage } from '../restore-page';
import { startActivityServer } from '../start-activity-server';

test('Shop drops an open sale when the page leaves, and finishes a sent one', async ({
  viewport,
}, info) => {
  test.setTimeout(100_000);

  const server = await startActivityServer();

  try {
    const executablePath = info.project.use.launchOptions?.executablePath;

    const native = await openNativeBrowser({ executablePath, viewport });

    const context = native.context;
    const page = native.page;
    const origin = server.url;

    try {
      const button = (name: string | RegExp) => page.getByRole('button', { name });
      const ledger = page.getByTestId('ledger');

      await page.goto(`${origin}activity`);
      await page.getByLabel('Disconnect during fight').uncheck();

      await button('Start fight').click();

      await expect(ledger).toHaveText('45 XP, 1 item, 0 gold', { timeout: 55_000 });

      await button('Shop').click();

      await expect(button(/^Sell /u)).toBeEnabled();

      await context.setOffline(true);

      const refetch = page.waitForResponse('**/api/features/callFeature');

      await context.setOffline(false);

      const background = await refetch;

      expect(background.request().headers()['x-activity-background']).toBe('1');

      const backgroundCookie = await background.headerValue('set-cookie');

      expect(backgroundCookie).toBeNull();

      await button(/^Sell /u).click();

      await expect(button('Confirm')).toBeVisible();

      await restorePage(page, origin, 'open-screen');

      await expect(button('Confirm')).toHaveCount(0);

      await button(/^Sell /u).click();

      await expect(button('Confirm')).toBeVisible();

      const entered = Promise.withResolvers<void>();
      const resume = Promise.withResolvers<void>();

      await page.route(
        '**/api/features/callFeature',
        async (route) => {
          entered.resolve();

          await resume.promise;

          await route.continue();
        },
        { times: 1 },
      );

      await button('Confirm').click();
      await entered.promise;
      await button('Back to Activity').click();

      const afterBack = page.waitForResponse('**/api/game/readRewards');

      resume.resolve();

      const renewed = await afterBack;

      expect(renewed.request().headers()['x-activity-background']).toBeUndefined();

      const renewedCookie = await renewed.headerValue('set-cookie');

      expect(renewedCookie).toContain('Max-Age=900');

      await expect(ledger).toHaveText('45 XP, 0 items, 20 gold');

      await page.unrouteAll();

      await restorePage(page, origin, 'live');

      await expect(ledger).toHaveText('45 XP, 0 items, 20 gold');

      await restorePage(page, origin, 'transient');

      await expect(ledger).toHaveText('45 XP, 0 items, 20 gold');
    } finally {
      await native.stop();
    }
  } finally {
    await server.stop();
  }
});
