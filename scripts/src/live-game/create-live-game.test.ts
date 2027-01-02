import { expect, onTestFinished, test } from 'bun:test';
import { NoReplyError } from '@vers/caller';
import { updateEnv, waitFor } from '@zgeoff/testing';
import { createStubBin } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { createLiveGameStubs } from '../test-utils/create-live-game-stubs';
import { createLiveGame } from './create-live-game';

function setupTest() {
  const game = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => Response.json({ service: 'game' }),
  });

  const directory = createTempDir('live-game').path;

  updateEnv('PATH', `${directory}:${process.env['PATH'] ?? ''}`);

  const stubs = createLiveGameStubs(directory, { url: game.url.href, operatorKey: 'pem' });
  const liveGame = createLiveGame();

  onTestFinished(async () => {
    await liveGame.stop();
    await game.stop(true);
  });

  return { directory, stubs, liveGame };
}

test('it opens the game once for calls made at the same time', async () => {
  const ctx = setupTest();

  const [first, second] = await Promise.all([ctx.liveGame.open(), ctx.liveGame.open()]);
  const health = await fetch(`${first.origin}/health`);
  const answer: unknown = await health.json();

  expect(answer).toStrictEqual({ service: 'game' });
  expect(first).toMatchObject({ from: 'operator', privateKey: 'pem' });
  expect(second).toBe(first);
  expect(ctx.stubs.op.readCalls()).toBeArrayOfSize(1);
  expect(ctx.stubs.flyctl.readCalls()).toBeArrayOfSize(1);
});

test('it opens the game again once its proxy has ended', async () => {
  const ctx = setupTest();

  const first = await ctx.liveGame.open();

  await Promise.allSettled([fetch(`${first.origin}/end-proxy`)]);

  const second = await waitFor(async () => {
    const game = await ctx.liveGame.open();

    expect(game).not.toBe(first);

    return game;
  });

  const health = await fetch(`${second.origin}/health`);

  expect(health.ok).toBeTrue();
});

test('it opens the game again after a stop', async () => {
  const ctx = setupTest();

  const first = await ctx.liveGame.open();

  await ctx.liveGame.stop();

  const second = await ctx.liveGame.open();

  expect(second).not.toBe(first);
  expect(ctx.stubs.flyctl.readCalls()).toBeArrayOfSize(2);
});

test('it names the program to install when the vault has none', async () => {
  const ctx = setupTest();

  updateEnv('PATH', '/nonexistent');

  await expect(ctx.liveGame.open()).rejects.toThrowWithMessage(NoReplyError, /through op/u);
});

test('it sends nothing through a web proxy from the environment', async () => {
  const ctx = setupTest();

  const seen = new Array<string>();

  const webProxy = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: (request) => {
      seen.push(request.url);

      return Response.json({ service: 'game' });
    },
  });

  onTestFinished(() => webProxy.stop(true));
  updateEnv('HTTP_PROXY', webProxy.url.href);
  updateEnv('http_proxy', webProxy.url.href);
  updateEnv('NO_PROXY', '');
  updateEnv('no_proxy', '');

  const game = await ctx.liveGame.open();
  const answer = await game.send(new Request(`${game.origin}/health`), 2000);

  expect(answer.ok).toBeTrue();
  expect(seen).toStrictEqual([]);
});

test('it asks the vault again after the vault refused', async () => {
  const ctx = setupTest();

  createStubBin(ctx.directory, 'op', {
    answers: [{ args: [], exitCode: 1, stderr: 'signed out' }],
  });

  await expect(ctx.liveGame.open()).rejects.toThrowWithMessage(NoReplyError, /Sign in with op/u);

  createLiveGameStubs(ctx.directory, { url: 'http://127.0.0.1:1', operatorKey: 'pem' });
  createStubBin(ctx.directory, 'flyctl', { answers: [{ args: [], exitCode: 1 }] });

  await expect(ctx.liveGame.open()).rejects.toThrowWithMessage(NoReplyError, /no health call/u);
});
