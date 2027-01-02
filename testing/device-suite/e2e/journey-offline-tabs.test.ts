import { expect, onTestFinished, test } from 'bun:test';
import { startBrowserPage } from '../src/play-page/start-browser-page';

async function setupTest() {
  const ctx = await startBrowserPage();

  onTestFinished(ctx.stop);

  return ctx;
}

test('it waits in a second tab, and opens there once the first one closes', async () => {
  const ctx = await setupTest();
  const page = await ctx.openDevice({ isSignedIn: false, canPlayOffline: true });

  await page.getByRole('button', { name: 'Play completely offline' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).waitFor();

  const second = await page.context().newPage();

  await second.goto(new URL('/play', ctx.world.url).href);
  await second.getByText('Your offline game is open in another tab').waitFor();
  await page.close();
  await second.getByRole('heading', { name: 'Respite' }).waitFor();

  expect(ctx.faults).toStrictEqual([]);
});

test('it says that the game did not start, and plays after a reload that mends it', async () => {
  const ctx = await setupTest();

  // the browser keeps no copy of the broken script
  ctx.removeCopies();
  ctx.editScript('start-game-worker', () => 'throw new Error("This build is broken");');

  const page = await ctx.openDevice({ isSignedIn: false, canPlayOffline: true });

  await page.getByRole('button', { name: 'Play completely offline' }).click();
  await page.getByText('Your offline game didn’t start').waitFor();

  ctx.editScript('start-game-worker', null);

  await page.getByRole('button', { name: 'Reload' }).click();
  await page.getByRole('textbox', { name: 'Name' }).waitFor();
});
