import { expect, onTestFinished, test } from 'bun:test';
import { buildGoldContent } from '@vers/rules/fixtures';
import invariant from 'tiny-invariant';
import { startPlayPage } from '../../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  const content = buildGoldContent();

  // each enemy drops every item that it can
  const drops = content.drops.map((enemy) => ({
    enemy: enemy.enemy,
    gives: enemy.gives.map((drop) =>
      drop.kind === 'item' ? { ...drop, chance: 1_000_000 } : drop,
    ),
  }));

  await ctx.world.services.releaseContent({ ...content, drops });

  const page = await ctx.openDevice();

  // ends the run, so no later fight changes what the avatar owns
  const winSword = async () => {
    await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
    await page.getByRole('button', { name: 'Create Avatar' }).click();
    await page.getByRole('link', { name: 'Click to start' }).click();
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

    // the run's last fight took over 30 s to reach the game on a shared CI host, while three browsers
    // drew their maps in software
    await page.getByText('server has every finished fight').waitFor({ timeout: 90_000 });
  };

  const readGold = async () => {
    const [avatar] = await ctx.world.readGame((game) => game.listAvatars());

    invariant(avatar);

    const goods = await ctx.world.readGame((game) =>
      game.readGoods({ avatarID: avatar.avatarID, afterID: null }),
    );

    return goods.account.counts.find((count) => count.name === 'gold')?.amount ?? 0;
  };

  return { ...ctx, page, winSword, readGold };
}

test('it sells a sword once the player agrees, and the gold is there after a reload', async () => {
  const ctx = await setupTest();

  await ctx.winSword();
  await ctx.page.getByRole('link', { name: 'Shop' }).click();

  const offer = ctx.page.getByRole('listitem').filter({ hasText: /sword/iu }).first();

  const offered = await offer.getByText(/^\d+ gold$/u).textContent();

  const price = Number(offered?.replace(' gold', ''));

  await ctx.page
    .getByRole('button', { name: /^Sell .*sword/iu })
    .first()
    .click();

  const dialog = ctx.page.getByRole('dialog', { name: 'Shop: do you agree?' });

  await dialog.getByRole('region', { name: 'Leaves Sage' }).getByText(/sword/iu).waitFor();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await ctx.page.getByText(/^You kept/u).waitFor();

  const kept = await ctx.readGold();

  expect(kept).toBe(0);

  await ctx.page
    .getByRole('button', { name: /^Sell .*sword/iu })
    .first()
    .click();

  await dialog.getByRole('region', { name: 'Sage gets' }).getByText(`${price} Gold`).waitFor();
  await dialog.getByRole('button', { name: 'Agree' }).click();
  await ctx.page.getByText(`for ${price} gold.`).waitFor();

  const gold = ctx.page.locator('dl > div', { hasText: 'Gold' }).locator('dd');

  await gold.getByText(String(price), { exact: true }).waitFor();
  await ctx.page.goto(new URL('/play/stash', ctx.world.url).href);
  await gold.getByText(String(price), { exact: true }).waitFor();

  expect(ctx.faults).toStrictEqual([]);
});

test('it refuses a sword that the avatar wears, and asks nothing', async () => {
  const ctx = await setupTest();

  await ctx.winSword();
  await ctx.page.getByRole('link', { name: 'Avatar', exact: true }).click();
  await ctx.page.getByRole('button', { name: 'Choose weapon' }).click();
  await ctx.page.getByRole('button', { name: 'Wear' }).first().click();
  await ctx.page.getByRole('button', { name: 'Take off' }).waitFor();
  await ctx.page.getByRole('link', { name: 'Shop' }).click();

  const worn = ctx.page.getByRole('listitem').filter({ hasText: 'Worn' });

  await worn.getByRole('button', { name: 'Sell' }).click();
  await ctx.page.getByText(/^You are wearing .*Take it off on the Avatar page/u).waitFor();

  const questions = await ctx.page.getByRole('dialog', { name: 'Shop: do you agree?' }).count();
  const gold = await ctx.readGold();

  expect(questions).toBe(0);
  expect(gold).toBe(0);
});

test('it keeps the message above the buttons when the list scrolls', async () => {
  const ctx = await setupTest();

  await ctx.winSword();
  await ctx.page.getByRole('link', { name: 'Shop' }).click();

  const button = ctx.page.getByRole('button', { name: /^Sell .*sword/iu }).first();

  await button.click();

  const dialog = ctx.page.getByRole('dialog', { name: 'Shop: do you agree?' });

  await dialog.getByRole('button', { name: 'Cancel' }).click();

  const message = ctx.page.getByText(/^You kept/u);

  await message.waitFor();

  const covering = await button.evaluate((element) => {
    // the drops decide how long the list is, so this makes room to scroll any button to the top
    element.closest('ul')?.style.setProperty('padding-bottom', '200vh');
    element.scrollIntoView({ block: 'start' });

    const box = element.getBoundingClientRect();

    return document.elementFromPoint(box.x + box.width / 2, box.y + 4)?.textContent;
  });

  expect(covering).toStartWith('You kept');
});
