import { expect, onTestFinished, test } from 'bun:test';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import * as mail from '@vers/mail-resend';
import { createServiceRoutes } from '@vers/service-http';
import { openBunEngine } from '@vers/sqlite-bun';
import { updateEnv } from '@zgeoff/testing';
import { exportPKCS8, generateKeyPair } from 'jose';
import * as z from 'zod';
import { createAccountsService } from '../create-accounts-service';
import { envShape } from '../env-shape';
import { loadPlayerKeys } from './load-player-keys';

async function setupTest() {
  const folder = await mkdtemp(join(tmpdir(), 'accounts-keys-'));

  onTestFinished(() => rm(folder, { force: true, recursive: true }));

  const pair = await generateKeyPair('Ed25519', { extractable: true });

  return {
    key: await exportPKCS8(pair.privateKey),
    path: join(folder, 'accounts.db'),
    publicKeys: {
      players: [],
      yeses: [],
      services: { features: [], game: [], operator: [], release: [], web: [] },
    },
  };
}

test('it refuses one key for tokens and yeses', async () => {
  const ctx = await setupTest();

  await expect(
    loadPlayerKeys({
      PLAYER_TOKEN_SIGNING_KEY: ctx.key,
      PUBLIC_KEYS: ctx.publicKeys,
      YES_SIGNING_KEY: ctx.key,
    }),
  ).rejects.toThrow('a key of its own');
});

test.each(['../../.env.development', '../../../../apps/web/stack.env'])(
  'it takes the committed throwaway keys of %s',
  async (path) => {
    const text = await Bun.file(join(import.meta.dir, path)).text();

    const settings = z.object(envShape).partial().parse(parseEnv(text));

    await expect(loadPlayerKeys(settings)).resolves.not.toBeNull();
  },
);

test('it names the setting that holds a broken key, and prints none of it', async () => {
  const ctx = await setupTest();

  const broken = ctx.key.replace('KEY-----\n', 'KEY-----\n!');

  await expect(
    loadPlayerKeys({
      PLAYER_TOKEN_SIGNING_KEY: ctx.key,
      PUBLIC_KEYS: ctx.publicKeys,
      YES_SIGNING_KEY: broken,
    }),
  ).rejects.toThrow(new Error('YES_SIGNING_KEY is not an Ed25519 private key in PKCS8 PEM'));
});

test('it stops before it opens the file when one setting is set without the others', async () => {
  const ctx = await setupTest();

  updateEnv('FILE', ctx.path);
  updateEnv('YES_SIGNING_KEY', ctx.key);

  await expect(
    createAccountsService({ createServiceRoutes, mail, openEngine: openBunEngine }),
  ).rejects.toThrow('together');

  expect(existsSync(ctx.path)).toBeFalse();
});

test('it answers no call for the new game without its settings', async () => {
  const service = await createAccountsService({
    createServiceRoutes,
    mail,
    openEngine: openBunEngine,
  });

  onTestFinished(() => service.stop());

  const reply = await service.app.handle(
    new Request('http://accounts/services/readToken', { method: 'POST' }),
  );

  expect(reply.status).toBe(404);
});
