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

test('it logs the port that it listens on, and a part that fails to stop', async () => {
  const child = Bun.spawn(
    [process.execPath, resolve(import.meta.dir, 'test-utils/run-logged-service.ts')],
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

  const reader = child.stdout.getReader();

  const first = await reader.read();

  child.kill('SIGTERM');

  const second = await reader.read();

  const lines = [first, second].map((chunk): unknown =>
    JSON.parse(new TextDecoder().decode(chunk.value)),
  );

  expect({ lines, code: await child.exited }).toMatchObject({
    lines: [
      { level: 'INFO', message: 'replay listening on port 8888', logger: 'vers.replay' },
      {
        level: 'ERROR',
        message: 'A part failed to stop',
        properties: { error: { message: 'no stop' } },
      },
    ],
    code: 1,
  });
});

test.each([
  { fails: 'telemetry-fails', step: 'telemetry', message: 'no telemetry' },
  { fails: 'start-fails', step: 'start', message: 'no start' },
])('it logs the step that failed when $fails', async (row) => {
  const child = Bun.spawn(
    [process.execPath, resolve(import.meta.dir, 'test-utils/run-logged-service.ts'), row.fails],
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

  const output = await new Response(child.stdout).text();

  const line: unknown = JSON.parse(output);

  expect({ line, code: await child.exited }).toMatchObject({
    line: {
      level: 'ERROR',
      message: 'The service failed',
      properties: { step: row.step, error: { message: row.message } },
    },
    code: 1,
  });
});
