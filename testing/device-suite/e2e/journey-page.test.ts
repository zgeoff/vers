import { expect, onTestFinished, test } from 'bun:test';
import { buildGoldContent } from '@vers/rules/fixtures';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { openScreen } from '../src/play-page/open-screen';
import { readWaitingFights } from '../src/play-page/read-waiting-fights';
import { startPlayPage } from '../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  const page = await ctx.openDevice();

  const startFight = async (player = page) => {
    await player.getByRole('textbox', { name: 'Name' }).fill('Sage');
    await player.getByRole('button', { name: 'Create Avatar' }).click();
    await player.getByRole('link', { name: 'Clear the waves' }).click();
    await player.getByText('0 of 2 waves cleared').waitFor();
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

test('it opens the screen that the player presses while another one still opens', async () => {
  const ctx = await setupTest();

  await ctx.startFight();

  // each feature adds a button below these two, which can push the ones after it out of the window
  const avatar = await ctx.page.getByRole('link', { name: 'Avatar', exact: true }).boundingBox();
  const stash = await ctx.page.getByRole('link', { name: 'Stash' }).boundingBox();

  invariant(avatar && stash, 'The navigation shows no links');

  // the mouse presses at once, where a click of a link would wait until it can be reached
  await ctx.page.mouse.click(avatar.x + 10, avatar.y + 10);
  await ctx.page.mouse.click(stash.x + 10, stash.y + 10);
  await ctx.page.getByRole('heading', { name: 'Stash' }).waitFor();

  expect(ctx.faults).toStrictEqual([]);
});

test('it plays without the map in a browser that cannot draw it, and says what the map needs', async () => {
  const ctx = await setupTest();
  const page = await ctx.openDevice({ accountID: 'neighbour', hasGraphics: false });

  await ctx.startFight(page);
  await page.getByRole('link', { name: 'Explore' }).click();
  await page.getByText(/^The map needs WebGL2/u).waitFor();

  await openScreen(page, 'Stash');

  await page.getByRole('heading', { name: 'Stash' }).waitFor();

  expect(ctx.faults).toStrictEqual([]);
});

test('it gives a screen the whole width of a phone, above the menu', async () => {
  const ctx = await setupTest();

  await ctx.page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await ctx.page.getByRole('button', { name: 'Create Avatar' }).click();
  await ctx.page.getByRole('link', { name: 'Clear the waves' }).waitFor();
  await ctx.page.setViewportSize({ width: 390, height: 844 });
  await ctx.page.getByRole('link', { name: 'Stash' }).waitFor({ state: 'hidden' });

  await openScreen(ctx.page, 'Stash');

  const screen = ctx.page.getByRole('dialog', { name: 'Game panel' });
  const menu = ctx.page.getByRole('navigation', { name: 'Game navigation' });

  // the screen slides in, and is still on its way at first
  await waitFor(async () => {
    expect([await screen.boundingBox(), await menu.boundingBox()]).toStrictEqual([
      { x: 0, y: 0, width: 390, height: 764 },
      { x: 0, y: 764, width: 390, height: 80 },
    ]);
  });
});

test.each([
  { width: 1440, height: 900, fontPx: 16 },
  { width: 1280, height: 720, fontPx: 16 },
  { width: 390, height: 844, fontPx: 16 },
  { width: 390, height: 844, fontPx: 20 },
])('it keeps each menu button whole at $width by $height and $fontPx px letters', async (size) => {
  const ctx = await setupTest();

  await ctx.page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await ctx.page.getByRole('button', { name: 'Create Avatar' }).click();
  await ctx.page.getByRole('link', { name: 'Clear the waves' }).waitFor();

  // a player can choose larger letters in the browser
  await ctx.page.evaluate((fontPx) => {
    document.documentElement.style.fontSize = `${fontPx}px`;
  }, size.fontPx);

  await ctx.page.setViewportSize({ width: size.width, height: size.height });

  // the settings stay on screen, and a screen that folds is still one press further
  await ctx.page.getByRole('link', { name: 'Settings' }).click();

  await openScreen(ctx.page, 'Codex');

  await ctx.page.getByRole('heading', { name: 'Codex' }).waitFor();

  const cut = await ctx.page.evaluate(() =>
    [...document.querySelectorAll('nav > *')]
      .filter((element) => {
        const box = element.getBoundingClientRect();

        return (
          box.left < 0 ||
          box.top < 0 ||
          box.right > window.innerWidth ||
          box.bottom > window.innerHeight
        );
      })
      .map((element) => element.textContent),
  );

  expect(cut).toStrictEqual([]);
});

test('it closes the rest of the menu alone when the player presses Escape', async () => {
  const ctx = await setupTest();

  await ctx.page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await ctx.page.getByRole('button', { name: 'Create Avatar' }).click();
  await ctx.page.getByRole('link', { name: 'Clear the waves' }).waitFor();
  await ctx.page.setViewportSize({ width: 390, height: 844 });
  await ctx.page.getByRole('link', { name: 'Stash' }).waitFor({ state: 'hidden' });

  await openScreen(ctx.page, 'Stash');

  await ctx.page.getByRole('heading', { name: 'Stash' }).waitFor();

  const codex = ctx.page.getByRole('link', { name: 'Codex' });

  await ctx.page.getByRole('button', { name: 'More' }).click();
  await codex.waitFor();
  await ctx.page.keyboard.press('Escape');
  await codex.waitFor({ state: 'hidden' });

  const isStashOpen = await ctx.page.getByRole('heading', { name: 'Stash' }).isVisible();

  expect(isStashOpen).toBe(true);
});

test('it draws each life bar at the number above it, in every frame', async () => {
  const ctx = await setupTest();

  await ctx.startFight();

  const read = await ctx.page.evaluate(
    () =>
      new Promise<{ readonly shown: number; readonly wrong: ReadonlyArray<string> }>((resolve) => {
        const shown = new Set<string>();

        const wrong: Array<string> = [];

        const readFrame = () => {
          for (const label of document.querySelectorAll('span')) {
            const life = /^(?<left>\d+) \/ (?<most>\d+)$/u.exec(label.textContent)?.groups;
            const track = label.parentElement?.nextElementSibling;
            const fill = track?.firstElementChild;

            if (life && track && fill) {
              const width = (fill.getBoundingClientRect().width / track.clientWidth) * 100;
              const due = (Number(life['left']) / Number(life['most'])) * 100;

              shown.add(label.textContent);

              // the browser rounds a width to a part of a pixel
              if (Math.abs(width - due) > 0.5) {
                wrong.push(`${label.textContent} at ${Math.round(width)}%`);
              }
            }
          }

          if (shown.size > 4) {
            resolve({ shown: shown.size, wrong });
          } else {
            requestAnimationFrame(readFrame);
          }
        };

        readFrame();
      }),
  );

  expect(read).toStrictEqual({ shown: expect.any(Number), wrong: [] });
});

test('it tells the site of a fight as it starts and once it is won, and never twice', async () => {
  const ctx = await setupTest();

  const content = buildGoldContent();
  const [waves] = content.activities;

  invariant(waves, 'The content has no fight');

  // the test watches two fights, and would spend ten seconds on their starts alone
  await ctx.world.services.releaseContent({
    ...content,
    activities: [{ ...waves, startCostMs: 1000 }],
  });

  await ctx.startFight();
  await ctx.page.getByText('server has every finished fight').waitFor();

  // the run repeats, so the page has seen the end of the first fight by the end of the second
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
  await ctx.setDiskFull(ctx.page, true);
  await ctx.page.getByRole('heading', { name: 'This device could not save' }).waitFor();
  await ctx.page.getByRole('button', { name: 'Close' }).last().click();

  await openScreen(ctx.page, 'Codex');

  const news = await ctx.page.getByTestId('play-news').textContent();

  expect(news).toBe(
    'This device could not save, so play has stopped. Free up storage on this device, then open the game again.',
  );
});

// 10
test('it keeps each fight won before the disk was full, and pays for it once the game opens again', async () => {
  const ctx = await setupTest();

  await ctx.startFight();

  ctx.world.setConnected(false);

  // this device alone has these fights, and too little time passes to win as many again
  await ctx.page.getByText(/^This device: saved · [3-9] fights wait/u).waitFor();

  const won = await readWaitingFights(ctx.page);

  await ctx.setDiskFull(ctx.page, true);
  await ctx.page.getByRole('heading', { name: 'This device could not save' }).waitFor();
  await ctx.setDiskFull(ctx.page, false);

  const open = await ctx.closeGame(ctx.page);
  const page = await open();

  // the server takes a later fight only after each one before it
  const kept = await readWaitingFights(page);

  ctx.world.setConnected(true);

  await page.getByText('server has every finished fight').waitFor();

  expect(kept).toBeGreaterThanOrEqual(won);

  // the game plays each fight again before it pays
  await waitFor(
    async () => {
      const avatars = await ctx.world.readGame((game) => game.listAvatars());

      expect(avatars[0]?.xp).toBeGreaterThanOrEqual(kept * 20);
    },
    { timeoutMs: 20_000 },
  );
});

test('it says that the save cannot open, and plays after a reload once the damage is gone', async () => {
  const ctx = await setupTest();

  await ctx.startFight();
  await ctx.page.getByText('2 of 2 waves cleared').waitFor();
  await ctx.page.getByText('server has every finished fight').waitFor();

  const open = await ctx.closeGame(ctx.page);
  const mend = await ctx.damageSave(ctx.page);
  const page = await open();

  const title = page.getByRole('heading', { name: 'Your game didn’t start' });

  await title.waitFor();
  await page.getByRole('button', { name: 'Reload' }).click();
  await title.waitFor();

  await mend();

  await page.getByRole('button', { name: 'Reload' }).click();
  await page.getByRole('link', { name: 'Avatar', exact: true }).click();

  // the server has what this device lost
  await page.getByText(/XP: [1-9]/u).waitFor();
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
  await ctx.waitForSignOut(ctx.page);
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
