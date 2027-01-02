import { expect, onTestFinished, test } from 'bun:test';
import { buildGoldContent } from '@vers/rules/fixtures';
import { startPlayPage } from '../../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  await ctx.world.services.releaseContent(buildGoldContent());

  // with no 3D map, because the desktop page sends one message a frame, and the map slows each frame
  const page = await ctx.openDevice({ canPlayOffline: true });

  await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).waitFor();

  const gold = page.locator('dl > div', { hasText: 'Gold' }).locator('dd');

  return { ...ctx, page, gold };
}

test('it takes two quests, watches them count, and is paid for each once', async () => {
  const ctx = await setupTest();

  const page = ctx.page;

  await page.getByRole('link', { name: 'Quests' }).click();
  await page.getByRole('button', { name: 'Take: Kill 5 wolves' }).click();
  await page.getByText('0 of 5 killed since you took it').waitFor();
  await page.getByRole('button', { name: /^Take: Bring back/u }).click();

  // the mark reached the device, so the next fight can drop a head
  await page.getByText(/^The hunt is on/u).waitFor();
  await page.getByRole('button', { name: /^Hand in: Bring back/u }).click();
  await page.getByText(/^You don't have what/u).waitFor();
  await page.goto(new URL('/play/explore/node/0_0', page.url()).href);
  await page.getByRole('link', { name: 'Clear the waves' }).click();
  await page.getByText(/waves cleared/u).waitFor();
  await page.getByRole('link', { name: 'Quests' }).click();

  // the game replays each fight before it pays, which took over 30 s on a shared CI host
  await page.getByText('5 of 5 killed since you took it').waitFor({ timeout: 90_000 });
  await page.getByText('Wolf head: 1 of 1').waitFor({ timeout: 90_000 });
  await page.getByRole('button', { name: 'Claim: Kill 5 wolves' }).click();
  await page.getByText(/^You finished “Kill 5 wolves” and got 25 gold/u).waitFor();
  await ctx.gold.getByText('25', { exact: true }).waitFor();
  await page.getByRole('button', { name: /^Hand in: Bring back/u }).click();

  const dialog = page.getByRole('dialog', { name: 'Quests: do you agree?' });

  await dialog.getByRole('region', { name: 'Leaves Sage' }).getByText('1 Wolf head').waitFor();
  await dialog.getByRole('button', { name: 'Agree' }).click();
  await ctx.gold.getByText('125', { exact: true }).waitFor();
  await page.goto(new URL('/play/quests', page.url()).href);
  await ctx.gold.getByText('125', { exact: true }).waitFor();

  const done = await page.getByText('Done', { exact: true }).count();

  expect(done).toBe(2);
  expect(ctx.faults).toStrictEqual([]);
});
