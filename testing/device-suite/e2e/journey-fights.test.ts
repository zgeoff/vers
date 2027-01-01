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
  const beaten = page.getByText('DEFEATED', { exact: true });

  await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).click();
  await beaten.first().waitFor();

  // one read of the page, because the next wave takes the card away
  const boxes = await beaten.or(page.getByText('Wolf', { exact: true })).evaluateAll((elements) =>
    elements.map((element) => {
      const box = element.getBoundingClientRect();

      return {
        text: element.textContent,
        left: box.left,
        right: box.right,
        top: box.top,
        bottom: box.bottom,
      };
    }),
  );

  const marks = boxes.filter((box) => box.text === 'DEFEATED');
  const names = boxes.filter((box) => box.text === 'Wolf');

  const covered = names.filter((name) =>
    marks.some(
      (mark) =>
        mark.left < name.right &&
        name.left < mark.right &&
        mark.top < name.bottom &&
        name.top < mark.bottom,
    ),
  );

  expect(marks).not.toBeEmpty();
  expect(names).not.toBeEmpty();
  expect(covered).toBeEmpty();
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
