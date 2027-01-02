import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';
import { z } from 'zod';

const WOLF = 'Encounter › Archetypes › Wolf';
const SWORD = 'Items › Bases › Rusty sword';

const EntrySchema = z.object({
  role: z.string(),
  version: z.number(),
  wolfLives: z.number().array(),
});

const LineSchema = z.object({ stat: z.string(), amount: z.number() });

const ItemSchema = z.looseObject({
  id: z.string(),
  base: z.string(),
  baseLines: LineSchema.array(),
});

const GoodsSchema = z.object({ gear: z.looseObject({ item: ItemSchema }).array() });
const PlayerSchema = z.object({ entries: EntrySchema.array(), goods: GoodsSchema });

function setupTest(page: Page) {
  return {
    life: page.getByLabel(`${WOLF} Base life`, { exact: true }),
    figure: (name: string) =>
      page.getByRole('region', { name: 'What the numbers do' }).getByRole('row', { name }),
    panel: (name: string) => page.getByRole('region', { name }),
    publish: async () => {
      const name = 'Publish these numbers';

      await page.getByRole('button', { name: 'Publish…' }).click();
      await page.getByRole('button', { name }).click();

      await expect(page.getByRole('region', { name: 'Publish' })).toContainText('is live');

      await page.getByRole('button', { name: 'Close' }).click();
    },
    move: (call: 'finish-fight' | 'start-fight') =>
      page.request.get(`http://127.0.0.1:23172/${call}`),
    readPlayer: async () => {
      const answer = await page.request.get('http://127.0.0.1:23172/state');
      const state: unknown = await answer.json();

      return PlayerSchema.parse(state);
    },
    runCommand: (...args: Array<string>): unknown =>
      JSON.parse(
        execFileSync('bun', [resolve('../workshop-cli/src/main.ts'), ...args], {
          encoding: 'utf8',
          env: { ...process.env, WORKSHOP_FOLDER: process.env['WORKSHOP_TEST_FOLDER'] },
        }),
      ),
  };
}

test('it shows fewer wins for a tougher wolf, and saves a draft that the commands read', async ({
  page,
}) => {
  const ctx = setupTest(page);

  await page.goto('/');

  await expect(ctx.figure('Fights won')).toContainText('No clear change');

  const shown = await ctx.life.inputValue();

  const life = Number(shown);

  await ctx.life.fill(String(life * 10));

  await expect(ctx.figure('Fights won')).toContainText('▼ Lower');

  await page.getByRole('button', { name: 'Save as…' }).click();
  await page.getByLabel('Draft name').fill('Harder wolves');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();

  await expect(page.locator('header')).toContainText('Saved');

  expect(ctx.runCommand('draft', 'read', '--name', 'harder-wolves')).toMatchObject({
    encounter: { archetypes: [{ id: 'wolf', baseLife: life * 10 }] },
  });

  await page.reload();
  await page.getByLabel('Open a draft').selectOption('harder-wolves');

  await expect(ctx.life).toHaveValue(String(life * 10));

  await page.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('button', { name: 'Delete harder-wolves' }).click();

  await expect(ctx.life).toHaveValue(String(life));

  expect(ctx.runCommand('draft', 'list')).toStrictEqual([]);
});

test('it tries a number over a range, and plays one fight to its end', async ({ page }) => {
  const ctx = setupTest(page);

  await page.goto('/');
  await page.getByRole('button', { name: `Try a range of ${WOLF} Base life` }).click();
  await page.getByLabel('Values in the range').fill('4');

  const range = page.getByRole('table', { name: 'Figures at each value' });

  await expect(range.locator('tbody tr')).toHaveCount(4);
  await expect(range).toContainText('Damage a fight: wolf, weapon');

  await range.getByRole('button', { name: /^Use /u }).last().click();

  await expect(page.locator('header')).toContainText('Unsaved changes');

  await page.getByRole('button', { name: 'Watch a fight' }).click();

  const fight = ctx.panel('Watch one fight');

  await expect(fight.getByLabel('What just happened')).toContainText('hits');

  await fight.getByLabel('Speed').selectOption('4');

  await expect(fight).toContainText(/The avatar (?:wins|dies) at/u);
});

test('it drops a long range as soon as a shorter one takes its place', async ({ page }) => {
  const ctx = setupTest(page);

  await page.goto('/');
  await page.getByLabel('Fights', { exact: true }).selectOption('10000');
  await page.getByRole('button', { name: `Try a range of ${WOLF} Base life` }).click();
  await page.getByLabel('Values in the range').fill('20');

  const range = ctx.panel('Try a range');

  await expect(range).toContainText('Playing the fights…');

  await page.getByLabel('Fights', { exact: true }).selectOption('100');
  await page.getByLabel('Values in the range').fill('2');

  await expect(range.locator('tbody tr')).toHaveCount(2, { timeout: 3000 });
});

test('it publishes to a running game, where an open fight keeps its content and earned items stay', async ({
  page,
}) => {
  const ctx = setupTest(page);

  await ctx.move('start-fight');
  await ctx.move('finish-fight');
  await ctx.move('start-fight');

  const before = await ctx.readPlayer();

  await page.goto('/');
  await ctx.life.fill('16');
  await page.getByRole('button', { name: 'Publish…' }).click();
  await page.getByRole('button', { name: 'Publish these numbers' }).click();

  await expect(page.getByText('Live version 2 in the test game')).toBeVisible();

  await expect(ctx.panel('Publish')).toContainText(
    'Version 2 is live. This reached the test game.',
  );

  await ctx.move('finish-fight');
  await ctx.move('start-fight');
  await ctx.move('finish-fight');

  const after = await ctx.readPlayer();

  expect(after.entries).toStrictEqual([
    { role: 'opens', version: 1, wolfLives: [15] },
    { role: 'closes', version: 1, wolfLives: [] },
    { role: 'opens', version: 1, wolfLives: [15] },
    { role: 'closes', version: 1, wolfLives: [] },
    { role: 'opens', version: 2, wolfLives: [16] },
    { role: 'closes', version: 2, wolfLives: [] },
  ]);

  expect(before.goods.gear).not.toHaveLength(0);
  expect(after.goods.gear).toStrictEqual(expect.arrayContaining(before.goods.gear));
});

test('it dresses the avatar in a sword, and publishes a change that the next drop has', async ({
  page,
}) => {
  const ctx = setupTest(page);
  const damage = page.getByLabel(`${SWORD} Lines › Fight/damage › Amount`, { exact: true });

  await ctx.move('start-fight');
  await page.goto('/');
  await page.getByLabel('Difficulty', { exact: true }).fill('4');
  await page.getByLabel('Weapon', { exact: true }).selectOption('rusty-sword');
  await page.getByLabel('Find a number').fill('rusty-sword');

  await expect(ctx.figure('Fights won')).toContainText('No clear change');

  await damage.fill('40000');

  await expect(ctx.figure('Fights won')).toContainText('▲ Higher');

  await damage.fill('8000');

  // every wolf then drops a sword
  await page
    .getByLabel('Drops › Wolf › Gives Rusty sword › Chance', { exact: true })
    .fill('1000000');

  await ctx.publish();
  await ctx.move('finish-fight');

  // what older numbers dropped, by chance
  const earlier = await ctx.readPlayer();

  await ctx.move('start-fight');
  await damage.fill('40000');
  await ctx.publish();
  await ctx.move('finish-fight');

  const before = await ctx.readPlayer();

  await ctx.move('start-fight');
  await ctx.move('finish-fight');

  const after = await ctx.readPlayer();

  const held = new Set(before.goods.gear.map((row) => row.item.id));
  const older = new Set(earlier.goods.gear.map((row) => row.item.id));

  const oldSwords = before.goods.gear
    .map((row) => row.item)
    .filter((item) => item.base === 'rusty-sword' && !older.has(item.id));

  expect(oldSwords).not.toHaveLength(0);

  expect(oldSwords.map((item) => item.baseLines)).toStrictEqual(
    oldSwords.map(() => [{ stat: 'fight/damage', amount: 8000 }]),
  );

  expect(after.goods.gear).toStrictEqual(expect.arrayContaining(before.goods.gear));

  const swords = after.goods.gear
    .map((row) => row.item)
    .filter((item) => item.base === 'rusty-sword' && !held.has(item.id));

  expect(swords).not.toHaveLength(0);

  expect(swords.map((item) => item.baseLines)).toStrictEqual(
    swords.map(() => [{ stat: 'fight/damage', amount: 40_000 }]),
  );
});
