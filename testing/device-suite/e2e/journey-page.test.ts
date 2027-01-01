import { expect, onTestFinished, test } from 'bun:test';
import { waitFor } from '@zgeoff/testing';
import { startPlayPage } from '../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  const page = await ctx.openDevice();

  const startFight = async () => {
    await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
    await page.getByRole('button', { name: 'Create Avatar' }).click();
    await page.getByRole('link', { name: 'Clear the waves' }).click();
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

test('it tells the site of a fight as it starts and once it is won, and never twice', async () => {
  const ctx = await setupTest();

  await ctx.startFight();
  await ctx.page.getByText('server has every finished fight').waitFor();

  // the run repeats, so the page has seen the end of the first fight by the second
  await waitFor(
    () => {
      expect(ctx.world.events.length).toBeGreaterThanOrEqual(5);
    },
    { timeoutMs: 15_000 },
  );

  const first = ctx.world.events.slice(0, 4);

  const told = new Set(ctx.world.events.map((event) => JSON.stringify(event)));

  expect(first).toStrictEqual([
    { name: 'session_started', properties: {} },
    { name: 'node_explored', properties: { nodeID: expect.any(String) } },
    {
      name: 'activity_started',
      properties: { activityID: expect.any(String), nodeID: expect.any(String) },
    },
    { name: 'activity_completed', properties: { activityID: expect.any(String) } },
  ]);

  expect(told.size).toBe(ctx.world.events.length);
});

// 10
test('it says that play stopped because the device could not save, and what to do', async () => {
  const ctx = await setupTest();

  await ctx.startFight();
  await ctx.fillDisk(ctx.page);
  await ctx.page.getByRole('heading', { name: 'This device could not save' }).waitFor();
  await ctx.page.getByRole('button', { name: 'Close' }).last().click();
  await ctx.page.getByRole('link', { name: 'Codex' }).click();

  const news = await ctx.page.getByTestId('play-news').textContent();

  expect(news).toBe(
    'This device could not save, so play has stopped. Free up storage for this site, then reload.',
  );
});

// 69
test('it plays on while the server is gone, and sends the play later', async () => {
  const ctx = await setupTest();

  await ctx.startFight();

  ctx.world.setConnected(false);

  await ctx.page.getByText('No connection to the game.').waitFor();
  await ctx.page.getByText(/^This device: saved · \d+ fight/u).waitFor();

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

// 75
test('it asks before a sign-out loses play, and signs out once the server answers', async () => {
  const ctx = await setupTest();

  await ctx.startFight();

  ctx.world.setConnected(false);

  // a first fight may still land, when it was on its way as the connection went
  await ctx.page.getByText(/^This device: saved · [2-9] fights wait/u).waitFor();

  // each fight that ends during the question adds to it, and the page then asks again
  await ctx.page.getByRole('button', { name: 'END RUN' }).click();
  await ctx.page.getByRole('link', { name: 'Settings' }).click();
  await ctx.page.getByRole('button', { name: 'Log out' }).click();
  await ctx.page.getByRole('button', { name: 'Log out anyway' }).click();
  await ctx.page.getByText('Log out didn’t finish').waitFor();

  ctx.world.setConnected(true);

  await ctx.page.getByRole('button', { name: 'Log out' }).click();
  await ctx.page.getByRole('button', { name: 'Log out anyway' }).click();
  await ctx.page.waitForURL(new URL('/', ctx.world.url).href);
  await ctx.page.goto(new URL('/play', ctx.world.url).href);
  await ctx.page.getByText('Sign in to play').waitFor();
});

// 51
test('it says that another device took the game, and plays on here once the player asks', async () => {
  const ctx = await setupTest();

  await ctx.startFight();
  await ctx.page.getByText('server has every finished fight').waitFor();
  await ctx.openDevice();

  // a browser draws the window behind another one too rarely to click in it
  await ctx.page.bringToFront();
  await ctx.page.getByText('Sage went on from there').waitFor();
  await ctx.page.getByRole('button', { name: 'Close' }).click();
  await ctx.page.getByRole('link', { name: 'Open settings or log out' }).click();
  await ctx.page.getByRole('button', { name: 'Log out' }).waitFor();
  await ctx.page.goBack();
  await ctx.page.getByRole('button', { name: 'Play here' }).click();
  await ctx.page.getByRole('button', { name: 'END RUN' }).waitFor();

  expect(ctx.faults).toStrictEqual([]);
});
