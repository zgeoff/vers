import { expect, onTestFinished, test } from 'bun:test';
import { buildGoldContent } from '@vers/rules/fixtures';
import { openScreen } from '../../src/play-page/open-screen';
import { startPlayPage } from '../../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  const content = buildGoldContent();

  // each enemy drops every item that it can, and the gold to buy one
  const drops = content.drops.map((enemy) => ({
    enemy: enemy.enemy,
    gives: [
      ...enemy.gives.map((drop) => (drop.kind === 'item' ? { ...drop, chance: 1_000_000 } : drop)),
      {
        kind: 'count' as const,
        name: 'gold',
        needs: null,
        least: 50,
        most: 50,
        chance: 1_000_000,
      },
    ],
  }));

  await ctx.world.services.releaseContent({ ...content, drops });

  // Opens the market in a browser of the player's own, with what one fight gave them. It ends the run,
  // so no later fight changes what they own.
  const openMarket = async (accountID: string, name: string) => {
    const page = await ctx.openDevice({ accountID, canPlayOffline: true });

    await page.getByRole('textbox', { name: 'Name' }).fill(name);
    await page.getByRole('button', { name: 'Create Avatar' }).click();
    await page.getByRole('link', { name: 'Clear the waves' }).click();
    await page.getByText('0 of 2 waves cleared').waitFor();
    await page.getByRole('link', { name: 'Stash' }).click();

    // the game replays the fight before it pays, which took over 30 s on a shared CI host
    await page
      .getByRole('listitem')
      .filter({ hasText: 'sword' })
      .first()
      .waitFor({ timeout: 90_000 });

    await page.getByRole('link', { name: 'Engage' }).click();
    await page.getByRole('button', { name: 'END RUN' }).click();
    await page.getByRole('link', { name: 'Engage' }).waitFor({ state: 'hidden' });

    await openScreen(page, 'Market');

    await page.getByRole('region', { name: 'Your items' }).getByText(/sword/iu).first().waitFor();

    return page;
  };

  return { ...ctx, openMarket };
}

test('it sells a sword from one player to another, and tells each of them', async () => {
  const ctx = await setupTest();

  // a browser draws the window behind another one too rarely to click in it, so one player acts at a
  // time, in front
  const seller = await ctx.openMarket('simulator', 'Sage');
  const buyer = await ctx.openMarket('neighbour', 'Rowan');

  await seller.bringToFront();

  await seller
    .getByRole('button', { name: /^Sell .*sword/iu })
    .first()
    .click();

  await seller.getByRole('textbox', { name: 'Price in gold' }).fill('30');
  await seller.getByRole('button', { name: 'Put up for sale' }).click();

  const question = { name: 'Market: do you agree?' };

  await seller
    .getByRole('dialog', question)
    .getByText(/set aside, for sale at 30 Gold/u)
    .waitFor();

  await seller.getByRole('button', { name: 'Agree' }).click();

  await seller
    .getByRole('region', { name: 'Your listings' })
    .getByText(/^30 gold/u)
    .waitFor();

  await buyer.bringToFront();

  // the page asks for the offers again as it opens
  await buyer.reload();

  await buyer
    .getByRole('button', { name: /^Buy .*sword/iu })
    .first()
    .click();

  const purchase = buyer.getByRole('dialog', question);

  await purchase.getByRole('region', { name: 'Leaves Rowan' }).getByText('30 Gold').waitFor();
  await purchase.getByRole('region', { name: 'Rowan gets' }).getByText(/sword/iu).waitFor();
  await purchase.getByText(/^Sage sells /u).waitFor();
  await purchase.getByRole('button', { name: 'Agree' }).click();
  await buyer.getByText(/^You bought .* for 30 gold/u).waitFor();
  await seller.bringToFront();
  await seller.reload();

  await seller
    .getByRole('region', { name: 'Your listings' })
    .getByText('Sold for 30 gold')
    .waitFor();

  expect(ctx.faults).toStrictEqual([]);
});
