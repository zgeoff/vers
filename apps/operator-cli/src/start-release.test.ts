import { expect, onTestFinished, test } from 'bun:test';
import { resolve } from 'node:path';
import { exportPKCS8, generateKeyPair } from 'jose';

test('it sends nothing through a web proxy from the environment', async () => {
  const pair = await generateKeyPair('EdDSA', { extractable: true });

  const reached = new Array<{ path: string; authorization: string | null }>();

  const game = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request) => {
      const path = new URL(request.url).pathname;

      reached.push({ path, authorization: request.headers.get('authorization') });

      return path === '/health'
        ? Response.json({ service: 'game', release: 'unknown' })
        : new Response('Down', { status: 500 });
    },
  });

  onTestFinished(() => game.stop(true));

  const seen = new Array<string>();

  const webProxy = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request) => {
      seen.push(request.url);

      return new Response('Refused', { status: 502 });
    },
  });

  onTestFinished(() => webProxy.stop(true));

  const child = Bun.spawn(
    [process.execPath, resolve(import.meta.dir, 'start-release.ts'), 'check'],
    {
      env: {
        PATH: process.env['PATH'] ?? '',
        HTTP_PROXY: webProxy.url.href,
        http_proxy: webProxy.url.href,
        RELEASE_GAME_URL: game.url.origin,
        RELEASE_SIGNING_KEY: await exportPKCS8(pair.privateKey),
      },
      stdout: 'ignore',
      stderr: 'pipe',
    },
  );

  onTestFinished(() => {
    child.kill();
  });

  const stderr = await new Response(child.stderr).text();

  expect(seen).toStrictEqual([]);

  expect(reached).toStrictEqual([
    { path: '/health', authorization: null },
    { path: '/services/readLive', authorization: expect.stringMatching(/^Bearer /u) },
  ]);

  expect(stderr).toContain('game failed readLive (500)');
});
