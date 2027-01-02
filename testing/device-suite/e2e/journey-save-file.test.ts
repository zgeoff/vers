import { expect, onTestFinished, test } from 'bun:test';
import type { Page } from '@playwright/test';
import { startPlayPage } from '../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  // each item of the content drops from every enemy, not one in ten
  ctx.editScript('start-game-worker', (script) => script.replaceAll('chance:1e5', 'chance:1e6'));

  const openPath = (page: Page, path: string) => page.goto(new URL(path, ctx.world.url).href);

  return {
    ...ctx,
    openPath,
    makeAvatar: async (name: string) => {
      const page = await ctx.openDevice({ isSignedIn: false, canPlayOffline: true });

      await page.getByRole('button', { name: 'Play completely offline' }).click();
      await page.getByRole('textbox', { name: 'Name' }).fill(name);
      await page.getByRole('button', { name: 'Create Avatar' }).click();
      await page.getByRole('link', { name: 'Clear the waves' }).waitFor();

      return page;
    },
    downloadSave: async (page: Page) => {
      await page.getByRole('link', { name: 'Settings' }).click();

      const downloading = page.waitForEvent('download');

      await page.getByRole('button', { name: 'Download your save' }).click();

      const download = await downloading;

      return download.path();
    },
    chooseSave: async (page: Page, path: string) => {
      await page.getByRole('link', { name: 'Settings' }).click();
      await page.getByLabel('Save file').setInputFiles(path);
    },
  };
}

test('it takes a save with a fight open to another browser, where nothing plays until a tap', async () => {
  const ctx = await setupTest();
  const source = await ctx.makeAvatar('Sage');

  await source.getByRole('link', { name: 'Clear the waves' }).click();
  await source.getByRole('link', { name: 'Stash' }).click();
  await source.getByRole('listitem').first().waitFor({ timeout: 90_000 });

  const path = await ctx.downloadSave(source);

  // the fight that was copied from goes on
  await source.getByRole('link', { name: 'Engage' }).click();
  await source.getByRole('button', { name: 'END RUN' }).waitFor();

  const other = await ctx.openDevice({ isSignedIn: false, canPlayOffline: true });

  await other.getByRole('button', { name: 'Play completely offline' }).click();
  await ctx.chooseSave(other, path);
  await other.getByRole('button', { name: 'Load this save' }).click();

  const sage = other.getByRole('region', { name: 'Sage' });

  await sage.getByRole('button', { name: /^Sage/u }).click();
  await other.getByRole('link', { name: 'Clear the waves' }).waitFor();

  const engaged = await other.getByRole('link', { name: 'Engage' }).count();

  await other.getByRole('link', { name: 'Stash' }).click();
  await other.getByRole('listitem').first().waitFor();
  await ctx.openPath(other, '/play/explore');
  await other.getByRole('link', { name: 'Clear the waves' }).click();
  await other.getByRole('button', { name: 'END RUN' }).waitFor();

  expect(engaged).toBe(0);
  expect(ctx.faults).toStrictEqual([]);
});

test('it opens the old save or the new one whole when the page closes during a load', async () => {
  const ctx = await setupTest();
  const source = await ctx.makeAvatar('Sage');
  const path = await ctx.downloadSave(source);
  const other = await ctx.makeAvatar('Rowan');

  await ctx.chooseSave(other, path);
  await other.getByRole('button', { name: 'Load this save' }).click();

  // the loaded files are on their way to a folder of their own, beside the one that plays
  await other.waitForFunction(
    async () => {
      const storage = await navigator.storage.getDirectory();
      const names = await Array.fromAsync(storage.keys());

      return names.filter((name) => name.startsWith('vers-play-offline-')).length > 1;
    },
    undefined,
    { polling: 20 },
  );

  const context = other.context();

  const again = await context.newPage();

  await other.close();
  await ctx.openPath(again, '/play/avatars');

  const sage = again.getByRole('region', { name: 'Sage' });
  const rowan = again.getByRole('region', { name: 'Rowan' });

  await sage.or(rowan).first().waitFor();

  const names = [await sage.count(), await rowan.count()];

  expect(names).toIncludeSameMembers([0, 1]);
});

test('it refuses a picture, and keeps the avatars that were there', async () => {
  const ctx = await setupTest();
  const page = await ctx.makeAvatar('Sage');

  await page.getByRole('link', { name: 'Settings' }).click();

  await page
    .getByLabel('Save file')
    .setInputFiles({ name: 'cat.png', mimeType: 'image/png', buffer: Buffer.from('a picture') });

  await page.getByRole('button', { name: 'Load this save' }).click();
  await page.getByText('That file isn’t a vers save. Nothing was replaced.').waitFor();
  await ctx.openPath(page, '/play/avatars');
  await page.getByRole('region', { name: 'Sage' }).waitFor();

  expect(ctx.faults).toStrictEqual([]);
});
