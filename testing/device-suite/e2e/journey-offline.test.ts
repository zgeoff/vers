import { expect, onTestFinished, test } from 'bun:test';
import { openScreen } from '../src/play-page/open-screen';
import { startPlayPage } from '../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  return ctx;
}

test('it makes an avatar, fights, wears, sells and renames with the network off and no account', async () => {
  const ctx = await setupTest();

  ctx.dropEverything();

  const page = await ctx.openDevice({ isSignedIn: false, canPlayOffline: true });

  await ctx.waitUntilSaved(page);
  await ctx.setOnline(false);
  await page.reload();
  await page.getByRole('button', { name: 'Play completely offline' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).waitFor();
  await page.getByRole('link', { name: 'Clear the waves' }).click();
  await page.getByRole('link', { name: 'Stash' }).click();

  // the device pays the fight itself
  await page.getByRole('listitem').first().waitFor({ timeout: 90_000 });
  await page.getByRole('link', { name: 'Engage' }).click();
  await page.getByRole('button', { name: 'END RUN' }).click();
  await page.getByRole('link', { name: 'Engage' }).waitFor({ state: 'hidden' });
  await page.getByRole('link', { name: 'Avatar', exact: true }).click();
  await page.getByRole('button', { name: 'Choose weapon' }).click();
  await page.getByRole('button', { name: 'Wear' }).first().click();
  await page.getByRole('button', { name: 'Take off' }).waitFor();

  await openScreen(page, 'Shop');

  await page
    .getByRole('button', { name: /^Sell /u })
    .last()
    .click();

  await page.getByRole('dialog').getByRole('button', { name: 'Agree' }).click();
  await page.getByText(/ for \d+ gold\.$/u).waitFor();
  await page.goto(new URL('/play/avatars', page.url()).href);

  const sage = page.getByRole('region', { name: 'Sage' });

  await sage.getByRole('button', { name: 'Rename' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Rowan');
  await page.getByRole('dialog').getByRole('button', { name: 'Save name' }).click();
  await page.getByRole('region', { name: 'Rowan' }).waitFor();
  await page.reload();
  await page.getByRole('region', { name: 'Rowan' }).waitFor();

  const oldNames = await sage.count();

  expect(oldNames).toBe(0);
});

test('it lists the avatars of the account and of this device together', async () => {
  const ctx = await setupTest();
  const page = await ctx.openDevice({ canPlayOffline: true });

  await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).waitFor();
  await page.goto(new URL('/play/avatars/create', page.url()).href);
  await page.getByRole('radio', { name: 'Completely Offline' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Rowan');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).waitFor();
  await page.goto(new URL('/play/avatars', page.url()).href);
  await page.getByRole('region', { name: 'Rowan' }).waitFor();
  await page.getByRole('region', { name: 'Sage' }).waitFor();

  expect(ctx.faults).toStrictEqual([]);
});
