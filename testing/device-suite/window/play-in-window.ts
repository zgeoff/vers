import { expect, onTestFinished, test } from 'bun:test';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { writeAppFiles } from '../src/app-window/write-app-files';
import { openWindow } from './open-window';

async function setupTest() {
  const folder = createTempDir('vers-window-').path;
  const built = createTempDir('vers-window-app-').path;
  const pictures = join(import.meta.dir, '../.test-results');

  mkdirSync(pictures, { recursive: true });

  await writeAppFiles(built);

  const open = async () => {
    const opened = await openWindow({ folder, program: join(built, 'generous-program') });

    onTestFinished(opened.stop);

    return opened;
  };

  return { pictures, open };
}

test('it keeps the gold of a sale through the death of its program, and opens once', async () => {
  const ctx = await setupTest();
  const first = await ctx.open();

  await first.press('Play completely offline');
  await first.type('Sage');
  await first.press('Create Avatar');
  await first.press('Clear the waves');
  await first.waitForText(/END RUN/u);
  await first.writePicture(join(ctx.pictures, 'fight.png'));

  const secondStart = await first.openAgain();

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

  expect({ secondStart, kept }).toStrictEqual({ secondStart: 0, kept: sold });
});
