import { expect, onTestFinished, test } from 'bun:test';
import { join } from 'node:path';
import { waitFor } from '@zgeoff/testing';
import { $ } from 'bun';
import invariant from 'tiny-invariant';
import { readSaved } from '../src/pages/read-saved';
import { startSignedIn } from '../src/start-signed-in';
import { openWindow } from './open-window';

async function setupTest() {
  const signedIn = await startSignedIn({ hasLongFights: true });

  onTestFinished(signedIn.stop);

  return signedIn;
}

test('it plays one fight on through a reload and the death of its program, and ends with its window', async () => {
  const ctx = await setupTest();

  await ctx.page.startStage(ctx.start);

  const saved = await readSaved(ctx.page, ctx.avatarID);

  const stageID = saved.play.openStage?.stageID;
  const folder = ctx.home.folder;

  invariant(stageID !== undefined && folder !== null);

  await ctx.home.kill();

  const opened = await openWindow({
    program: join(ctx.built, 'program'),
    saveFolder: folder,
    origin: ctx.world.url.origin,
  });

  onTestFinished(opened.stop);

  // the moment that the window shows of this very fight, once it is past the one before
  const waitForPast = (lastMs: number) =>
    waitFor(async () => {
      const text = await opened.readText();

      const atMs = Number(/ at (?<atMs>\d+) ms/u.exec(text)?.groups?.['atMs'] ?? -1);

      invariant(text.includes(`${stageID} at `) && atMs > lastMs, text);

      return atMs;
    });

  const firstMs = await waitForPast(0);
  const before = await opened.readProgramIDs();

  await opened.reload();

  const reloadedMs = await waitForPast(firstMs);
  const reloaded = await opened.readProgramIDs();

  await $`kill -9 ${before}`;
  await waitForPast(reloadedMs);

  const restarted = await opened.readProgramIDs();

  await opened.close();

  await waitFor(async () => {
    const left = await opened.readProgramIDs();

    expect(left).toBeEmpty();
  });

  expect({ before, reloaded, isAnother: restarted[0] !== before[0] }).toStrictEqual({
    before: [expect.any(String)],
    reloaded: before,
    isAnother: true,
  });
});
