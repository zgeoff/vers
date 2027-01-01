import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { readSettings } from '@vers/service-http';
import { buildServiceEnvs, buildWebEnv } from './build-stack-env';
import { createStackKeys } from './create-stack-keys';

async function setupTest() {
  const stackEnvPath = join(import.meta.dir, '..', '..', '..', '..', 'stack.env');

  return {
    dataDirectory: '/tmp/quarry',
    keys: await createStackKeys(),
    ports: {
      web: 4100,
      resend: 4101,
      umami: 4102,
      services: { accounts: 4201, features: 4202, game: 4203, keys: 4204, replay: 4205 },
    },
    stackEnvText: await Bun.file(stackEnvPath).text(),
  };
}

test.each(['accounts', 'features', 'game', 'keys', 'replay'] as const)(
  '#buildServiceEnvs gives the %s service settings that it starts with',
  async (service) => {
    const ctx = await setupTest();

    const envs = buildServiceEnvs(ctx);

    expect(readSettings(service, envs[service]).kind).toBe('settings');
  },
);

test('#buildServiceEnvs points each service at the others that it calls, and at its own file', async () => {
  const ctx = await setupTest();

  const envs = buildServiceEnvs(ctx);

  expect(envs).toMatchObject({
    accounts: { FILE: '/tmp/quarry/accounts.db', RESEND_BASE_URL: 'http://127.0.0.1:4101' },
    features: { FILE: '/tmp/quarry/features.db', GAME_URL: 'http://127.0.0.1:4203' },
    game: {
      FILE: '/tmp/quarry/game.db',
      ACCOUNTS_URL: 'http://127.0.0.1:4201',
      KEYS_URL: 'http://127.0.0.1:4204',
      REPLAY_URL: 'http://127.0.0.1:4205',
    },
  });
});

test('#buildServiceEnvs gives the loot root to the keys service alone', async () => {
  const ctx = await setupTest();

  const envs = buildServiceEnvs(ctx);

  const holders = Object.entries(envs)
    .filter(([, env]) => Object.values(env).includes(ctx.keys.lootRoot))
    .map(([service]) => service);

  expect(holders).toStrictEqual(['keys']);
});

test('#buildServiceEnvs refuses a stack.env that lacks a key', async () => {
  const ctx = await setupTest();

  expect(() => buildServiceEnvs({ ...ctx, stackEnvText: '' })).toThrowWithMessage(
    Error,
    /JWT_SIGNING_PRIVKEY/u,
  );
});

test('#buildWebEnv serves the production build on the web port, with the new game and the stubs', async () => {
  const ctx = await setupTest();

  const env = buildWebEnv(ctx);

  expect(env).toStrictEqual({
    ACCOUNTS_SERVICE_URL: 'http://127.0.0.1:4201',
    FEATURES_URL: 'http://127.0.0.1:4202',
    GAME_URL: 'http://127.0.0.1:4203',
    LOGGING: 'warn',
    NODE_ENV: 'production',
    PORT: '4100',
    PUBLIC_URL: 'http://127.0.0.1:4100',
    QA_SEED_TOKEN: 'e2e-qa-seed-token-of-32-characters',
    SERVICE_AUTH_PRIVATE_KEY: expect.toStartWith('-----BEGIN PRIVATE KEY-----'),
    SESSION_SECRET: 'e2e-session-secret-32-characters',
    SIGNING_KEY: ctx.keys.web.privateKey,
    UMAMI_URL: 'http://127.0.0.1:4102',
  });
});
