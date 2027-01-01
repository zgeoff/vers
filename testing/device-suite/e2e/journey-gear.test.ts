import { expect, onTestFinished, test } from 'bun:test';
import { buildGoldContent } from '@vers/rules/fixtures';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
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

  // four hits each, so a choice lands while the fight still runs, and too weak to win
  const archetypes = content.encounter.archetypes.map((enemy) => ({
    ...enemy,
    baseLife: 60,
    skills: enemy.skills.map((skill) => ({ ...skill, leastMilli: 1000, mostMilli: 1000 })),
  }));

  await ctx.world.services.releaseContent({
    ...content,
    drops,
    encounter: { ...content.encounter, archetypes },
  });

  const page = await ctx.openDevice();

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

  // What each hit of a fight does. A dialog hides the table from the roles, and the summary of a fight
  // that ended while the page was closed can come at any time.
  const readDamage = async (fight: 'next' | 'running', from = page) => {
    const cells = from.locator('tr', { hasText: 'Damage' }).locator('td');

    const text = await (fight === 'next' ? cells.last() : cells.first()).textContent();

    return Number(text);
  };

  // A fight lasts about ten seconds, and a slow host can spend them before the test reads the page, so
  // the page itself watches the fight. When a fight ended before the sword showed, it may have gone on
  // between fights, so the test tries the next fight.
  const wearInStartedFight = async (
    before: number,
    attemptsLeft: number,
  ): Promise<{ during: Array<number>; worn: number }> => {
    const running = page.locator('tr', { hasText: 'Damage' }).locator('td').first();

    await page.getByRole('button', { name: 'Choose weapon' }).click();
    await running.filter({ hasText: '–' }).waitFor({ timeout: 30_000 });
    await running.filter({ hasText: String(before) }).waitFor({ timeout: 30_000 });

    // wrapped, so that the handle comes back before the record does
    const watch = await page.evaluateHandle(() => ({
      shown: new Promise<Array<{ running: string; next: string; worn: boolean }>>((resolve) => {
        const shown: Array<{ running: string; next: string; worn: boolean }> = [];

        const observer = new MutationObserver(() => {
          const row = [...document.querySelectorAll('tr')].find((tr) =>
            tr.textContent.includes('Damage'),
          );

          const cells = [...(row?.querySelectorAll('td') ?? [])].map((cell) => cell.textContent);
          const buttons = [...document.querySelectorAll('button')];
          const worn = buttons.some((button) => button.textContent === 'Take off');
          const last = shown.at(-1);
          const view = { running: cells.at(0) ?? '', next: cells.at(-1) ?? '', worn };

          if (JSON.stringify(view) !== JSON.stringify(last)) {
            shown.push(view);
          }

          if (worn && shown.some((seen) => seen.running === '–')) {
            observer.disconnect();

            resolve(shown);
          }
        });

        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
      }),
    }));

    // a real click waits for steady frames, which takes 4 s or more where the map is drawn in software,
    // and the fight can end before it lands
    await page.getByRole('button', { name: 'Wear' }).first().dispatchEvent('click');

    const shown = await watch.evaluate((watched) => watched.shown);

    const landed = shown.findIndex((view) => view.worn);
    const missed = shown.slice(0, landed + 1).some((view) => view.running === '–');
    const fight = shown.slice(landed).filter((view) => view.running !== '–');
    const during = [...new Set(fight.map((view) => Number(view.running)))];

    if (!missed) {
      return { during, worn: Number(shown.at(-1)?.next) };
    }

    invariant(attemptsLeft > 1, 'the sword went on between fights in every attempt');

    await page.getByRole('button', { name: 'Take off' }).dispatchEvent('click');
    await page.getByRole('region', { name: 'Weapon' }).getByText('Nothing worn').waitFor();

    return wearInStartedFight(before, attemptsLeft - 1);
  };

  return { ...ctx, page, winGear, readDamage, wearInStartedFight };
}

test('it wears a sword that it won during a fight, hits harder in the next, and keeps it on', async () => {
  const ctx = await setupTest();

  await ctx.winGear();

  const before = await ctx.readDamage('next');

  // a fight that has just started is still on once the sword is
  const damage = await ctx.wearInStartedFight(before, 3);

  const running = ctx.page.locator('tr', { hasText: 'Damage' }).locator('td').first();
  const worn = damage.worn;

  expect(damage.during).toStrictEqual([before]);
  expect(worn).toBeGreaterThan(before);

  await running.filter({ hasText: String(worn) }).waitFor({ timeout: 30_000 });

  const browser = ctx.page.context();

  await ctx.page.close();

  const reopened = await browser.newPage();

  await reopened.goto(new URL('/play/avatar', ctx.world.url).href);
  await reopened.getByText('Take off').waitFor();

  const kept = await ctx.readDamage('next', reopened);

  expect(kept).toBe(worn);
  expect(ctx.faults).toStrictEqual([]);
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
