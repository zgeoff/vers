import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRouterClient } from '@orpc/server';
import { startWorkshop } from './start-workshop';

function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'vers-start-workshop-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  const start = async () => {
    const workshop = await startWorkshop({ folder });

    return createRouterClient(workshop.router);
  };

  return { start };
}

test('it checks and publishes with the rules file that the local game holds', async () => {
  const ctx = setupTest();

  const workshop = await ctx.start();
  const pulled = await workshop.content.pull({});

  const edited = { ...pulled, drops: [] };

  const checked = await workshop.content.check({ content: edited });
  const published = await workshop.content.publish({ content: edited });

  const estimate = { value: expect.any(Number), margin: expect.any(Number) };
  const figures = expect.objectContaining({ wonPercent: estimate });
  const wonChange = { value: 0, margin: expect.any(Number) };
  const answer = { live: figures, checked: figures, wonChange };

  expect(checked).toStrictEqual({
    rulesHash: expect.stringMatching(/^[0-9a-f]{64}$/u),
    isLive: true,
    failures: [],
    places: [
      { ...answer, where: { activity: 'map-fight', pool: 'woods', difficulty: 1 } },
      { ...answer, where: { activity: 'map-fight', pool: 'woods', difficulty: 100 } },
      { ...answer, where: { activity: 'map-holdout', pool: 'woods', difficulty: 1 } },
      { ...answer, where: { activity: 'map-holdout', pool: 'woods', difficulty: 100 } },
    ],
  });

  expect(published).toStrictEqual({ version: '2' });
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

  await first.content.publish({ content: { ...pulled, counted, drops } });

  const next = await ctx.start();
  const repulled = await next.content.pull({});

  expect(repulled).toStrictEqual({ ...pulled, contentVersion: '2', counted, drops });
});
