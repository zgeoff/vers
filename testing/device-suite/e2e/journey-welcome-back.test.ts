import { expect, onTestFinished, test } from 'bun:test';
import { buildQuickContent } from '../src/play-page/build-quick-content';
import { startPlayPage } from '../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  const content = buildQuickContent();

  // each enemy drops every item that it can
  const drops = content.drops.map((enemy) => ({
    enemy: enemy.enemy,
    gives: enemy.gives.map((drop) =>
      drop.kind === 'item' ? { ...drop, chance: 1_000_000 } : drop,
    ),
  }));

  // four hits each, and too weak to win
  const archetypes = content.encounter.archetypes.map((enemy) => ({
    ...enemy,
    baseLife: 60,
    skills: enemy.skills.map((skill) => ({ ...skill, leastMilli: 1000, mostMilli: 1000 })),
  }));

  await ctx.world.services.releaseContent({
    ...content,
    drops,
    encounter: { ...content.encounter, archetypes },
  });

  const page = await ctx.openDevice();

  return { ...ctx, page };
}

test('it keeps the way out of the welcome back in its place while the rewards arrive', async () => {
  const ctx = await setupTest();

  await ctx.page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await ctx.page.getByRole('button', { name: 'Create Avatar' }).click();
  await ctx.page.getByRole('link', { name: 'Clear the waves' }).click();
  await ctx.page.getByText('0 of 2 waves cleared').waitFor();

  ctx.world.setConnected(false);

  const open = await ctx.closeGame(ctx.page);

  // fault: the game is closed for longer than the fight lasts
  await Bun.sleep(16_000);

  const reopened = await open();

  const dialog = reopened.getByRole('dialog', { name: 'Welcome back' });
  const close = dialog.getByRole('button', { name: 'Close' });

  await dialog.getByText('the rewards come later').waitFor({ timeout: 30_000 });

  const before = await close.boundingBox();

  ctx.world.setConnected(true);

  await dialog.getByRole('listitem').first().waitFor({ timeout: 60_000 });

  const after = await close.boundingBox();

  expect(before).not.toBeNull();
  expect(after).toStrictEqual(before);
});
