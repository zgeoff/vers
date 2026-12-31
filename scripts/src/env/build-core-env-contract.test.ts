import { expect, test } from 'bun:test';
import { buildCoreEnvContract } from './build-core-env-contract';

test('it lists what a service with a file needs, the copies of its file included', () => {
  expect(buildCoreEnvContract('features')).toStrictEqual({
    optional: ['FIGHTS_AT_ONCE', 'GIT_SHA', 'THREADS'],
    required: [
      'COPIES_URL',
      'FILE',
      'GAME_URL',
      'LITESTREAM_ACCESS_KEY_ID',
      'LITESTREAM_SECRET_ACCESS_KEY',
      'PORT',
      'PUBLIC_KEYS',
      'SIGNING_KEY',
    ],
  });
});

test('it asks the replay service for no secret', () => {
  expect(buildCoreEnvContract('replay')).toStrictEqual({
    optional: ['FIGHTS_AT_ONCE', 'FILE', 'GIT_SHA', 'THREADS'],
    required: ['PORT', 'PUBLIC_KEYS'],
  });
});
