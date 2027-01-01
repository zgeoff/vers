import { expect, onTestFinished, test } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startPreview } from './start-preview';

async function setupTest() {
  const folder = mkdtempSync(join(tmpdir(), 'vers-preview-'));

  onTestFinished(() => {
    rmSync(folder, { recursive: true, force: true });
  });

  await Bun.write(join(folder, 'play/play.html'), '<!doctype html><title>game</title>');
  await Bun.write(join(folder, 'play/assets/game.js'), 'export {};');

  const preview = await startPreview({
    folder,
    hostname: '127.0.0.1',
    port: 0,
    commit: 'abc123',
    origin: 'https://preview.test',
  });

  onTestFinished(preview.stop);

  const send = (path: string, cookie = '') =>
    fetch(new URL(path, preview.url), { headers: { cookie }, redirect: 'manual' });

  return { send };
}

test('it tells the preview host which commit it serves', async () => {
  const ctx = await setupTest();
  const response = await ctx.send('/health');
  const health: unknown = await response.json();

  expect(health).toStrictEqual({ commit: 'abc123', origin: 'https://preview.test' });
});

test('it sends any page outside the game to the game', async () => {
  const ctx = await setupTest();
  const response = await ctx.send('/login');

  expect([response.status, response.headers.get('location')]).toStrictEqual([302, '/play']);
});

test('it signs each new browser in to an account of its own', async () => {
  const ctx = await setupTest();
  const first = await ctx.send('/play');
  const second = await ctx.send('/play');

  const cookies = [first.headers.get('set-cookie'), second.headers.get('set-cookie')];

  expect(cookies).toStrictEqual([
    expect.stringMatching(/^account=[\da-f-]{36}; /u),
    expect.stringMatching(/^account=[\da-f-]{36}; /u),
  ]);

  expect(cookies[0]).not.toBe(cookies[1]);
});

test('it gives no account with a file that a cache may keep', async () => {
  const ctx = await setupTest();
  const file = await ctx.send('/play/assets/game.js');

  expect([file.status, file.headers.get('set-cookie')]).toStrictEqual([200, null]);
});

test('it keeps the account that a browser already has', async () => {
  const ctx = await setupTest();
  const page = await ctx.send('/play', 'account=known');

  expect([page.status, page.headers.get('set-cookie')]).toStrictEqual([200, null]);
});
