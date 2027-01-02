import { expect, onTestFinished, test } from 'bun:test';
import { buildQuickContent } from '../../src/play-page/build-quick-content';
import { startPlayPage } from '../../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  const content = buildQuickContent();

  // each wolf lives long enough to bleed, and is too weak to win
  const archetypes = content.encounter.archetypes.map((enemy) => ({
    ...enemy,
    baseLife: 60,
    skills: enemy.skills.map((skill) => ({ ...skill, leastMilli: 1000, mostMilli: 1000 })),
  }));

  await ctx.world.services.releaseContent({
    ...content,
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

test('it shows that a wolf which was hit bleeds', async () => {
  const ctx = await setupTest();

  const page = ctx.page;

  await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await page.getByRole('button', { name: 'Create Avatar' }).click();
  await page.getByRole('link', { name: 'Clear the waves' }).click();
  await page.getByTitle('Bleeding').first().waitFor();

  expect(ctx.faults).toStrictEqual([]);
});
