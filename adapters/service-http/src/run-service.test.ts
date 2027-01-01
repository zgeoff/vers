import { expect, onTestFinished, test } from 'bun:test';
import { generateKeyPairSync } from 'node:crypto';
import { resolve } from 'node:path';

test('it stops cleanly while the replay service still has a call of its start', async () => {
  const pair = generateKeyPairSync('ed25519', {
    publicKeyEncoding: { format: 'pem', type: 'spki' },
    privateKeyEncoding: { format: 'pem', type: 'pkcs8' },
  });

  const called = Promise.withResolvers<void>();

  const replay = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch: () => {
      called.resolve();

      return new Promise<Response>(() => {});
    },
  });

  onTestFinished(() => replay.stop(true));

  const child = Bun.spawn(
    [process.execPath, resolve(import.meta.dir, 'test-utils/run-waiting-game.ts')],
    {
      env: {
        PORT: '8888',
        ACCOUNTS_URL: replay.url.href,
        KEYS_URL: replay.url.href,
        REPLAY_URL: replay.url.href,
        SIGNING_KEY: pair.privateKey,
        PUBLIC_KEYS: JSON.stringify({
          players: [],
          yeses: [],
          services: { game: [pair.publicKey], features: [], web: [], release: [], operator: [] },
        }),
      },
      stdout: 'pipe',
    },
  );

  onTestFinished(() => {
    child.kill('SIGKILL');
  });

  await called.promise;

  child.kill('SIGTERM');

  const [output, code] = await Promise.all([new Response(child.stdout).text(), child.exited]);

  expect({ output, code }).toStrictEqual({ output: 'no reply, stopped', code: 0 });
});

test('it exits soon after its stop, though work that it gave up on still waits', async () => {
  const child = Bun.spawn(
    [process.execPath, resolve(import.meta.dir, 'test-utils/run-held-service.ts')],
    {
      env: {
        PORT: '8888',
        PUBLIC_KEYS: JSON.stringify({
          players: [],
          yeses: [],
          services: { game: [], features: [], web: [], release: [], operator: [] },
        }),
      },
      stdout: 'pipe',
    },
  );

  onTestFinished(() => {
    child.kill('SIGKILL');
  });

  await child.stdout.getReader().read();

  child.kill('SIGTERM');

  await expect(child.exited).resolves.toBe(0);
});
