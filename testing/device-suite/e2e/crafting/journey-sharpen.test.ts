import { expect, onTestFinished, test } from 'bun:test';
import { buildGoldContent } from '@vers/rules/fixtures';
import { openScreen } from '../../src/play-page/open-screen';
import { startPlayPage } from '../../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  const content = buildGoldContent();
  const items = content.items;

  // each enemy drops a plain sword and claws, and the recipe adds damage alone
  await ctx.world.services.releaseContent({
    ...content,
    drops: content.drops.map((enemy) => ({
      enemy: enemy.enemy,
      gives: enemy.gives.map((drop) =>
        drop.chance < 1_000_000 ? { ...drop, chance: 1_000_000 } : drop,
      ),
    })),
    items: {
      ...items,
      rarities: items.rarities.filter((rarity) => rarity.most === 0),
      crafts: items.crafts.map((craft) => ({
        name: craft.name,
        title: craft.title,
        fits: craft.fits,
        price: craft.price,
        change: { kind: 'add', affixes: ['keen'] },
      })),
    },
  });

  // with no 3D map, because the desktop page sends one message a frame, and the map slows each frame
  const page = await ctx.openDevice({ canPlayOffline: true });

  // ends the run, so no later fight changes what the avatar owns
  const winSword = async () => {
    await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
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
  };

  return { ...ctx, page, winSword };
}

test('it sharpens a sword once the player agrees, and the avatar wears it', async () => {
  const ctx = await setupTest();

  await ctx.winSword();

  await openScreen(ctx.page, 'Crafting');

  const sharpen = ctx.page.getByRole('button', { name: /^Sharpen .*sword/iu }).first();
  const dialog = ctx.page.getByRole('dialog', { name: 'Crafting: do you agree?' });

  await sharpen.click();
  await dialog.getByText(/^100%: Keen, \+[\d.]+ to \+[\d.]+ damage$/u).waitFor();
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await ctx.page.getByText(/^You left .*sword as it was/iu).waitFor();
  await sharpen.click();
  await dialog.getByRole('button', { name: 'Agree' }).click();
  await ctx.page.getByText(/^You changed .*sword, for 1 wolf claw\.$/iu).waitFor();
  await ctx.page.getByText('Just made').waitFor();

  await ctx.page
    .getByText(/^Keen: \+[\d.]+ damage$/u)
    .first()
    .waitFor();

  // the recipe adds one kind of line, which the new sword has
  await ctx.page.getByText(/sword (?:already has every kind of line|has no room)/iu).waitFor();
  await ctx.page.getByRole('link', { name: 'Avatar', exact: true }).click();
  await ctx.page.getByRole('button', { name: 'Choose weapon' }).click();

  const choice = ctx.page.getByRole('listitem').filter({ hasText: /^(?=.*sword)(?=.*Keen)/iu });

  await choice.getByRole('button', { name: 'Wear' }).click();
  await ctx.page.getByRole('button', { name: 'Take off' }).waitFor();
  await ctx.page.getByText(/^Keen: \+[\d.]+ damage$/u).waitFor();

  expect(ctx.faults).toStrictEqual([]);
});
