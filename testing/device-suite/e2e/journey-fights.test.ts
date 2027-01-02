import { expect, onTestFinished, test } from 'bun:test';
import { buildGoldContent } from '@vers/rules/fixtures';
import { startPlayPage } from '../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  const content = buildGoldContent();

  // each wolf lives through a few hits, and is too weak to win
  const archetypes = content.encounter.archetypes.map((enemy) => ({
    ...enemy,
    baseLife: 60,
    skills: enemy.skills.map((skill) => ({ ...skill, leastMilli: 1000, mostMilli: 1000 })),
  }));

  await ctx.world.services.releaseContent({
    ...content,
    activities: [
      ...content.activities,
      {
        id: 'map-holdout',
        title: 'Hold out',
        startCostMs: 1000,
        maximumMs: 60_000,
        encounter: { kind: 'arrivals', everyMs: 2000, lastsMs: 9000 },
      },
    ],
    encounter: { ...content.encounter, archetypes },
  });

  return { ...ctx, page: await ctx.openDevice() };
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
