import { expect, onTestFinished, test } from 'bun:test';
import { resolve } from 'node:path';
import { createLiveGameStubs } from '@vers/scripts/test-utils/create-live-game-stubs';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { exportPKCS8, generateKeyPair } from 'jose';

function setupTest() {
  const main = resolve(import.meta.dir, 'main.ts');
  const programs = createTempDir('programs').path;

  const run = async (flags: Array<string>) => {
    const child = Bun.spawn([process.execPath, main, ...flags], {
      env: { PATH: `${programs}:${process.env['PATH'] ?? ''}` },
      stdout: 'pipe',
      stderr: 'pipe',
    });

    const [stdout, stderr, code] = await Promise.all([
      new Response(child.stdout).text(),
      new Response(child.stderr).text(),
      child.exited,
    ]);

    return { code, stdout, stderr };
  };

  return { programs, run };
}

test('it lists the held avatars of the live game, with the key from the vault', async () => {
  const ctx = setupTest();

  const pair = await generateKeyPair('EdDSA', { extractable: true });

  const calls = new Array<string>();

  const game = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request) => {
      const path = new URL(request.url).pathname;

      if (path === '/health') {
        return Response.json({ service: 'game' });
      }

      calls.push(request.headers.get('authorization') ?? '');

      return Response.json({ json: { holds: [] } });
    },
  });

  onTestFinished(() => game.stop(true));

  createLiveGameStubs(ctx.programs, {
    url: game.url.href,
    operatorKey: await exportPKCS8(pair.privateKey),
  });

  const result = await ctx.run(['holds', 'list']);

  expect(result).toMatchObject({ code: 0, stdout: expect.stringMatching(/^\{\s*"holds"/u) });
  expect(calls).toStrictEqual([expect.stringMatching(/^Bearer /u)]);
});

test('it exits with the code for "try again" when the vault gives no key', async () => {
  const ctx = setupTest();

  createStubBin(ctx.programs, 'op', { answers: [{ args: [], exitCode: 1 }] });
  createStubBin(ctx.programs, 'flyctl');

  const result = await ctx.run(['holds', 'list']);

  expect(result).toStrictEqual({
    code: 3,
    stdout: '',
    stderr: expect.stringContaining('Sign in with op'),
  });
});

test('it says what a hold means in its help, and opens no game', async () => {
  const ctx = setupTest();

  const result = await ctx.run(['holds', 'list', '--help']);

  expect(result).toStrictEqual({
    code: 0,
    stdout: expect.stringContaining('point at the rules file'),
    stderr: '',
  });
});
