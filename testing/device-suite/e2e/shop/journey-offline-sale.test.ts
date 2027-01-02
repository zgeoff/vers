import { expect, onTestFinished, test } from 'bun:test';
import { openScreen } from '../../src/play-page/open-screen';
import { startPlayPage } from '../../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  return ctx;
}

test('it sells a drop with the network off and no account', async () => {
  const ctx = await setupTest();

  ctx.dropEverything();

  const page = await ctx.openDevice({ isSignedIn: false, canPlayOffline: true });

  await ctx.waitUntilSaved(page);
  await ctx.setOnline(false);
  await page.reload();
  await page.getByRole('button', { name: 'Play completely offline' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).click();
  await page.getByRole('link', { name: 'Stash' }).click();

  // the device pays the fight itself
  await page.getByRole('listitem').first().waitFor({ timeout: 90_000 });
  await page.getByRole('link', { name: 'Engage' }).click();
  await page.getByRole('button', { name: 'END RUN' }).click();
  await page.getByRole('link', { name: 'Engage' }).waitFor({ state: 'hidden' });

  await openScreen(page, 'Shop');

  await page
    .getByRole('button', { name: /^Sell /u })
    .last()
    .click();

  await page.getByRole('dialog').getByRole('button', { name: 'Agree' }).click();

  const answer = await page.getByText(/ for \d+ gold\.$/u).textContent();

  const price = / for (?<price>\d+) gold\.$/u.exec(answer ?? '')?.groups?.['price'] ?? null;

  await page.goto(new URL('/play/stash', page.url()).href);

  // the stash lists what the avatar owns only once it has read it
  const gold = page.locator('dl > div', { hasText: 'Gold' }).locator('dd');

  await gold.getByText(/^[1-9]\d*$/u).waitFor();

  const kept = await gold.textContent();

  expect(kept).toBe(price);
});
