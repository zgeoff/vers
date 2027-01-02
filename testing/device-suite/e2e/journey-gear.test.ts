import { expect, onTestFinished, test } from 'bun:test';
import { buildGoldContent } from '@vers/rules/fixtures';
import { waitFor } from '@zgeoff/testing';
import { startPlayPage } from '../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  const content = buildGoldContent();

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

  const strong = { ...content, drops, encounter: { ...content.encounter, archetypes } };

  await ctx.world.services.releaseContent(strong);

  const [skill, ...others] = content.gear.skills;
  const gear = { ...content.gear, skills: [{ ...skill, attackMs: 60_000 }, ...others] } as const;

  // each later fight outlasts its test, because the avatar hits once a minute
  const slowFights = () => ctx.world.services.releaseContent({ ...strong, gear });

  const page = await ctx.openDevice();

  // Slow fights released during the first one start with the fight after it, so a test that wants
  // them waits out no second fast one.
  const winGear = async (during?: () => Promise<void>) => {
    await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
    await page.getByRole('button', { name: 'Create Avatar' }).click();
    await page.getByRole('link', { name: 'Clear the waves' }).click();
    await page.getByText('0 of 2 waves cleared').waitFor();

    await during?.();

    // The stash is open before the fight ends, and lists only what the game paid, once the fight passes
    // replay. The save line says the server has every finished fight before any has ended.
    await page.getByRole('link', { name: 'Stash' }).click();

    await page
      .getByRole('listitem')
      .filter({ hasText: 'sword' })
      .first()
      .waitFor({ timeout: 90_000 });

    await page.getByRole('link', { name: 'Avatar', exact: true }).click();
  };

  // What each hit of a fight does. A dialog hides the table from the roles, and the summary of a fight
  // that ended while the page was closed can come at any time.
  const readDamage = async (fight: 'next' | 'running', from = page) => {
    const cells = from.locator('tr', { hasText: 'Damage' }).locator('td');

    const text = await (fight === 'next' ? cells.last() : cells.first()).textContent();

    return Number(text);
  };

  return { ...ctx, page, winGear, slowFights, readDamage };
}

test('it wears a sword that it won during a fight, hits harder in the next, and keeps it on', async () => {
  const ctx = await setupTest();

  await ctx.winGear(ctx.slowFights);

  const attackTime = ctx.page.locator('tr', { hasText: 'Attack time' }).locator('td').first();

  await attackTime.filter({ hasText: '60 s' }).waitFor({ timeout: 60_000 });

  const before = await ctx.readDamage('next');

  await ctx.page.getByRole('button', { name: 'Choose weapon' }).click();
  await ctx.page.getByRole('button', { name: 'Wear' }).first().click();
  await ctx.page.getByRole('button', { name: 'Take off' }).waitFor();

  const during = await ctx.readDamage('running');
  const worn = await ctx.readDamage('next');

  expect(during).toBe(before);
  expect(worn).toBeGreaterThan(before);

  const browser = ctx.page.context();

  await ctx.page.close();

  const reopened = await browser.newPage();

  await reopened.goto(new URL('/play/avatar', ctx.page.url()).href);
  await reopened.getByText('Take off').waitFor();

  const kept = await ctx.readDamage('next', reopened);

  expect(kept).toBe(worn);

  await reopened.goto(new URL('/play/activity', ctx.page.url()).href);

  // no wave shows while the device catches up, and END RUN asks first until it has
  await reopened.getByText('0 of 2 waves cleared').waitFor();
  await reopened.getByRole('button', { name: 'END RUN' }).click();

  // the map shows before the run has ended, and a start that names the old fight is refused
  await reopened.getByRole('link', { name: 'Engage' }).waitFor({ state: 'hidden' });
  await reopened.getByRole('link', { name: 'Clear the waves' }).click();
  await reopened.getByRole('button', { name: 'END RUN' }).waitFor();
  await reopened.getByRole('link', { name: 'Avatar', exact: true }).click();

  await reopened
    .locator('tr', { hasText: 'Attack time' })
    .locator('td')
    .first()
    .filter({ hasText: '60 s' })
    .waitFor();

  const after = await ctx.readDamage('running', reopened);

  expect(after).toBe(worn);
  expect(ctx.faults).toStrictEqual([]);
});

test('it keeps the way out of the welcome back in its place while the rewards arrive', async () => {
  const ctx = await setupTest();

  await ctx.page.getByRole('textbox', { name: 'Name' }).fill('Sage');
  await ctx.page.getByRole('button', { name: 'Create Avatar' }).click();
  await ctx.page.getByRole('link', { name: 'Clear the waves' }).click();
  await ctx.page.getByText('0 of 2 waves cleared').waitFor();

  ctx.world.setConnected(false);

  const browser = ctx.page.context();

  await ctx.page.close();

  // fault: the page is gone for longer than the fight lasts
  await Bun.sleep(20_000);

  const reopened = await browser.newPage();

  await reopened.goto(ctx.page.url());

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

test('it puts on an item that it kept ready with the network off', async () => {
  const ctx = await setupTest();

  await ctx.winGear();

  const before = await ctx.readDamage('next');

  await ctx.page.getByRole('button', { name: 'Choose weapon' }).click();
  await ctx.page.getByRole('button', { name: 'Keep ready offline' }).first().click();

  const kept = ctx.page
    .getByRole('listitem')
    .filter({ has: ctx.page.getByRole('button', { name: 'Release' }) });

  await kept.waitFor();
  await ctx.setOnline(false);

  // another item can't go on now
  await ctx.page.getByRole('button', { name: 'Keep ready offline' }).first().click();
  await ctx.page.getByText('This needs a connection.').waitFor();
  await kept.getByRole('button', { name: 'Wear' }).click();
  await ctx.page.getByRole('button', { name: 'Take off' }).waitFor();

  await waitFor(
    async () => {
      const running = await ctx.readDamage('running');

      expect(running).toBeGreaterThan(before);
    },
    { timeoutMs: 30_000 },
  );
});
