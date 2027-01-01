import { expect, onTestFinished, test } from 'bun:test';
import { buildGoldContent } from '@vers/rules/fixtures';
import { startPlayPage } from '../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  const content = buildGoldContent();

  // each wolf lives long enough to bleed, and is too weak to win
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
    avatar: {
      lines: [
        ...content.avatar.lines,
        { stat: 'bleeding/chance', amount: 1_000_000, perLevel: 0 },
        { stat: 'bleeding/damage', amount: 2000, perLevel: 0 },
      ],
    },
    encounter: { ...content.encounter, archetypes },
  });

  return { ...ctx, page: await ctx.openDevice() };
}

test('it plays both kinds of fight on one node, and shows what each is and how it ended', async () => {
  const ctx = await setupTest();

  const page = ctx.page;
  const last = page.getByRole('region', { name: 'Last fight' });

  await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Hold out' }).click();

  // the time runs down, and a wolf that was hit bleeds
  await page.getByText(/^\d s left · \d enemies left$/u).waitFor();
  await page.getByTitle('Bleeding').first().waitFor();
  await last.getByText('You held out for 9 s').waitFor();

  // the run goes on, and the other kind takes its place
  await page.getByRole('link', { name: 'Explore' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).click();
  await page.getByText(/^0 of \d waves cleared · \d+ enem(?:y|ies) left$/u).waitFor();
  await last.getByText('Every wave is down').waitFor();

  expect(ctx.faults).toStrictEqual([]);
});
