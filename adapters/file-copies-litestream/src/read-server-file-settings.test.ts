import { expect, test } from 'bun:test';
import { readServerFileSettings } from './read-server-file-settings';

function setupTest() {
  return {
    FILE: '/data/game.db',
    COPIES_URL: 's3://vers-game-copies/game.db?endpoint=https://account.r2.cloudflarestorage.com',
    LITESTREAM_ACCESS_KEY_ID: 'key',
    LITESTREAM_SECRET_ACCESS_KEY: 'secret',
  };
}

test('it reads the start command', () => {
  const ctx = setupTest();

  expect(readServerFileSettings(['start'], ctx)).toStrictEqual({
    kind: 'settings',
    path: '/data/game.db',
    command: { kind: 'start' },
  });
});

test.each([
  [['restore'], null],
  [['restore', '--at', '2026-12-30T20:15:00Z'], '2026-12-30T20:15:00Z'],
])('it reads the command %j', (words, at) => {
  const ctx = setupTest();

  expect(readServerFileSettings(words, ctx)).toStrictEqual({
    kind: 'settings',
    path: '/data/game.db',
    command: { kind: 'restore', at },
  });
});

test.each([
  [[]],
  [['start', '--at', '2026-12-30T20:15:00Z']],
  [['restore', '--at']],
  [['restore', '--at', 'yesterday']],
  [['restore', '--to', '2026-12-30T20:15:00Z']],
  [['remove']],
])('it refuses the command %j', (words) => {
  const ctx = setupTest();

  expect(readServerFileSettings(words, ctx)).toMatchObject({
    kind: 'refused',
    field: 'command',
  });
});

test.each([
  ['FILE', 'game.db'],
  ['COPIES_URL', 'file:///data/copies'],
  ['LITESTREAM_ACCESS_KEY_ID', ''],
  ['LITESTREAM_SECRET_ACCESS_KEY', undefined],
])('it refuses %s set to %p', (field, value) => {
  const ctx = setupTest();

  expect(readServerFileSettings(['start'], { ...ctx, [field]: value })).toMatchObject({
    kind: 'refused',
    field,
  });
});
