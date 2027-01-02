import { expect, onTestFinished, test } from 'bun:test';
import { withStages } from '@vers/rules/fixtures';
import { buildQuickContent } from '../src/play-page/build-quick-content';
import { startPlayPage } from '../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  const content = buildQuickContent();

  // each wolf lives through a few hits, and is too weak to win
  const archetypes = content.encounter.archetypes.map((enemy) => ({
    ...enemy,
    baseLife: 60,
    skills: enemy.skills.map((skill) => ({ ...skill, leastMilli: 1000, mostMilli: 1000 })),
  }));

  const weak = { ...content, encounter: { ...content.encounter, archetypes } };

  await ctx.world.services.releaseContent({
    ...weak,
    activities: [
      ...content.activities,
      {
        id: 'map-holdout',
        title: 'Hold out',
        startCostMs: 1000,
        maximumMs: 60_000,
        stages: [{ kind: 'arrivals', everyMs: 2000, lastsMs: 9000 }],
      },
    ],
  });

  // a run of two stages, whose enemies drop every item that they can
  const releaseLongerRun = () => {
    const drops = weak.drops.map((enemy) => ({
      enemy: enemy.enemy,
      gives: enemy.gives.map((drop) =>
        drop.kind === 'item' ? { ...drop, chance: 1_000_000 } : drop,
      ),
    }));

    return ctx.world.services.releaseContent(withStages({ ...weak, drops }, [1, 1]));
  };

  return { ...ctx, releaseLongerRun, page: await ctx.openDevice() };
}

test('it marks a beaten enemy without covering its name', async () => {
  const ctx = await setupTest();

  const page = ctx.page;

  await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).click();

  // it waits and reads in one step, because the next wave takes the card away
  const card = await page.waitForFunction(() => {
    const boxes = [...document.querySelectorAll('div, span')].map((element) => ({
      text: element.textContent,
      box: element.getBoundingClientRect(),
    }));

    const marks = boxes.filter((entry) => entry.text === 'DEFEATED').map((entry) => entry.box);
    const names = boxes.filter((entry) => entry.text === 'Wolf').map((entry) => entry.box);

    const covered = names.filter((name) =>
      marks.some(
        (mark) =>
          mark.left < name.right &&
          name.left < mark.right &&
          mark.top < name.bottom &&
          name.top < mark.bottom,
      ),
    );

    return marks.length > 0 && { hasName: names.length > 0, covered: covered.length };
  });

  const seen = await card.jsonValue();

  expect(seen).toStrictEqual({ hasName: true, covered: 0 });
});

test('it waits after a stage, and finishes the run on another device with another sword', async () => {
  const ctx = await setupTest();

  await ctx.releaseLongerRun();

  const laptop = ctx.page;

  await laptop.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await laptop.getByRole('button', { name: 'Create Avatar' }).click();
  await laptop.getByRole('link', { name: 'Clear the waves' }).click();
  await laptop.getByText(/^Stage 1 of 2 · 0 of 2 waves cleared/u).waitFor();
  await laptop.goBack();
  await laptop.getByText('Wait for me between stages').click();
  await laptop.getByRole('link', { name: 'Engage' }).click();
  await laptop.getByRole('heading', { name: 'Stage 1 of 2 won' }).waitFor({ timeout: 60_000 });

  // the stash lists what the game has paid
  await laptop.getByRole('link', { name: 'Stash' }).click();
  await laptop.getByRole('listitem').filter({ hasText: 'sword' }).first().waitFor();
  await laptop.close();

  const phone = await ctx.openDevice();

  await phone.getByRole('button', { name: /^Sage/u }).click();
  await phone.getByRole('link', { name: 'Engage' }).click();
  await phone.getByRole('heading', { name: 'Stage 1 of 2 won' }).waitFor();
  await phone.getByRole('link', { name: 'Change gear' }).click();
  await phone.getByRole('button', { name: 'Choose weapon' }).click();
  await phone.getByRole('button', { name: 'Wear' }).first().click();
  await phone.getByRole('button', { name: 'Take off' }).waitFor();
  await phone.getByRole('link', { name: 'Engage' }).click();
  await phone.getByRole('button', { name: 'Go on' }).click();
  await phone.getByText(/^Stage 2 of 2 · \d of 2 waves cleared/u).waitFor();

  await phone
    .getByRole('region', { name: 'Last fight' })
    .getByText('Every wave is down')
    .waitFor({ timeout: 60_000 });

  // the run is won, so it starts over at its first stage
  await phone.getByText(/^Stage 1 of 2/u).waitFor();

  expect(ctx.faults).toStrictEqual([]);
});

test('it marks a run that waits, and goes on once the player takes the tick away', async () => {
  const ctx = await setupTest();

  await ctx.releaseLongerRun();

  const page = ctx.page;

  await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).click();
  await page.getByText(/^Stage 1 of 2 · 0 of 2 waves cleared/u).waitFor();
  await page.goBack();
  await page.getByText('Wait for me between stages').click();

  await page
    .getByRole('link', { name: 'Engage, the run waits for you' })
    .click({ timeout: 60_000 });

  await page.getByRole('heading', { name: 'Stage 1 of 2 won' }).waitFor();
  await page.getByText('Wait for me between stages').click();
  await page.getByText(/^Stage 2 of 2 · \d of 2 waves cleared/u).waitFor();

  expect(ctx.faults).toStrictEqual([]);
});

test('it plays both kinds of fight on one node, and shows what each is and how it ended', async () => {
  const ctx = await setupTest();

  const page = ctx.page;
  const last = page.getByRole('region', { name: 'Last fight' });

  await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Hold out' }).click();
  await page.getByText(/^\d s left · \d enemies left$/u).waitFor();
  await last.getByText('You held out for 9 s').waitFor();

  // the run goes on, and the other kind takes its place
  await page.getByRole('link', { name: 'Explore' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).click();
  await page.getByText(/^0 of \d waves cleared · \d+ enem(?:y|ies) left$/u).waitFor();
  await last.getByText('Every wave is down').waitFor();

  expect(ctx.faults).toStrictEqual([]);
});
