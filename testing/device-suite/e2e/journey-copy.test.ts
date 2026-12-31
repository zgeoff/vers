import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import { startPlayPage } from '../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  const page = await ctx.openDevice();

  const startFight = async () => {
    await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
    await page.getByRole('button', { name: 'Create Avatar' }).click();
    await page.getByRole('link', { name: 'Click to start' }).click();
    await page.getByText('0 of 2 waves cleared').waitFor();
  };

  const waitUntilSaved = async () => {
    await page.getByRole('link', { name: 'Settings' }).click();
    await page.getByRole('tab', { name: 'Game' }).click();
    await page.getByText('Ready offline.').waitFor();
  };

  // the browser looks for a newer build once an hour by itself
  const waitForNewer = async () => {
    await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.getRegistration('/play');

      await registration?.update();
    });

    await page.getByText('A new version of the game is ready.').waitFor();
  };

  // the name of the script tells one build from another
  const readBuild = (from: typeof page) =>
    from.locator('script[src^="/play/assets/"]').first().getAttribute('src');

  return { ...ctx, page, startFight, waitUntilSaved, waitForNewer, readBuild };
}

test('it opens and plays with no connection, and sends the play later', async () => {
  const ctx = await setupTest();

  await ctx.startFight();
  await ctx.waitUntilSaved();
  await ctx.setOnline(false);
  await ctx.page.close();

  const reopened = await ctx.page.context().newPage();

  await reopened.goto(new URL('/play', ctx.world.url).href);
  await reopened.getByText('waits to be sent').or(reopened.getByText('wait to be sent')).waitFor();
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
  const ctx = await setupTest();
  const before = await ctx.readBuild(ctx.page);

  await ctx.startFight();
  await ctx.waitUntilSaved();
  await ctx.installNewer();
  await ctx.waitForNewer();
  await ctx.page.getByRole('button', { name: 'Update' }).click();
  await ctx.page.waitForLoadState();
  await ctx.waitUntilSaved();

  const after = await ctx.readBuild(ctx.page);

  await ctx.page.getByRole('link', { name: 'Engage' }).click();
  await ctx.page.getByRole('button', { name: 'END RUN' }).waitFor();

  expect(after).not.toBe(before);
});

test('it finishes a fight on a newer version that opens for the first time with no connection', async () => {
  const ctx = await setupTest();
  const before = await ctx.readBuild(ctx.page);

  await ctx.startFight();
  await ctx.waitUntilSaved();
  await ctx.installNewer();
  await ctx.waitForNewer();

  // a page of the site that the game's saved copy leaves alone
  const other = await ctx.page.context().newPage();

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

  await other.getByText('waits to be sent').or(other.getByText('wait to be sent')).waitFor();
  await ctx.setOnline(true);
  await other.getByText('server has every finished fight').waitFor();

  expect(after).not.toBe(before);
});

test('it takes the saved copy off the browser once the setting is off', async () => {
  const ctx = await setupTest();

  await ctx.startFight();
  await ctx.waitUntilSaved();

  ctx.removeCopies();

  await ctx.page.reload();

  await waitFor(
    async () => {
      const names = await ctx.page.evaluate(() => caches.keys());

      expect(names).toStrictEqual([]);
    },
    { timeoutMs: 20_000 },
  );

  await ctx.page.getByText('server has every finished fight').waitFor();

  expect(ctx.faults).toStrictEqual([]);
});
