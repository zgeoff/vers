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

  expect(readServerFileSettings(['start'], undefined, ctx)).toStrictEqual({
    kind: 'settings',
    path: '/data/game.db',
    command: { kind: 'start' },
  });
});

test.each([
  [undefined, null],
  ['2026-12-30T20:15:00Z', '2026-12-30T20:15:00Z'],
])('it reads the restore command with the time %p', (at, expected) => {
  const ctx = setupTest();

  expect(readServerFileSettings(['restore'], at, ctx)).toStrictEqual({
    kind: 'settings',
    path: '/data/game.db',
    command: { kind: 'restore', at: expected },
  });
});

test.each([
  [[], undefined],
  [['start'], '2026-12-30T20:15:00Z'],
  [['restore'], 'yesterday'],
  [['remove'], undefined],
])('it refuses the command %j with the time %p', (words, at) => {
  const ctx = setupTest();

  expect(readServerFileSettings(words, at, ctx)).toMatchObject({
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

  expect(readServerFileSettings(['start'], undefined, { ...ctx, [field]: value })).toMatchObject({
    kind: 'refused',
    field,
  });
});
