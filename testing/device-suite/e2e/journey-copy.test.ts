import { expect, onTestFinished, test } from 'bun:test';
import { buildGoldContent, withWaves } from '@vers/rules/fixtures';
import { waitFor } from '@zgeoff/testing';
import { startBrowserPage } from '../src/play-page/start-browser-page';
import type { DeviceOptions } from '../src/play-page/types';

async function setupTest(options: DeviceOptions = {}) {
  const ctx = await startBrowserPage();

  onTestFinished(ctx.stop);

  const page = await ctx.openDevice(options);

  const startFight = async () => {
    await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
    await page.getByRole('button', { name: 'Create Avatar' }).click();
    await page.getByRole('link', { name: 'Clear the waves' }).click();
    await page.getByText('0 of 2 waves cleared').waitFor();
  };

  const waitUntilSaved = async () => {
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('tab', { name: 'Game' }).click();
    await page.getByText('Ready offline.').waitFor();
  };

  // The page looks once an hour, and the browser some time after a load. This check is refused when
  // the browser's own came first and its worker has already gone.
  const checkForNewer = () =>
    page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration('/play');

      await Promise.allSettled([registration?.update()]);
    });

  const waitForNewer = async () => {
    await checkForNewer();

    await page.getByText('A new version of the game is ready.').waitFor();
  };

  // the name of the script tells one build from another
  const readBuild = (from: typeof page) =>
    from.locator('script[src^="/play/assets/"]').first().getAttribute('src');

  // it covers the page when a fight ended while no page was open, which a slow host decides
  const closeSummary = (from: typeof page) =>
    from.addLocatorHandler(from.getByRole('dialog', { name: 'Welcome back' }), async (dialog) => {
      await dialog.getByRole('button', { name: 'Close' }).click();
    });

  await closeSummary(page);

  return {
    ...ctx,
    page,
    startFight,
    waitUntilSaved,
    checkForNewer,
    waitForNewer,
    readBuild,
    closeSummary,
  };
}

test('it opens and plays with no connection, and sends the play later', async () => {
  // the copy holds the files of the map too
  const ctx = await setupTest({ drawsMap: true });

  await ctx.startFight();
  await ctx.waitUntilSaved();
  await ctx.setOnline(false);
  await ctx.page.close();

  const reopened = await ctx.page.context().newPage();

  await reopened.goto(new URL('/play', ctx.world.url).href);
  await reopened.getByText(/^This device: saved · \d+ fight/u).waitFor();
  await ctx.setOnline(true);
  await reopened.getByText('server has every finished fight').waitFor();

  await waitFor(
    async () => {
      const avatars = await ctx.world.readGame((game) => game.listAvatars());

      expect(avatars[0]?.xp).toBeGreaterThanOrEqual(20);
    },
    { timeoutMs: 20_000 },
  );
});

test('it opens a newer version once the player asks, and the fight goes on', async () => {
  // the newer version opens the map with no connection, so its copy must hold the map's files
  const ctx = await setupTest({ drawsMap: true });
  const before = await ctx.readBuild(ctx.page);

  await ctx.startFight();
  await ctx.waitUntilSaved();

  ctx.installNewer();

  await ctx.waitForNewer();

  // the newer version is on the device already, so the button needs no connection
  await ctx.setOnline(false);
  await ctx.page.getByRole('button', { name: 'Update' }).click();

  // the older page is there for a moment after its message has gone
  await waitFor(
    async () => {
      const after = await ctx.readBuild(ctx.page);

      expect(after).not.toBe(before);
    },
    { timeoutMs: 20_000 },
  );

  await ctx.waitUntilSaved();
  await ctx.page.getByRole('link', { name: 'Engage' }).click();
  await ctx.page.getByRole('button', { name: 'END RUN' }).waitFor();

  const offers = await ctx.page.getByText('A new version of the game is ready.').count();

  expect(offers).toBe(0);
});

test('it plays on in a newer version that opens for the first time with no connection, and takes the newer rules', async () => {
  const ctx = await setupTest();
  const before = await ctx.readBuild(ctx.page);

  await ctx.startFight();
  await ctx.waitUntilSaved();

  ctx.installNewer();

  await ctx.waitForNewer();

  await ctx.world.services.releaseContent(
    withWaves(buildGoldContent(), { waveCountMin: 3, waveCountMax: 3 }),
  );

  // a page of the site that the game's saved copy leaves alone
  const other = await ctx.page.context().newPage();

  await ctx.closeSummary(other);
  await other.goto(new URL('/robots.txt', ctx.world.url).href);
  await ctx.page.close();

  // the newer build takes over once no page of the older one is open
  await waitFor(
    async () => {
      const isWaiting = await other.evaluate(async () => {
        const registration = await navigator.serviceWorker.getRegistration('/play');

        return registration?.waiting !== null;
      });

      expect(isWaiting).toBe(false);
    },
    { timeoutMs: 20_000 },
  );

  await ctx.setOnline(false);
  await other.goto(new URL('/play', ctx.world.url).href);

  const after = await ctx.readBuild(other);

  await other.getByText(/^This device: saved · \d+ fight/u).waitFor();
  await ctx.setOnline(true);
  await other.getByText('server has every finished fight').waitFor();
  await other.getByRole('link', { name: 'Engage' }).click();
  await other.getByText('of 3 waves cleared').waitFor();
  await other.getByRole('link', { name: 'Settings' }).click();
  await other.getByRole('tab', { name: 'Game' }).click();
  await other.getByText('Content 2').waitFor();

  expect(after).not.toBe(before);
});

test('it takes the saved copy off the browser once the setting is off', async () => {
  const ctx = await setupTest();

  await ctx.startFight();
  await ctx.waitUntilSaved();

  ctx.removeCopies();

  await ctx.checkForNewer();

  // the older worker may outlive its files for a while, and make an empty set
  const readSavedFiles = () =>
    ctx.page.evaluate(async () => {
      const files: Array<string> = [];

      for (const name of await caches.keys()) {
        const set = await caches.open(name);
        const requests = await set.keys();

        files.push(...requests.map((request) => request.url));
      }

      return files;
    });

  await waitFor(
    async () => {
      const files = await readSavedFiles();

      expect(files).toStrictEqual([]);
    },
    { timeoutMs: 20_000 },
  );

  // it loads the page no more, because Playwright's debugger can hold Chromium's older worker, and
  // such a load then never ends
  expect(ctx.faults).toStrictEqual([]);
});
