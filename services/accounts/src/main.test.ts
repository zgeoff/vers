import { expect, onTestFinished, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { readSettings } from '@vers/service-http';
import { waitFor } from '@zgeoff/testing';
import invariant from 'tiny-invariant';
import { main } from './main';
import { createTestBoot } from './test-utils/create-test-boot';
import { createTestClient } from './test-utils/create-test-client';
import { openTestFile } from './test-utils/open-test-file';
import { readUser } from './user/handlers/read-user';

async function setupTest() {
  const folder = await mkdtemp(join(tmpdir(), 'accounts-main-'));

  onTestFinished(() => rm(folder, { force: true, recursive: true }));

  const path = join(folder, 'accounts.db');

  const parts = await createTestBoot({ path });

  return { ...parts, folder, path };
}

test('it starts with the committed development settings', async () => {
  const text = await Bun.file(join(import.meta.dir, '../.env.development')).text();

  const result = readSettings('accounts', { ...parseEnv(text), FILE: ':memory:' });

  invariant(result.kind === 'settings', 'the development settings are complete');

  const ctx = await setupTest();
  const running = await main({ ...ctx.boot, settings: result.settings });

  await expect(running.stop()).toResolve();
});

test('it refuses one key for tokens and yeses before it opens the file', async () => {
  const ctx = await setupTest();

  const accounts = { ...ctx.accounts, YES_SIGNING_KEY: ctx.accounts.PLAYER_TOKEN_SIGNING_KEY };
  const settings = { ...ctx.boot.settings, accounts };

  await expect(main({ ...ctx.boot, settings })).rejects.toThrow('a key of its own');

  expect(existsSync(ctx.path)).toBeFalse();
});

test('it serves the accounts of its file as a process, and exits 0 on SIGTERM', async () => {
  const ctx = await setupTest();

  const reserved = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } });
  const port = reserved.port;

  reserved.stop(true);

  const child = Bun.spawn([process.execPath, '--no-env-file', join(import.meta.dir, 'main.ts')], {
    cwd: ctx.folder,
    env: {
      ...ctx.accounts,
      FILE: ctx.path,
      PORT: String(port),
      PUBLIC_KEYS: JSON.stringify(ctx.boot.settings.publicKeys),
    },
    stderr: 'inherit',
    stdout: 'ignore',
  });

  onTestFinished(() => {
    child.kill('SIGKILL');
  });

  await waitFor(async () => {
    const reply = await fetch(`http://127.0.0.1:${port}/health`);
    const health: unknown = await reply.json();

    expect(health).toStrictEqual({
      service: 'accounts',
      release: 'local',
      startedAtMs: expect.any(Number),
    });
  });

  const client = createTestClient(
    {
      origin: `http://127.0.0.1:${port}`,
      readNowMs: Date.now,
      sendRequest: (request) => fetch(request),
    },
    { from: 'web', privateKey: ctx.keys.web.privateKey },
  );

  await client.user.createUser({
    email: 'wired@example.com',
    name: 'Wired User',
    password: 'password123',
    username: 'wired_user',
  });

  child.kill('SIGTERM');

  await expect(child.exited).resolves.toBe(0);

  const after = openTestFile(ctx.path);

  onTestFinished(() => {
    after.close();
  });

  expect(readUser(after, { input: { email: 'wired@example.com' } })?.username).toBe('wired_user');
});
