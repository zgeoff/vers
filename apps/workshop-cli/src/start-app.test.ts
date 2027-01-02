import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRouterClient } from '@orpc/server';
import startingContent from '@vers/play/starting-content.json';
import { buildGoldContent } from '@vers/rules/fixtures';
import { startApp } from './start-app';

function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'vers-start-workshop-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const start = async () => {
    const workshop = await startApp(folder);

    return createRouterClient(workshop.router);
  };

  return { start };
}

test('it checks content with the rules file that the local game holds', async () => {
  const ctx = setupTest();

  const workshop = await ctx.start();
  const pulled = await workshop.content.pull({});

  // A check plays 200 sample fights in each place of the checked content, so one stage keeps the test
  // within its time on CI.
  const mapFight = startingContent.activities.find((activity) => activity.id === 'map-fight');
  const activities = [{ ...mapFight, stages: mapFight?.stages.slice(0, 1) }];
  const edited = { ...pulled, activities, drops: [] };

  const checked = await workshop.content.check({ content: edited });

  const estimate = { value: expect.any(Number), margin: expect.any(Number) };
  const figures = expect.objectContaining({ wonPercent: estimate });
  const wonChange = { value: 0, margin: expect.any(Number) };
  const both = { live: figures, checked: figures, wonChange };
  const liveOnly = { live: figures, checked: null, wonChange: null };

  expect(checked).toStrictEqual({
    game: 'the game on this computer',
    rulesHash: expect.stringMatching(/^[0-9a-f]{64}$/u),
    isLive: true,
    failures: [],
    places: [
      { ...both, where: { activity: 'map-fight', stage: 1, pool: 'woods', difficulty: 1 } },
      { ...both, where: { activity: 'map-fight', stage: 1, pool: 'woods', difficulty: 100 } },
      { ...liveOnly, where: { activity: 'map-fight', stage: 2, pool: 'woods', difficulty: 1 } },
      { ...liveOnly, where: { activity: 'map-fight', stage: 2, pool: 'woods', difficulty: 100 } },
      { ...liveOnly, where: { activity: 'map-fight', stage: 3, pool: 'woods', difficulty: 1 } },
      { ...liveOnly, where: { activity: 'map-fight', stage: 3, pool: 'woods', difficulty: 100 } },
      { ...liveOnly, where: { activity: 'map-holdout', stage: 1, pool: 'woods', difficulty: 1 } },
      { ...liveOnly, where: { activity: 'map-holdout', stage: 1, pool: 'woods', difficulty: 100 } },
    ],
  });
});

test('it keeps what one start published for the next start', async () => {
  const ctx = setupTest();

  const first = await ctx.start();
  const pulled = await first.content.pull({});

  const edited = { ...pulled, items: { rarities: [], bases: [], affixes: [], crafts: [] } };

  await expect(first.content.publish({ content: edited })).rejects.toMatchObject({
    code: 'CONTENT_BROKEN',
  });

  const counted = [{ name: 'fang', title: 'Fang', trades: true, most: 10 }];
  const drops = [{ enemy: 'wolf', gives: [] }];
  const gold = buildGoldContent();
  const items = { ...gold.items, crafts: [] };

  // a publish plays sample fights of each activity
  const activities = gold.activities.slice(0, 1);
  const published = { ...pulled, activities, counted, drops, items };

  await first.content.publish({ content: published });

  const next = await ctx.start();
  const repulled = await next.content.pull({});

  expect(repulled).toStrictEqual({ ...published, contentVersion: '2' });
});
