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

  await ctx.world.services.releaseContent({ ...content, drops });

  const page = await ctx.openDevice();

  // it covers the page when a fight ended while no page was open
  await page.addLocatorHandler(
    page.getByRole('dialog', { name: 'Welcome back' }),
    async (dialog) => {
      await dialog.getByRole('button', { name: 'Close' }).click();
    },
  );

  const winGear = async () => {
    await page.getByRole('textbox', { name: 'Name' }).fill('Sage');
    await page.getByRole('button', { name: 'Create Avatar' }).click();
    await page.getByRole('link', { name: 'Click to start' }).click();
    await page.getByText('0 of 2 waves cleared').waitFor();
    await page.getByText('server has every finished fight').waitFor();
    await page.getByRole('link', { name: 'Stash' }).click();
    await page.getByRole('listitem').filter({ hasText: 'sword' }).first().waitFor();
    await page.getByRole('link', { name: 'Avatar', exact: true }).click();
  };

  // what each hit of the running fight and of the next one does
  const readDamage = async (from = page) => {
    const cells = await from.getByRole('row', { name: /^Damage/u }).getByRole('cell').allTextContents();

    return { running: Number(cells.at(0)), next: Number(cells.at(-1)), count: cells.length };
  };

  return { ...ctx, page, winGear, readDamage };
}

test('it wears a sword that it won during a fight, hits harder in the next, and keeps it on', async () => {
  const ctx = await setupTest();

  await ctx.winGear();
  await ctx.page.getByRole('button', { name: 'Choose weapon' }).click();

  const before = await ctx.readDamage();

  await ctx.page.getByRole('button', { name: 'Wear' }).first().click();
  await ctx.page.getByRole('button', { name: 'Take off' }).waitFor();

  await waitFor(
    async () => {
      const damage = await ctx.readDamage();

      expect(damage).toMatchObject({ count: 2, next: damage.running });
      expect(damage.running).toBeGreaterThan(before.running);
    },
    { timeoutMs: 30_000 },
  );

  const worn = await ctx.readDamage();
  const browser = ctx.page.context();

  await ctx.page.close();

  const reopened = await browser.newPage();

  await reopened.goto(new URL('/play/avatar', ctx.world.url).href);
  await reopened.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await reopened.getByRole('button', { name: 'Take off' }).waitFor();

  const kept = await ctx.readDamage(reopened);

  expect(kept.next).toBe(worn.next);
  expect(ctx.faults).toStrictEqual([]);
});

test('it puts on an item that it kept ready with the network off', async () => {
  const ctx = await setupTest();

  await ctx.winGear();
  await ctx.page.getByRole('button', { name: 'Choose weapon' }).click();
  await ctx.page.getByRole('button', { name: 'Keep ready offline' }).first().click();

  const kept = ctx.page.getByRole('listitem').filter({ hasText: 'Ready offline' });

  await kept.waitFor();
  await ctx.setOnline(false);
  await ctx.page.getByRole('button', { name: 'Keep ready offline' }).first().click();
  await ctx.page.getByText('This needs a connection.').waitFor();

  const before = await ctx.readDamage();

  await kept.getByRole('button', { name: 'Wear' }).click();
  await ctx.page.getByRole('button', { name: 'Take off' }).waitFor();

  await waitFor(
    async () => {
      const damage = await ctx.readDamage();

      expect(damage.running).toBeGreaterThan(before.running);
    },
    { timeoutMs: 30_000 },
  );
});
