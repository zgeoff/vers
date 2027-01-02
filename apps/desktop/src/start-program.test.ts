import { expect, test } from 'bun:test';
import { Readable } from 'node:stream';
import { startProgram } from './start-program';
import type { ProgramPlay } from './start-program';

interface RunOptions {
  readonly mustRestart?: () => boolean;
  readonly isReady?: boolean;
}

// a program whose window sends the lines of a test, then closes
function setupTest() {
  const heard: Array<string> = [];

  const play: ProgramPlay = {
    openPage: () => {
      throw new Error('No page of these tests plays');
    },
    get server(): never {
      throw new Error('No page of these tests plays');
    },
    stop: () => {
      heard.push('stopped');

      return Promise.resolve();
    },
  };

  const run = (lines: ReadonlyArray<string>, options: RunOptions = {}) => {
    const playing = Promise.withResolvers<ProgramPlay>();

    if (options.isReady !== false) {
      playing.resolve(play);
    }

    return startProgram({
      play: playing.promise,
      serveApp: () => {
        heard.push('served');
      },
      mustRestart: options.mustRestart ?? (() => false),
      input: Readable.from(lines),
      writeLine: () => {},
      reportError: () => {},
    });
  };

  return { heard, run };
}

test('it stops play once its window has closed', async () => {
  const ctx = setupTest();

  await ctx.run([]);

  expect(ctx.heard).toStrictEqual(['stopped']);
});

test('it ends with its window even when nothing can play', async () => {
  const ctx = setupTest();

  await ctx.run(['{"page":"first"}'], { isReady: false });

  expect(ctx.heard).toStrictEqual(['served']);
});

test('it stops at a page that only the next program can play for', async () => {
  const ctx = setupTest();
  const wanted = [false, true, false];

  await ctx.run(['{"page":"first"}', '{"page":"second"}', '{"page":"third"}'], {
    mustRestart: () => wanted.shift() ?? false,
  });

  expect(ctx.heard).toStrictEqual(['served', 'stopped']);
});
