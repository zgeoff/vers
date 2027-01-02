import { onTestFinished, test } from 'bun:test';
import { damageBrowserSave } from '../src/play-page/damage-browser-save';
import { startBrowserPage } from '../src/play-page/start-browser-page';

async function setupTest() {
  const ctx = await startBrowserPage();

  onTestFinished(ctx.stop);

  const page = await ctx.openDevice();

  return { ...ctx, page };
}

test('it says that the game cannot start while the browser cannot read who is signed in', async () => {
  const ctx = await setupTest();

  await ctx.page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await ctx.page.getByRole('button', { name: 'Create Avatar' }).click();
  await ctx.page.getByRole('link', { name: 'Clear the waves' }).waitFor();

  const open = await ctx.closeGame(ctx.page);
  const mend = await damageBrowserSave(ctx.page.context(), ctx.world.url, 'vers-play-install');
  const page = await open();

  await page.getByRole('heading', { name: 'Your game didn’t start' }).waitFor();

  await mend();

  await page.getByRole('button', { name: 'Reload' }).click();
  await page.getByRole('link', { name: 'Avatar', exact: true }).click();
  await page.getByText(/XP: \d/u).waitFor();
});
