import { expect, onTestFinished, test } from 'bun:test';
import { startPlayPage } from '../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  // its content came with the page, so no release of the test's own content reaches it
  const dropEverything = () => {
    ctx.editScript('start-game-worker', (script) => {
      // each item of the content drops from one enemy in ten
      const parts = script.split('chance:1e5');

      expect(parts.length).toBeGreaterThan(1);

      return parts.join('chance:1e6');
    });
  };

  return { ...ctx, dropEverything };
}

test('it makes an avatar, fights, wears, sells and renames with the network off and no account', async () => {
  const ctx = await setupTest();

  ctx.dropEverything();

  const page = await ctx.openDevice({ isSignedIn: false, canPlayOffline: true });

  // the whole game is on the device once its worker runs the page
  await page.evaluate(() => navigator.serviceWorker.ready);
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
  await page.getByRole('link', { name: 'Shop' }).click();

  await page
    .getByRole('button', { name: /^Sell /u })
    .last()
    .click();

  await page.getByRole('dialog').getByRole('button', { name: 'Agree' }).click();
  await page.getByText(/ for \d+ gold\.$/u).waitFor();
  await page.goto(new URL('/play/avatars', ctx.world.url).href);

  const sage = page.getByRole('region', { name: 'Sage' });

  await sage.getByRole('button', { name: 'Rename' }).click();
  await page.getByRole('dialog').getByRole('textbox').fill('Rowan');
  await page.getByRole('dialog').getByRole('button', { name: 'Save name' }).click();
  await page.getByRole('region', { name: 'Rowan' }).waitFor();
  await page.reload();
  await page.getByRole('region', { name: 'Rowan' }).waitFor();

  const market = await page.getByRole('link', { name: 'Market' }).count();

  expect(market).toBe(0);
});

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

test('it lists the avatars of the account and of this browser together', async () => {
  const ctx = await setupTest();
  const page = await ctx.openDevice({ canPlayOffline: true });

  await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).waitFor();
  await page.goto(new URL('/play/avatars/create', ctx.world.url).href);
  await page.getByRole('radio', { name: 'Completely Offline' }).click();
  await page.getByRole('textbox', { name: 'Name' }).fill('Rowan');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).waitFor();
  await page.goto(new URL('/play/avatars', ctx.world.url).href);
  await page.getByRole('region', { name: 'Rowan' }).waitFor();
  await page.getByRole('region', { name: 'Sage' }).waitFor();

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
