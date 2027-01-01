import { expect, test } from '@playwright/test';
import { readSummary, watchSummary } from './check-visibility';
import { openNativeBrowser } from './open-native-browser';
import { restorePage } from './restore-page';
import { startActivityServer } from './start-activity-server';

for (const mode of ['sleep', 'held', 'automatic', 'offline', 'retry']) {
  test(`Activity lifecycle ${mode}`, async ({ viewport }, info) => {
    test.setTimeout(100_000);

    const server = await startActivityServer();

    try {
      const executablePath = info.project.use.launchOptions?.executablePath;

      const native = await openNativeBrowser({ executablePath, viewport });

      const context = native.context;
      const other = native.other;
      const page = native.page;
      const origin = server.url;

      try {
        await watchSummary(page, 'hidden');

        await page.goto(`${origin}activity`);

        const button = (name: string | RegExp) => page.getByRole('button', { name });

        await expect(button('Start fight')).toBeEnabled();

        if (mode === 'held') {
          await page.getByLabel('Hold proof for testing').check();
        }

        if (mode === 'offline') {
          await page.getByLabel('Disconnect during fight').uncheck();
          await context.setOffline(true);
        }

        await button('Start fight').click();

        await expect(page.locator('.preview-fight').getByText(/^0\.[1-9]/u)).toBeVisible();

        if (mode === 'retry') {
          await page.evaluate(() => {
            const clone = globalThis.structuredClone;
            const data = document.documentElement.dataset;

            data['rejectHide'] = 'yes';

            globalThis.structuredClone = <T>(value: T, options?: StructuredSerializeOptions) => {
              if (
                data['rejectHide'] === 'yes' &&
                typeof value === 'object' &&
                value &&
                'table' in value &&
                value.table === 'avatar' &&
                'value' in value
              ) {
                const rows: Iterable<unknown> = [value.value];

                for (const row of rows) {
                  if (
                    row !== null &&
                    typeof row === 'object' &&
                    'avatar' in row &&
                    row.avatar !== null &&
                    typeof row.avatar === 'object' &&
                    'summary' in row.avatar &&
                    row.avatar.summary !== null &&
                    typeof row.avatar.summary === 'object' &&
                    'absence' in row.avatar.summary &&
                    row.avatar.summary.absence !== null
                  ) {
                    data['rejected'] = 'yes';
                    throw new Error('Rejected visibility save');
                  }
                }
              }

              return clone(value, options);
            };
          });
        }

        if (mode === 'sleep' || mode === 'retry') {
          await button('Sleep device').click();

          await expect(button('Wake device')).toBeEnabled();
        }

        if (mode !== 'offline') {
          await other.bringToFront();

          await expect
            .poll(() =>
              page.evaluate(
                () => document.hidden && document.documentElement.dataset['hidden'] === 'yes',
              ),
            )
            .toBe(true);

          if (mode === 'retry') {
            await expect(page.locator('html')).toHaveAttribute('data-rejected', 'yes');

            await page.bringToFront();

            await button('Wake device').click();

            await expect(button('Retry save')).toBeEnabled();

            await button('Retry save').click();

            await expect(button('Retry save')).toBeEnabled();
            await expect(button('Start fight')).toHaveCount(0);
            await expect(page.getByText('Victory', { exact: true })).toHaveCount(0);

            await page.evaluate(() => {
              document.documentElement.dataset['rejectHide'] = 'no';
            });

            await button('Retry save').click();
          }

          if (mode === 'sleep') {
            const cutoff = async () => {
              const savedRow = await readSummary(page);

              return savedRow.absence?.cutoffMs;
            };

            await expect.poll(cutoff).toBeNull();

            const hidden = await readSummary(page);

            await page.bringToFront();

            await expect.poll(cutoff).toBeGreaterThan(0);

            const returned = await readSummary(page);

            expect(returned.absence?.id).toBe(hidden.absence?.id);

            await button('Wake device').click();

            await expect(page.getByTestId('progress')).toContainText('unsent');

            const awake = await readSummary(page);

            expect(awake.absence).toEqual(returned.absence);
          }
        }

        await expect(page.getByTestId('progress')).toContainText('unsent', { timeout: 55_000 });

        const saved = await readSummary(page);

        if (mode === 'held' || mode === 'automatic') {
          expect(saved.absence?.cutoffMs).toBeNull();

          expect(saved.closes).toEqual([
            { absenceID: saved.absence?.id, seen: false, xp: 45, state: 'unsent' },
          ]);

          await page.bringToFront();
        }

        if (mode === 'offline') {
          await context.setOffline(false);
        } else {
          await expect
            .poll(async () => {
              const row = await readSummary(page);

              return row.absence?.cutoffMs;
            })
            .toBeGreaterThan(0);

          if (mode === 'sleep') {
            await restorePage(page, origin, 'transient');

            await expect(page.getByTestId('progress')).toContainText('unsent');

            const retained = await readSummary(page);

            expect(retained.closes).toEqual(saved.closes);
          }

          await button('Reconnect').click();
        }

        if (mode === 'held') {
          await button('Resume proof').click();
        }

        const ledger = page.getByTestId('ledger');

        await expect(ledger).toHaveText('45 XP, 1 item, 0 gold', { timeout: 25_000 });

        const paid = await readSummary(page);

        if (mode === 'held' || mode === 'automatic') {
          expect(paid.closes).toEqual([
            { absenceID: saved.absence?.id, seen: false, xp: 45, state: 'paid' },
          ]);
        }

        await button('Restart device').click();

        await expect(button('Restart device')).toBeEnabled();

        const reopened = await readSummary(page);

        expect(reopened.closes).toEqual(paid.closes);

        if (mode === 'sleep') {
          await restorePage(page, origin, 'live');

          await expect(ledger).toHaveText('45 XP, 1 item, 0 gold');

          await restorePage(page, origin, 'transient');

          await expect(ledger).toHaveText('45 XP, 1 item, 0 gold');

          await restorePage(page, origin, 'expired');

          await expect(page.getByRole('link', { name: 'Start fresh' })).toBeVisible();
        }
      } finally {
        await native.stop();
      }
    } finally {
      await server.stop();
    }
  });
}
