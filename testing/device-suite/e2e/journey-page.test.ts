import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import { startPlayPage } from '../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  const page = await ctx.openPage();

  const startFight = async () => {
    await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
    await page.getByRole('button', { name: 'Create Avatar' }).click();
    await page.getByRole('link', { name: 'Click to start' }).click();
    await page.getByText('0 of 2 waves cleared').waitFor();
  };

  return { ...ctx, page, startFight };
}

test('it makes an avatar, wins a fight and shows what the game paid', async () => {
  const ctx = await setupTest();

  await ctx.startFight();
  await ctx.page.getByText('2 of 2 waves cleared').waitFor();
  await ctx.page.getByText('server has every finished fight').waitFor();
  await ctx.page.getByRole('link', { name: 'Avatar', exact: true }).click();
  await ctx.page.getByText(/XP: [1-9]/u).waitFor();

  expect(ctx.faults).toStrictEqual([]);
});

// 69
test('it plays on while the server is gone, and sends the play later', async () => {
  const ctx = await setupTest();

  await ctx.startFight();

  ctx.world.setConnected(false);

  await ctx.page.getByText('waits to be sent').waitFor();

  ctx.world.setConnected(true);

  await ctx.page.getByText('server has every finished fight').waitFor();

  // the game plays each fight again before it pays
  await waitFor(
    async () => {
      const avatars = await ctx.world.readGame((game) => game.listAvatars());

      expect(avatars[0]?.xp).toBeGreaterThanOrEqual(20);
    },
    { timeoutMs: 20_000 },
  );
});
