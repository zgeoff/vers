import { expect, test } from 'bun:test';
import { buildCoreEnvContract } from './build-core-env-contract';

test('it lists what a service with a file needs, the copies of its file included', () => {
  expect(buildCoreEnvContract('features')).toStrictEqual({
    optional: ['GIT_SHA'],
    required: [
      'COPIES_URL',
      'FILE',
      'GAME_URL',
      'LITESTREAM_ACCESS_KEY_ID',
      'LITESTREAM_SECRET_ACCESS_KEY',
      'OTEL_EXPORTER_OTLP_ENDPOINT',
      'PORT',
      'PUBLIC_KEYS',
      'SENTRY_DSN',
      'SIGNING_KEY',
    ],
  });
});

test('it asks accounts for each of its keys, except the one that a rotation retired', () => {
  const contract = buildCoreEnvContract('accounts');

  expect(contract.required).toIncludeAllMembers([
    'JWT_SIGNING_PRIVKEY',
    'PLAYER_TOKEN_SIGNING_KEY',
    'PUBLIC_KEYS',
    'YES_SIGNING_KEY',
  ]);

  expect(contract.optional).toContain('JWT_SIGNING_RETIRED_PUBKEY');
});

test('it asks the keys service for no file and no setting for its work', () => {
  expect(buildCoreEnvContract('keys')).toStrictEqual({
    optional: ['GIT_SHA'],
    required: ['LOOT_ROOT', 'OTEL_EXPORTER_OTLP_ENDPOINT', 'PORT', 'PUBLIC_KEYS', 'SENTRY_DSN'],
  });
});

test('it asks the replay service for no secret', () => {
  expect(buildCoreEnvContract('replay')).toStrictEqual({
    optional: ['GIT_SHA', 'THREADS'],
    required: ['PORT', 'PUBLIC_KEYS'],
  });
});
