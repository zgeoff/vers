import { expect, onTestFinished, test } from 'bun:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createPlayer } from './create-player';

async function setupTest() {
  const folder = await mkdtemp(join(tmpdir(), 'vers-player-'));

  onTestFinished(() => rm(folder, { recursive: true }));

  // seed 1 answers with its process, 2 crashes, 3 ends the process and 4 never answers
  const path = join(folder, 'worker.ts');

  await Bun.write(
    path,
    `process.on('message', (seed) => {
      const failure = { broke: 'crash', when: 'crash', steps: [], detail: 'it broke' };
      const effects = { pid: process.pid, args: process.argv.slice(2).length };
      const run = { seed, effects, failure: seed === 2 ? failure : null };

      if (seed === 3) process.exit(7);
      if (seed !== 4) process.send(run);
    });`,
  );

  const player = createPlayer(path, {
    args: ['--processes'],
    limitMs: 1000,
    collectSteps: () => [{ kind: 'settle' }],
  });

  onTestFinished(player.stop);

  return { player };
}

test('it plays one run after another in one process', async () => {
  const ctx = await setupTest();
  const first = await ctx.player.play(1);
  const second = await ctx.player.play(1);

  expect(second).toStrictEqual(first);
});

test('it passes its arguments to the process', async () => {
  const ctx = await setupTest();
  const run = await ctx.player.play(1);

  expect(run.effects['args']).toBe(1);
});

test('it starts a new process after a run whose world crashed', async () => {
  const ctx = await setupTest();
  const before = await ctx.player.play(1);

  await ctx.player.play(2);

  const after = await ctx.player.play(1);

  expect(after.effects['pid']).not.toBe(before.effects['pid']);
});

test.each([
  { seed: 3, detail: 'The process ended with 7' },
  { seed: 4, detail: 'No end after 1000 ms' },
])('it reports "$detail" as a crash, and plays the next run', async (row) => {
  const ctx = await setupTest();
  const run = await ctx.player.play(row.seed);
  const next = await ctx.player.play(1);

  expect(run.failure).toStrictEqual({
    broke: 'crash',
    when: 'crash',
    steps: [{ kind: 'settle' }],
    detail: row.detail,
  });

  expect(next.failure).toBeNull();
});
