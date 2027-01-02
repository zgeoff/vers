import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { $ } from 'bun';
import { openWindow } from './open-window';

const WRITER = join(import.meta.dir, '../src/bin/write-away-save.ts');

function setupTest() {
  const folder = createTempDir('vers-window-').path;
  const pictures = join(import.meta.dir, '../.test-results');

  mkdirSync(pictures, { recursive: true });

  const open = async () => {
    const opened = await openWindow(folder);

    onTestFinished(opened.stop);

    return opened;
  };

  return {
    pictures,
    open,
    writeAwaySave: () => $`bun ${WRITER} ${join(folder, 'data/com.versidle.desktop/save')}`.quiet(),
  };
}

test('it opens once, and fights on when it is started again', async () => {
  const ctx = setupTest();

  const opened = await ctx.open();

  await opened.press('Play completely offline');
  await opened.type('Sage');
  await opened.press('Create Avatar');
  await opened.press('Clear the waves');
  await opened.waitForText(/END RUN/u);

  const secondStart = await opened.openAgain();

  await opened.waitForText(/END RUN/u);
  await opened.writePicture(join(ctx.pictures, 'fight.png'));
  await opened.close();
  await opened.waitUntilClosed();

  expect(secondStart).toBe(0);
});

test('it keeps the gold of a sale through the death of its program', async () => {
  const ctx = setupTest();

  await ctx.writeAwaySave();

  const first = await ctx.open();

  await first.waitForText(/Welcome back/u);
  await first.writePicture(join(ctx.pictures, 'back.png'));
  await first.press('Close');
  await first.press('Shop');
  await first.press('Sell ');
  await first.press('Agree');

  const sold = await first.waitForText(/Gold\s+[1-9][\d,]*/iu);

  await first.killProgram();
  await first.close();
  await first.waitUntilClosed();
  await first.stop();

  const second = await ctx.open();

  // the game opens its first screen by itself
  await second.waitForText(/Your refuge/u);
  await second.press('Shop');

  const kept = await second.waitForText(/Gold\s+[1-9][\d,]*/iu);

  await second.writePicture(join(ctx.pictures, 'gold.png'));
  await second.close();
  await second.waitUntilClosed();

  expect(kept).toBe(sold);
});
