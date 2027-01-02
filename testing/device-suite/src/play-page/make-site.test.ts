import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { createTempDir } from '@zgeoff/testing/fs';
import { makeSite } from './make-site';

async function setupTest() {
  const built = createTempDir('vers-site-').path;

  await Bun.write(join(built, 'play/assets/start-game-worker-abc.js'), 'start()');

  return { built };
}

test('it lets a browser keep a script as it was built, and never a changed one', async () => {
  const ctx = await setupTest();

  const edits = new Map([['start-game-worker', () => 'broken()']]);

  const site = makeSite({ built: ctx.built, savedCopy: 'off', edits });

  const ask = async () => {
    const response = await site(
      new Request('http://localhost/play/assets/start-game-worker-abc.js'),
      () => Promise.resolve(new Response(null, { status: 404 })),
    );

    const script = await response.text();

    return { status: response.status, script, cache: response.headers.get('cache-control') };
  };

  const changed = await ask();

  edits.clear();

  const mended = await ask();

  expect([changed, mended]).toStrictEqual([
    { status: 200, script: 'broken()', cache: 'no-store' },
    { status: 200, script: 'start()', cache: 'public, max-age=31536000, immutable' },
  ]);
});
